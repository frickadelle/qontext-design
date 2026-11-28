#!/usr/bin/env node
/**
 * Hosted Gemini PR Maintainer & Auto-Merger for frickadelle/qontext-design.
 *
 * Modes:
 *   bun scripts/gemini-pr-maintainer.mjs review --pr <number>
 *   bun scripts/gemini-pr-maintainer.mjs sweep
 *
 * Environment:
 *   GITHUB_TOKEN        (required) GitHub token with contents/pull-requests/issues write
 *   GITHUB_REPOSITORY   (required) owner/repo, e.g. frickadelle/qontext-design
 *   GEMINI_API_KEY      (optional for sweep; required for AI review)
 *   GEMINI_REVIEW_MODEL (optional) primary Gemini model (default: gemini-3.8-flash)
 *   GEMINI_FALLBACK_MODEL (optional) fallback model (default: gemini-4-hydrogen)
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export const REVIEW_MARKER = "<!-- gemini-pr-maintainer -->";
export const CONFLICT_MARKER = "<!-- gemini-pr-maintainer-conflict -->";
const ALLOWED_ASSOCIATIONS = new Set(["OWNER", "COLLABORATOR", "MEMBER"]);
const HOLD_LABELS = new Set(["do-not-merge", "wip", "hold"]);
const IGNORED_DIFF_FILES = new Set(["bun.lock", "package-lock.json", "pnpm-lock.yaml", "yarn.lock"]);
const MAX_DIFF_CHARS = 45_000;

export function filterAndTrimDiff(rawDiff, maxChars = MAX_DIFF_CHARS) {
  const sections = rawDiff.split(/(?=^diff --git )/m).filter(Boolean);
  const kept = [];
  const skipped = [];

  for (const section of sections) {
    const firstLine = section.split("\n", 1)[0] ?? "";
    const match = firstLine.match(/^diff --git a\/(.+?) b\/(.+)$/);
    const filePath = match?.[2] ?? "";
    if (
      IGNORED_DIFF_FILES.has(filePath) ||
      filePath.endsWith(".png") ||
      filePath.endsWith(".jpg") ||
      filePath.endsWith(".woff2")
    ) {
      skipped.push(filePath);
      continue;
    }
    kept.push(section);
  }

  let combined = kept.join("");
  let truncated = false;
  if (combined.length > maxChars) {
    combined = `${combined.slice(0, maxChars)}\n\n... [diff truncated at ${maxChars} chars]`;
    truncated = true;
  }
  return { diff: combined, skipped, truncated };
}

export function extractJsonObject(text) {
  const trimmed = (text ?? "").trim();
  if (!trimmed) throw new Error("Empty Gemini response");
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error(`Could not parse JSON from Gemini response: ${trimmed.slice(0, 200)}`);
  }
}

export function normalizeReview(raw) {
  const blockers = Array.isArray(raw?.blockers)
    ? raw.blockers
        .filter((b) => b && typeof b.issue === "string" && b.issue.trim())
        .map((b) => ({
          file: String(b.file ?? "general"),
          line: typeof b.line === "number" ? b.line : null,
          issue: b.issue.trim(),
          fix: typeof b.fix === "string" ? b.fix.trim() : "",
        }))
    : [];

  const suggestions = Array.isArray(raw?.suggestions)
    ? raw.suggestions
        .filter((s) => s && typeof s.issue === "string" && s.issue.trim())
        .map((s) => ({
          file: String(s.file ?? "general"),
          issue: s.issue.trim(),
        }))
    : [];

  const verdict = blockers.length > 0 || raw?.verdict === "CHANGES_REQUESTED" ? "CHANGES_REQUESTED" : "APPROVE";
  const safeToAutomerge = verdict === "APPROVE" && raw?.safe_to_automerge !== false && blockers.length === 0;
  const summary =
    typeof raw?.summary === "string" && raw.summary.trim()
      ? raw.summary.trim()
      : verdict === "APPROVE"
        ? "Changes look clean and consistent with repository guardrails."
        : "Blockers detected that should be resolved before merging.";
  const adrNote = typeof raw?.adr_note === "string" ? raw.adr_note.trim() : "";

  return { verdict, summary, safe_to_automerge: safeToAutomerge, blockers, suggestions, adr_note: adrNote };
}

export function isPrConflicting(pr) {
  return pr?.mergeable === false || pr?.mergeable_state === "dirty";
}

export function shouldUpdateBehindBranch({ pr, canTriggerCi = false }) {
  // Never call update-branch with default GITHUB_TOKEN: commits authored by GITHUB_TOKEN
  // do not trigger CI workflows, which permanently stalls required status checks.
  return Boolean(canTriggerCi && pr?.mergeable === true && pr?.mergeable_state === "behind");
}

export async function fetchPrWithMergeable(gh, prNumber, { maxAttempts = 4, delayMs = 2000 } = {}) {
  let pr = await gh.request(`/repos/${gh.repoFullName}/pulls/${prNumber}`);
  for (let attempt = 1; attempt < maxAttempts; attempt += 1) {
    if (pr.mergeable !== null && pr.mergeable !== undefined && pr.mergeable_state !== "unknown") {
      return pr;
    }
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs * attempt));
    }
    pr = await gh.request(`/repos/${gh.repoFullName}/pulls/${prNumber}`);
  }
  return pr;
}

export function evaluateAutoMergeGate({ pr, repoFullName, review }) {
  if (!pr || pr.state !== "open") return { allow: false, reason: "PR is not open" };
  if (pr.head?.repo?.full_name !== repoFullName) {
    return { allow: false, reason: "External fork PRs never auto-merge" };
  }
  if (!ALLOWED_ASSOCIATIONS.has(pr.author_association)) {
    return { allow: false, reason: `Author association ${pr.author_association} is not a repo collaborator` };
  }
  if (pr.draft) return { allow: false, reason: "PR is still a draft" };
  if (isPrConflicting(pr)) {
    return { allow: false, reason: "PR has merge conflicts with main" };
  }
  if (pr.changed_files === 0) {
    return { allow: false, reason: "PR has 0 changed files (already superseded on main)" };
  }
  const labels = (pr.labels ?? []).map((l) => String(l.name ?? "").toLowerCase());
  const hold = labels.find((l) => HOLD_LABELS.has(l));
  if (hold) return { allow: false, reason: `Hold label "${hold}" is present` };
  if (review.verdict !== "APPROVE" || !review.safe_to_automerge || review.blockers.length > 0) {
    return { allow: false, reason: `${review.blockers.length} blocker(s) found` };
  }
  return { allow: true, reason: "Approved with zero blockers" };
}

export function parseApprovalTag(commentBody) {
  const m = String(commentBody ?? "").match(/<!-- gemini-pr-maintainer sha:([a-f0-9]+) verdict:(APPROVE|CHANGES_REQUESTED) -->/);
  return m ? { sha: m[1], verdict: m[2] } : null;
}

export function shouldFallbackToDirectMerge(errorMessage) {
  const msg = String(errorMessage ?? "").toLowerCase();
  return (
    msg.includes("clean status") ||
    msg.includes("unstable status") ||
    msg.includes("already") ||
    msg.includes("not in a mergeable state")
  );
}

export function formatReviewComment({ headSha, model, review, gate, mergeAction }) {
  const shortSha = headSha.slice(0, 7);
  const badge = review.verdict === "APPROVE" ? "APPROVED" : "CHANGES REQUESTED";
  const lines = [
    REVIEW_MARKER,
    `<!-- gemini-pr-maintainer sha:${headSha} verdict:${review.verdict} -->`,
    `### Gemini PR Maintainer — ${badge} (\`${shortSha}\`)`,
    "",
    review.summary,
    "",
    `| Check | Result |`,
    `| --- | --- |`,
    `| Model | \`${model}\` |`,
    `| Blockers | ${review.blockers.length} |`,
    `| Suggestions | ${review.suggestions.length} |`,
    `| Auto-Merge | ${mergeAction} (${gate.reason}) |`,
  ];

  if (review.blockers.length > 0) {
    lines.push("", "#### Blockers (must fix before merge)");
    for (const b of review.blockers) {
      const loc = b.line ? `\`${b.file}:${b.line}\`` : `\`${b.file}\``;
      lines.push(`- ${loc} — ${b.issue}${b.fix ? ` **Fix:** ${b.fix}` : ""}`);
    }
  }

  if (review.suggestions.length > 0) {
    lines.push("", "#### Non-blocking notes");
    for (const s of review.suggestions.slice(0, 6)) {
      lines.push(`- \`${s.file}\` — ${s.issue}`);
    }
  }

  if (review.adr_note) {
    lines.push("", `> **Docs / ADR note:** ${review.adr_note}`);
  }

  lines.push("", "_Add label `do-not-merge` to opt out of auto-merge._");
  return lines.join("\n");
}

function readLocalDoc(relPath, maxChars = 6000) {
  const full = resolve(process.cwd(), relPath);
  if (!existsSync(full)) return "";
  return readFileSync(full, "utf8").slice(0, maxChars);
}

class GitHubClient {
  constructor(token, repoFullName) {
    this.token = token;
    this.repoFullName = repoFullName;
    const [owner, repo] = repoFullName.split("/");
    this.owner = owner;
    this.repo = repo;
  }

  async request(path, { method = "GET", body, accept = "application/vnd.github+json" } = {}) {
    const res = await fetch(`https://api.github.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: accept,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`GitHub ${method} ${path} failed (${res.status}): ${text.slice(0, 300)}`);
      err.status = res.status;
      throw err;
    }
    if (accept.includes("diff") || !text) return text;
    return JSON.parse(text);
  }

  async graphql(query, variables) {
    const data = await this.request("/graphql", { method: "POST", body: { query, variables } });
    if (data.errors?.length) {
      throw new Error(`GitHub GraphQL error: ${data.errors.map((e) => e.message).join("; ")}`);
    }
    return data.data;
  }

  async upsertComment(prNumber, marker, body) {
    const comments = await this.request(`/repos/${this.repoFullName}/issues/${prNumber}/comments?per_page=100`);
    const existing = comments.find((c) => typeof c.body === "string" && c.body.includes(marker));
    if (existing) {
      return this.request(`/repos/${this.repoFullName}/issues/comments/${existing.id}`, {
        method: "PATCH",
        body: { body },
      });
    }
    return this.request(`/repos/${this.repoFullName}/issues/${prNumber}/comments`, {
      method: "POST",
      body: { body },
    });
  }

  async deleteCommentByMarker(prNumber, marker) {
    const comments = await this.request(`/repos/${this.repoFullName}/issues/${prNumber}/comments?per_page=100`);
    const existing = comments.find((c) => typeof c.body === "string" && c.body.includes(marker));
    if (!existing) return false;
    try {
      await this.request(`/repos/${this.repoFullName}/issues/comments/${existing.id}`, {
        method: "DELETE",
      });
      return true;
    } catch {
      return false;
    }
  }

  async enableAutoMergeOrMerge(pr) {
    try {
      await this.graphql(
        `mutation($prId: ID!) {
          enablePullRequestAutoMerge(input: { pullRequestId: $prId, mergeMethod: SQUASH }) {
            pullRequest { number }
          }
        }`,
        { prId: pr.node_id },
      );
      return "Auto-merge enabled (squash)";
    } catch (err) {
      const msg = String(err?.message ?? "");
      if (shouldFallbackToDirectMerge(msg)) {
        try {
          await this.request(`/repos/${this.repoFullName}/pulls/${pr.number}/merge`, {
            method: "PUT",
            body: {
              sha: pr.head.sha,
              merge_method: "squash",
              commit_title: `${pr.title} (#${pr.number})`,
            },
          });
          return "Merged immediately (squash)";
        } catch (mergeErr) {
          return `Pending checks (merge deferred: ${String(mergeErr.message).slice(0, 80)})`;
        }
      }
      return `Auto-merge skipped (${msg.slice(0, 90)})`;
    }
  }

  async disableAutoMerge(pr) {
    if (!pr.auto_merge) return;
    try {
      await this.graphql(
        `mutation($prId: ID!) {
          disablePullRequestAutoMerge(input: { pullRequestId: $prId }) {
            pullRequest { number }
          }
        }`,
        { prId: pr.node_id },
      );
    } catch {
      // best-effort
    }
  }
}

export async function callGeminiReview({
  apiKey,
  models,
  pr,
  files,
  diffResult,
  agentsDoc,
  decisionsDoc,
  fetchImpl = fetch,
}) {
  const fileSummary = files
    .slice(0, 60)
    .map((f) => `- ${f.filename} (${f.status}, +${f.additions}/-${f.deletions})`)
    .join("\n");

  const systemPrompt = [
    "You are the automated PR Maintainer for frickadelle/qontext-design (a fast-moving hackathon monorepo on GCP).",
    "Review the PR diff strictly against AGENTS.md and docs/decisions.md.",
    "Be pragmatic and fast: approve small, safe PRs so the team keeps moving; block ONLY real issues:",
    "  1. Leaked secrets/API keys (.env, AIza..., GCP service account JSON, hardcoded credentials).",
    "  2. Clear runtime bugs, broken imports, broken Cloud Run/Docker entrypoints, or data-loss risks.",
    "  3. Direct violations of explicit guardrails in AGENTS.md / docs/decisions.md (e.g. breaking SPA fallback or auth boundaries).",
    "  4. Accidental progress loss or regressions: reverting, deleting, or overwriting newer features already on main (e.g. from a stale branch).",
    "Missing ADRs, style preferences, or small refactors belong in `suggestions` or `adr_note`, NOT `blockers`.",
    "Return ONLY valid JSON matching:",
    '{"verdict":"APPROVE"|"CHANGES_REQUESTED","summary":"1-2 sentences","safe_to_automerge":true|false,"blockers":[{"file":"path","line":12,"issue":"...","fix":"..."}],"suggestions":[{"file":"path","issue":"..."}],"adr_note":""}',
  ].join("\n");

  const userPrompt = [
    `## PR #${pr.number}: ${pr.title}`,
    `Author: ${pr.user?.login} (${pr.author_association}) | Base: ${pr.base?.ref} <- Head: ${pr.head?.ref}`,
    `Stats: +${pr.additions}/-${pr.deletions} across ${pr.changed_files} file(s)`,
    "",
    "### PR Description",
    (pr.body ?? "(empty)").slice(0, 3000),
    "",
    "### Changed Files",
    fileSummary,
    diffResult.skipped.length ? `\n(Skipped lockfiles/images from diff: ${diffResult.skipped.join(", ")})` : "",
    "",
    agentsDoc ? `### AGENTS.md\n${agentsDoc}` : "",
    decisionsDoc ? `### docs/decisions.md\n${decisionsDoc}` : "",
    "",
    "### Unified Diff",
    diffResult.diff || "(empty diff)",
  ].join("\n");

  let lastErr;
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(45_000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}: ${errText.slice(0, 240)}`);
      }

      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      return { model, review: normalizeReview(extractJsonObject(text)) };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      lastErr = new Error(`Gemini ${model} failed: ${detail}`);
      console.warn(lastErr.message);
    }
  }
  throw lastErr ?? new Error("All Gemini models failed");
}

async function flagConflict(gh, pr) {
  await gh.disableAutoMerge(pr);
  const notice = [
    CONFLICT_MARKER,
    `### Merge conflict detected (\`${pr.head.sha.slice(0, 7)}\`)`,
    "",
    "This branch has conflicts with `main`. Auto-merge is paused so no progress is lost.",
    "Sync locally, preserve both `main` and branch changes, and push:",
    "```bash",
    "bun run sync --merge",
    "```",
  ].join("\n");
  await gh.upsertComment(pr.number, CONFLICT_MARKER, notice);
}

async function runReview(gh, prNumber, { failOnBlocker = true } = {}) {
  const pr = await fetchPrWithMergeable(gh, prNumber);

  if (pr.head?.repo?.full_name !== gh.repoFullName) {
    console.log(`Skipping PR #${prNumber}: external fork (${pr.head?.repo?.full_name}).`);
    return;
  }
  if (!ALLOWED_ASSOCIATIONS.has(pr.author_association)) {
    console.log(`Skipping PR #${prNumber}: non-collaborator (${pr.author_association}).`);
    return;
  }

  if (isPrConflicting(pr)) {
    await flagConflict(gh, pr);
    console.log(`PR #${prNumber}: merge conflict detected; paused auto-merge.`);
    return;
  }
  if (pr.mergeable === true) {
    await gh.deleteCommentByMarker(prNumber, CONFLICT_MARKER);
  }

  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    const msg = [
      REVIEW_MARKER,
      "### Gemini PR Maintainer — Waiting for `GEMINI_API_KEY`",
      "",
      "Set the repository secret once so automated Gemini PR reviews and auto-merge activate:",
      "```bash",
      `gh secret set GEMINI_API_KEY --repo ${gh.repoFullName}`,
      "```",
    ].join("\n");
    await gh.upsertComment(prNumber, REVIEW_MARKER, msg);
    console.log("GEMINI_API_KEY not configured; posted setup note and exited cleanly.");
    return;
  }

  const [files, rawDiff] = await Promise.all([
    gh.request(`/repos/${gh.repoFullName}/pulls/${prNumber}/files?per_page=100`),
    gh.request(`/repos/${gh.repoFullName}/pulls/${prNumber}`, { accept: "application/vnd.github.v3.diff" }),
  ]);

  const diffResult = filterAndTrimDiff(rawDiff);
  const models = [
    process.env.GEMINI_REVIEW_MODEL || "gemini-3.8-flash",
    process.env.GEMINI_FALLBACK_MODEL || "gemini-4-hydrogen",
  ].filter((v, i, a) => v && a.indexOf(v) === i);

  const { model, review } = await callGeminiReview({
    apiKey,
    models,
    pr,
    files,
    diffResult,
    agentsDoc: readLocalDoc("AGENTS.md", 5000),
    decisionsDoc: readLocalDoc("docs/decisions.md", 6000),
  });

  const gate = evaluateAutoMergeGate({ pr, repoFullName: gh.repoFullName, review });
  let mergeAction = "Disabled";

  if (gate.allow) {
    try {
      await gh.request(`/repos/${gh.repoFullName}/pulls/${prNumber}/reviews`, {
        method: "POST",
        body: {
          commit_id: pr.head.sha,
          event: "APPROVE",
          body: `Gemini PR Maintainer (${model}): ${review.summary}`,
        },
      });
    } catch {
      // GitHub forbids approving own PRs or when workflow approval is off; auto-merge still works with 0 required approvals.
    }
    mergeAction = await gh.enableAutoMergeOrMerge(pr);
  } else {
    await gh.disableAutoMerge(pr);
  }

  const comment = formatReviewComment({
    headSha: pr.head.sha,
    model,
    review,
    gate,
    mergeAction,
  });
  await gh.upsertComment(prNumber, REVIEW_MARKER, comment);

  console.log(`PR #${prNumber} reviewed by ${model}: ${review.verdict} (${review.blockers.length} blockers) -> ${mergeAction}`);
  if (failOnBlocker && review.blockers.length > 0) {
    process.exitCode = 1;
  }
}

async function runSweep(gh) {
  const prs = await gh.request(`/repos/${gh.repoFullName}/pulls?state=open&per_page=30`);
  console.log(`Sweeping ${prs.length} open PR(s) in ${gh.repoFullName}...`);
  const hasGeminiKey = Boolean((process.env.GEMINI_API_KEY ?? "").trim());
  const canTriggerCi = process.env.CAN_TRIGGER_CI === "true";

  for (const summary of prs) {
    if (summary.draft || summary.head?.repo?.full_name !== gh.repoFullName) continue;
    if (!ALLOWED_ASSOCIATIONS.has(summary.author_association)) continue;
    const labels = (summary.labels ?? []).map((l) => String(l.name ?? "").toLowerCase());
    if (labels.some((l) => HOLD_LABELS.has(l))) continue;

    const pr = await fetchPrWithMergeable(gh, summary.number);
    if (isPrConflicting(pr)) {
      await flagConflict(gh, pr);
      console.log(`PR #${pr.number}: merge conflict flagged.`);
      continue;
    }

    if (pr.mergeable === true) {
      await gh.deleteCommentByMarker(pr.number, CONFLICT_MARKER);
    }

    if (pr.changed_files === 0) {
      console.log(`PR #${pr.number}: 0 changed files vs main (already superseded); skipping merge.`);
      continue;
    }

    if (shouldUpdateBehindBranch({ pr, canTriggerCi })) {
      try {
        await gh.request(`/repos/${gh.repoFullName}/pulls/${pr.number}/update-branch`, {
          method: "PUT",
          body: { expected_head_sha: pr.head.sha },
        });
        console.log(`PR #${pr.number}: updated branch with latest main.`);
        continue;
      } catch (err) {
        console.warn(`PR #${pr.number}: update-branch skipped (${err.message})`);
      }
    }

    const comments = await gh.request(`/repos/${gh.repoFullName}/issues/${pr.number}/comments?per_page=100`);
    const botComment = comments.find((c) => typeof c.body === "string" && c.body.includes(REVIEW_MARKER));
    const tag = parseApprovalTag(botComment?.body);

    // Automatically review open team PRs whose current HEAD has not been reviewed yet.
    if ((!tag || tag.sha !== pr.head.sha) && hasGeminiKey) {
      try {
        await runReview(gh, pr.number, { failOnBlocker: false });
      } catch (err) {
        console.warn(`PR #${pr.number}: sweep review failed (${err.message})`);
      }
      continue;
    }

    // If already approved by Gemini on this exact SHA and mergeable, complete merge (or re-arm auto-merge).
    if (tag && tag.sha === pr.head.sha && tag.verdict === "APPROVE" && pr.mergeable === true) {
      if (pr.mergeable_state === "clean" || pr.mergeable_state === "unstable") {
        const result = await gh.enableAutoMergeOrMerge(pr);
        console.log(`PR #${pr.number}: ready & Gemini-approved -> ${result}`);
      } else if (pr.mergeable_state === "blocked" && !pr.auto_merge) {
        const result = await gh.enableAutoMergeOrMerge(pr);
        console.log(`PR #${pr.number}: awaiting checks, armed auto-merge -> ${result}`);
      }
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args[0];
  const token = process.env.GITHUB_TOKEN;
  const repoFullName = process.env.GITHUB_REPOSITORY;

  if (!mode || !["review", "sweep"].includes(mode)) {
    console.error("Usage: bun scripts/gemini-pr-maintainer.mjs <review --pr N | sweep>");
    process.exit(2);
  }
  if (!token || !repoFullName) {
    console.error("Missing GITHUB_TOKEN or GITHUB_REPOSITORY");
    process.exit(2);
  }

  const gh = new GitHubClient(token, repoFullName);
  if (mode === "review") {
    const idx = args.indexOf("--pr");
    const prNumber = Number(idx !== -1 ? args[idx + 1] : process.env.PR_NUMBER);
    if (!Number.isInteger(prNumber) || prNumber <= 0) {
      console.error("Valid --pr <number> is required for review mode");
      process.exit(2);
    }
    await runReview(gh, prNumber);
  } else {
    await runSweep(gh);
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
