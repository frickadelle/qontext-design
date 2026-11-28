import { describe, expect, test } from "bun:test";
import {
  callGeminiReview,
  evaluateAutoMergeGate,
  extractJsonObject,
  fetchPrWithMergeable,
  filterAndTrimDiff,
  formatReviewComment,
  isPrConflicting,
  normalizeReview,
  parseApprovalTag,
  shouldFallbackToDirectMerge,
  shouldUpdateBehindBranch,
} from "./gemini-pr-maintainer.mjs";

describe("gemini-pr-maintainer", () => {
  test("strips lockfiles and binary images from diff", () => {
    const raw = [
      "diff --git a/bun.lock b/bun.lock\n+huge lockfile\n",
      "diff --git a/apps/web/src/App.tsx b/apps/web/src/App.tsx\n+const ok = true;\n",
      "diff --git a/apps/web/public/icon.png b/apps/web/public/icon.png\nBinary\n",
    ].join("");

    const res = filterAndTrimDiff(raw, 500);
    expect(res.skipped).toEqual(["bun.lock", "apps/web/public/icon.png"]);
    expect(res.diff).toContain("apps/web/src/App.tsx");
    expect(res.diff).not.toContain("huge lockfile");
    expect(res.truncated).toBe(false);
  });

  test("extracts JSON even when wrapped in markdown fences", () => {
    const parsed = extractJsonObject('```json\n{"verdict":"APPROVE","summary":"Looks good","blockers":[]}\n```');
    expect(parsed.verdict).toBe("APPROVE");
  });

  test("normalizes blockers into CHANGES_REQUESTED even if model returned APPROVE", () => {
    const review = normalizeReview({
      verdict: "APPROVE",
      safe_to_automerge: true,
      blockers: [{ file: ".env", line: 1, issue: "API key committed", fix: "Remove key" }],
    });
    expect(review.verdict).toBe("CHANGES_REQUESTED");
    expect(review.safe_to_automerge).toBe(false);
    expect(review.blockers).toHaveLength(1);
  });

  test("enforces collaborator, internal repo, draft, label, and blocker gates", () => {
    const cleanReview = normalizeReview({ verdict: "APPROVE", safe_to_automerge: true, blockers: [] });
    const basePr = {
      state: "open",
      draft: false,
      author_association: "COLLABORATOR",
      labels: [],
      head: { repo: { full_name: "frickadelle/qontext-design" } },
    };

    expect(evaluateAutoMergeGate({ pr: basePr, repoFullName: "frickadelle/qontext-design", review: cleanReview }).allow).toBe(
      true,
    );
    expect(
      evaluateAutoMergeGate({
        pr: { ...basePr, head: { repo: { full_name: "stranger/qontext-design" } } },
        repoFullName: "frickadelle/qontext-design",
        review: cleanReview,
      }).allow,
    ).toBe(false);
    expect(
      evaluateAutoMergeGate({
        pr: { ...basePr, labels: [{ name: "do-not-merge" }] },
        repoFullName: "frickadelle/qontext-design",
        review: cleanReview,
      }).allow,
    ).toBe(false);
    expect(
      evaluateAutoMergeGate({
        pr: { ...basePr, draft: true },
        repoFullName: "frickadelle/qontext-design",
        review: cleanReview,
      }).allow,
    ).toBe(false);
  });

  test("round-trips SHA-pinned approval tag in formatted comment", () => {
    const review = normalizeReview({ verdict: "APPROVE", summary: "All checks solid." });
    const body = formatReviewComment({
      headSha: "abcdef1234567890",
      model: "gemini-3.8-flash",
      review,
      gate: { allow: true, reason: "Approved with zero blockers" },
      mergeAction: "Auto-merge enabled (squash)",
    });
    expect(parseApprovalTag(body)).toEqual({ sha: "abcdef1234567890", verdict: "APPROVE" });
  });

  test("triggers immediate merge fallback on clean and unstable GraphQL status errors", () => {
    expect(shouldFallbackToDirectMerge("Pull request is in unstable status")).toBe(true);
    expect(shouldFallbackToDirectMerge("Pull request is in clean status")).toBe(true);
    expect(shouldFallbackToDirectMerge("Resource not accessible by integration")).toBe(false);
  });

  test("falls back to secondary model when primary returns truncated JSON", async () => {
    const calledUrls = [];
    const mockFetch = async (url, init) => {
      calledUrls.push({ url: String(url), key: init?.headers?.["x-goog-api-key"] });
      if (String(url).includes("gemini-3.8-flash")) {
        return Response.json({
          candidates: [{ content: { parts: [{ text: '{"verdict":"APPROVE","summary":"truncated' }] } }],
        });
      }
      return Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: '{"verdict":"APPROVE","summary":"Clean PR.","safe_to_automerge":true,"blockers":[]}' }],
            },
          },
        ],
      });
    };

    const result = await callGeminiReview({
      apiKey: "test-key",
      models: ["gemini-3.8-flash", "gemini-4-hydrogen"],
      pr: { number: 19, title: "test", user: { login: "dev" }, author_association: "OWNER", base: { ref: "main" }, head: { ref: "feat" } },
      files: [{ filename: "a.ts", status: "modified", additions: 1, deletions: 0 }],
      diffResult: { diff: "+const a = 1;", skipped: [], truncated: false },
      agentsDoc: "",
      decisionsDoc: "",
      fetchImpl: mockFetch,
    });

    expect(calledUrls).toHaveLength(2);
    expect(calledUrls[0].key).toBe("test-key");
    expect(calledUrls[1].url).toContain("gemini-4-hydrogen");
    expect(result.model).toBe("gemini-4-hydrogen");
    expect(result.review.verdict).toBe("APPROVE");
  });

  test("blocks auto-merge on conflicting or empty superseded PRs", () => {
    const cleanReview = normalizeReview({ verdict: "APPROVE", safe_to_automerge: true, blockers: [] });
    const basePr = {
      state: "open",
      draft: false,
      author_association: "OWNER",
      labels: [],
      changed_files: 3,
      mergeable: true,
      mergeable_state: "clean",
      head: { repo: { full_name: "frickadelle/qontext-design" } },
    };

    expect(isPrConflicting({ mergeable: false, mergeable_state: "dirty" })).toBe(true);
    expect(isPrConflicting({ mergeable: true, mergeable_state: "clean" })).toBe(false);
    expect(
      evaluateAutoMergeGate({
        pr: { ...basePr, mergeable: false, mergeable_state: "dirty" },
        repoFullName: "frickadelle/qontext-design",
        review: cleanReview,
      }).allow,
    ).toBe(false);
    expect(
      evaluateAutoMergeGate({
        pr: { ...basePr, changed_files: 0 },
        repoFullName: "frickadelle/qontext-design",
        review: cleanReview,
      }).allow,
    ).toBe(false);
  });

  test("only updates behind branches when token can trigger CI", () => {
    const behindPr = { mergeable: true, mergeable_state: "behind" };
    expect(shouldUpdateBehindBranch({ pr: behindPr, canTriggerCi: false })).toBe(false);
    expect(shouldUpdateBehindBranch({ pr: behindPr, canTriggerCi: true })).toBe(true);
    expect(shouldUpdateBehindBranch({ pr: { mergeable: false, mergeable_state: "dirty" }, canTriggerCi: true })).toBe(
      false,
    );
  });

  test("polls PR until GitHub finishes computing mergeability", async () => {
    const responses = [
      { number: 42, mergeable: null, mergeable_state: "unknown" },
      { number: 42, mergeable: null, mergeable_state: "unknown" },
      { number: 42, mergeable: true, mergeable_state: "clean" },
    ];
    let calls = 0;
    const mockGh = {
      repoFullName: "frickadelle/qontext-design",
      async request() {
        return responses[calls++];
      },
    };

    const pr = await fetchPrWithMergeable(mockGh, 42, { maxAttempts: 4, delayMs: 0 });
    expect(calls).toBe(3);
    expect(pr.mergeable).toBe(true);
    expect(pr.mergeable_state).toBe("clean");
  });
});
