/**
 * Self-contained HTML consent & Vonage Verify v2 2FA page for MCP OAuth 2.1 (`GET /oauth/authorize`).
 * Zero external dependencies; strictly escapes all interpolated parameters against XSS.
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
  allowlistEnabled: boolean;
  existingSessionPhone?: string | null;
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export function renderOAuthConsentHtml(props: OAuthConsentPageProps): string {
  const brandOptions = [
    { id: "*", label: "All brands (*)" },
    ...props.availableBrands.map((b) => ({ id: b.id, label: `${b.brandName} (${b.id})` })),
  ];
  const initialBrand = props.requestedBrandId || "*";
  const bootstrapJson = safeJsonForScript({
    clientId: props.clientId,
    redirectUri: props.redirectUri,
    state: props.state,
    codeChallenge: props.codeChallenge,
    initialBrand,
    existingSessionPhone: props.existingSessionPhone ?? null,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Authorize ${escapeHtml(props.clientName)} — Qontext Design × Vonage 2FA</title>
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
    max-width: 440px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 26px;
    box-shadow: 0 18px 40px rgba(0,0,0,0.12);
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(108, 140, 255, 0.12);
    color: var(--accent);
    margin-bottom: 12px;
  }
  h1 { margin: 0 0 6px; font-size: 20px; letter-spacing: -0.02em; }
  .sub { margin: 0 0 18px; color: var(--muted); font-size: 13.5px; }
  .box {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 12px 14px;
    margin-bottom: 16px;
    font-size: 12.5px;
  }
  .box-row { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 4px; }
  .box-row:last-child { margin-bottom: 0; }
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
  .hidden { display: none; }
</style>
</head>
<body>
<main class="card">
  <div class="badge">Vonage Verify v2 · MCP OAuth 2.1</div>
  <h1>Authorize ${escapeHtml(props.clientName)}</h1>
  <p class="sub">Confirm your identity with Vonage 2FA to grant this AI agent access to your Qontext Design MCP server.</p>

  <div class="box">
    <div class="box-row"><span style="color:var(--muted)">Client</span><strong>${escapeHtml(props.clientName)}</strong></div>
    <div class="box-row"><span style="color:var(--muted)">Permissions</span><span>Read brand brief, RAG, photos, compliance</span></div>
    ${props.allowlistEnabled ? '<div class="box-row"><span style="color:var(--muted)">Policy</span><span>Workspace phone allowlist active</span></div>' : ""}
  </div>

  <label class="label" for="brand">Allowed Brand Scope</label>
  <select id="brand">
    ${brandOptions
      .map(
        (b) =>
          `<option value="${escapeHtml(b.id)}"${b.id === initialBrand ? " selected" : ""}>${escapeHtml(b.label)}</option>`
      )
      .join("")}
  </select>

  <div id="step-phone">
    <label class="label" for="phone">Phone number (international E.164)</label>
    <input id="phone" type="tel" placeholder="+49 170 1234567" autocomplete="tel" />

    <label class="label" for="channel">Verification channel</label>
    <select id="channel">
      ${props.channels
        .map(
          (c) =>
            `<option value="${escapeHtml(c)}">${c === "sms" ? "SMS OTP" : c === "whatsapp" ? "WhatsApp OTP (with SMS fallback)" : "Silent Auth (with SMS fallback)"}</option>`
        )
        .join("")}
    </select>

    <button id="btn-send" class="btn" type="button">Send Vonage 2FA Code</button>
  </div>

  <div id="step-code" class="hidden">
    <label class="label" for="code">6-digit Vonage verification code</label>
    <input id="code" type="text" inputmode="numeric" maxlength="10" placeholder="123456" autocomplete="one-time-code" />
    <button id="btn-verify" class="btn" type="button">Verify &amp; Authorize Agent</button>
    <button id="btn-back" class="btn btn-ghost" type="button">Use a different number</button>
  </div>

  <p id="msg" class="msg" role="status"></p>
</main>
<script>
(function() {
  const cfg = ${bootstrapJson};
  let requestId = "";
  const msgEl = document.getElementById("msg");
  const stepPhone = document.getElementById("step-phone");
  const stepCode = document.getElementById("step-code");
  const btnSend = document.getElementById("btn-send");
  const btnVerify = document.getElementById("btn-verify");
  const btnBack = document.getElementById("btn-back");

  function setMsg(text, kind) {
    msgEl.textContent = text || "";
    msgEl.className = "msg" + (kind ? " " + kind : "");
  }

  btnSend.addEventListener("click", async () => {
    const phone = document.getElementById("phone").value.trim();
    const channel = document.getElementById("channel").value;
    if (!phone) { setMsg("Please enter your phone number.", "err"); return; }
    btnSend.disabled = true;
    setMsg("Sending Vonage verification code...", "");
    try {
      const res = await fetch("/oauth/authorize/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, channel })
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data.error && data.error.message) || "Failed to send code.");
      requestId = data.requestId;
      stepPhone.classList.add("hidden");
      stepCode.classList.remove("hidden");
      document.getElementById("code").focus();
      setMsg(
        data.devCodeHint
          ? "Dev mock code: " + data.devCodeHint
          : "Code sent via " + data.channel.toUpperCase() + " to " + data.phoneMasked + ".",
        "ok"
      );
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
    if (!code) { setMsg("Enter the verification code.", "err"); return; }
    btnVerify.disabled = true;
    setMsg("Verifying with Vonage...", "");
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
      setMsg("Authorized! Redirecting back to your MCP client...", "ok");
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
