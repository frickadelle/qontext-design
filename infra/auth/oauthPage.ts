/**
 * Clean, Qontext-native OAuth 2.1 consent page (`GET /oauth/authorize`).
 * If the user already has a valid Qontext browser session, shows 1-click "Authorize as <Name>"
 * without asking for a second SMS code. Otherwise offers quick SMS sign-in via Vonage.
 */
import type { VonageChannel } from "./vonage";

export interface OAuthConsentPageProps {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  requestedBrandId?: string;
  availableBrands: { id: string; brandName: string }[];
  channels: VonageChannel[];
  signedInUser: { displayName: string; initials: string; phoneMasked: string } | null;
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export function renderOAuthConsentHtml(props: OAuthConsentPageProps): string {
  const brandOptions = [
    { id: "*", label: "All brands" },
    ...props.availableBrands.map((b) => ({ id: b.id, label: `${b.brandName} (${b.id})` })),
  ];
  const initialBrand = props.requestedBrandId || "*";
  const bootstrapJson = safeJson({
    clientId: props.clientId,
    redirectUri: props.redirectUri,
    state: props.state,
    codeChallenge: props.codeChallenge,
    signedIn: Boolean(props.signedInUser),
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Connect ${escapeHtml(props.clientName)} — Qontext Design</title>
<style>
  :root {
    --bg: #f6f7f9;
    --card: #ffffff;
    --border: #e4e7ec;
    --text: #111827;
    --muted: #667085;
    --accent: #412bcf;
    --accent-hover: #3421ad;
    --green: #059669;
    --red: #dc2626;
    --surface: #f9fafb;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0b0d12;
      --card: #12161f;
      --border: #252f42;
      --text: #f3f5f8;
      --muted: #98a4bc;
      --accent: #6c8cff;
      --accent-hover: #5a7bf5;
      --green: #22c55e;
      --red: #f87171;
      --surface: #171d2a;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
  }
  .card {
    width: 100%;
    max-width: 420px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 26px;
    box-shadow: 0 18px 40px rgba(0,0,0,0.12);
  }
  h1 { margin: 0 0 6px; font-size: 20px; letter-spacing: -0.02em; }
  .sub { margin: 0 0 18px; color: var(--muted); font-size: 13.5px; }
  .user-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--surface);
    border: 1px solid var(--border);
    margin-bottom: 16px;
  }
  .avatar {
    width: 36px;
    height: 36px;
    border-radius: 999px;
    background: rgba(108, 140, 255, 0.14);
    border: 1px solid rgba(108, 140, 255, 0.35);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 700;
    color: var(--accent);
    flex-shrink: 0;
  }
  .label { display: block; font-size: 12.5px; font-weight: 600; margin-bottom: 6px; }
  input, select {
    width: 100%;
    height: 40px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    padding: 0 12px;
    font-size: 14px;
    margin-bottom: 12px;
  }
  .btn {
    width: 100%;
    height: 42px;
    border: none;
    border-radius: 9px;
    background: var(--accent);
    color: #fff;
    font-weight: 600;
    font-size: 14px;
    cursor: pointer;
  }
  .btn:hover { background: var(--accent-hover); }
  .btn:disabled { opacity: 0.6; cursor: not-allowed; }
  .btn-ghost {
    margin-top: 8px;
    background: transparent;
    color: var(--muted);
    border: 1px solid var(--border);
  }
  .msg { font-size: 13px; margin: 10px 0 0; min-height: 20px; }
  .msg.err { color: var(--red); }
  .msg.ok { color: var(--green); }
  .foot { margin-top: 14px; font-size: 11.5px; color: var(--muted); text-align: center; }
  .hidden { display: none; }
</style>
</head>
<body>
<main class="card">
  <h1>Connect ${escapeHtml(props.clientName)}</h1>
  <p class="sub">Allow ${escapeHtml(props.clientName)} to read brand tokens, assets, and compliance rules from Qontext Design.</p>

  <label class="label" for="brand">Workspace access</label>
  <select id="brand">
    ${brandOptions
      .map(
        (b) =>
          `<option value="${escapeHtml(b.id)}"${b.id === initialBrand ? " selected" : ""}>${escapeHtml(b.label)}</option>`
      )
      .join("")}
  </select>

  ${
    props.signedInUser
      ? `<div id="step-session">
           <div class="user-card">
             <div class="avatar">${escapeHtml(props.signedInUser.initials)}</div>
             <div>
               <div style="font-size:14px;font-weight:600;">${escapeHtml(props.signedInUser.displayName)}</div>
               <div style="font-size:12px;color:var(--muted);">${escapeHtml(props.signedInUser.phoneMasked)}</div>
             </div>
           </div>
           <button id="btn-approve-session" class="btn" type="button">Allow as ${escapeHtml(props.signedInUser.displayName)}</button>
           <button id="btn-switch-user" class="btn btn-ghost" type="button">Sign in with another number</button>
         </div>`
      : ""
  }

  <div id="step-phone" class="${props.signedInUser ? "hidden" : ""}">
    <label class="label" for="phone">Phone number</label>
    <input id="phone" type="tel" placeholder="+49 160 2465291" autocomplete="tel" />

    <label class="label" for="display-name">Your name (optional if already registered)</label>
    <input id="display-name" type="text" placeholder="e.g. Julius Frick" autocomplete="name" />

    <label class="label" for="channel">Verification method</label>
    <select id="channel">
      ${props.channels
        .map(
          (c) =>
            `<option value="${escapeHtml(c)}">${c === "sms" ? "SMS code" : c === "whatsapp" ? "WhatsApp (SMS fallback)" : "Silent Auth (SMS fallback)"}</option>`
        )
        .join("")}
    </select>

    <button id="btn-send" class="btn" type="button">Send verification code</button>
  </div>

  <div id="step-code" class="hidden">
    <label class="label" for="code">6-digit code</label>
    <input id="code" type="text" inputmode="numeric" maxlength="10" placeholder="123456" autocomplete="one-time-code" />
    <button id="btn-verify" class="btn" type="button">Verify &amp; connect</button>
    <button id="btn-back" class="btn btn-ghost" type="button">Back</button>
  </div>

  <p id="msg" class="msg" role="status"></p>
  <p class="foot">SMS verification powered by Vonage</p>
</main>
<script>
(function() {
  const cfg = ${bootstrapJson};
  let requestId = "";
  const msgEl = document.getElementById("msg");
  const stepSession = document.getElementById("step-session");
  const stepPhone = document.getElementById("step-phone");
  const stepCode = document.getElementById("step-code");
  const btnApproveSession = document.getElementById("btn-approve-session");
  const btnSwitchUser = document.getElementById("btn-switch-user");
  const btnSend = document.getElementById("btn-send");
  const btnVerify = document.getElementById("btn-verify");
  const btnBack = document.getElementById("btn-back");

  function setMsg(text, kind) {
    msgEl.textContent = text || "";
    msgEl.className = "msg" + (kind ? " " + kind : "");
  }

  if (btnApproveSession) {
    btnApproveSession.addEventListener("click", async () => {
      btnApproveSession.disabled = true;
      setMsg("Connecting...", "");
      try {
        const res = await fetch("/oauth/authorize/approve-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            brandId: document.getElementById("brand").value,
            clientId: cfg.clientId,
            redirectUri: cfg.redirectUri,
            state: cfg.state,
            codeChallenge: cfg.codeChallenge
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error((data.error && data.error.message) || "Authorization failed.");
        setMsg("Connected! Redirecting back...", "ok");
        window.location.assign(data.redirectTo);
      } catch (err) {
        setMsg(err.message || "Authorization failed.", "err");
        btnApproveSession.disabled = false;
      }
    });
  }

  if (btnSwitchUser) {
    btnSwitchUser.addEventListener("click", () => {
      if (stepSession) stepSession.classList.add("hidden");
      stepPhone.classList.remove("hidden");
      setMsg("", "");
    });
  }

  btnSend.addEventListener("click", async () => {
    const phone = document.getElementById("phone").value.trim();
    const displayName = document.getElementById("display-name").value.trim();
    const channel = document.getElementById("channel").value;
    if (!phone) { setMsg("Enter your phone number.", "err"); return; }
    btnSend.disabled = true;
    setMsg("Sending code...", "");
    try {
      const res = await fetch("/oauth/authorize/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, channel, displayName })
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data.error && data.error.message) || "Failed to send code.");
      requestId = data.requestId;
      stepPhone.classList.add("hidden");
      stepCode.classList.remove("hidden");
      document.getElementById("code").focus();
      setMsg(data.devCodeHint ? "Dev test code: " + data.devCodeHint : "Code sent to " + data.phoneMasked + ".", "ok");
    } catch (err) {
      setMsg(err.message || "Error sending code.", "err");
    } finally {
      btnSend.disabled = false;
    }
  });

  btnBack.addEventListener("click", () => {
    stepCode.classList.add("hidden");
    stepPhone.classList.remove("hidden");
    setMsg("", "");
  });

  btnVerify.addEventListener("click", async () => {
    const code = document.getElementById("code").value.trim();
    const brandId = document.getElementById("brand").value;
    if (!code) { setMsg("Enter the 6-digit code.", "err"); return; }
    btnVerify.disabled = true;
    setMsg("Verifying...", "");
    try {
      const res = await fetch("/oauth/authorize/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          code,
          brandId,
          clientId: cfg.clientId,
          redirectUri: cfg.redirectUri,
          state: cfg.state,
          codeChallenge: cfg.codeChallenge
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data.error && data.error.message) || "Verification failed.");
      setMsg("Connected! Redirecting back...", "ok");
      window.location.assign(data.redirectTo);
    } catch (err) {
      setMsg(err.message || "Verification failed.", "err");
      btnVerify.disabled = false;
    }
  });
})();
</script>
</body>
</html>`;
}
