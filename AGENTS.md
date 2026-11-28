# Qontext Design — Agent & Repo Contract

Company design-context extraction, management, and agent enforcement platform on Google Cloud (`berlinhack26ber-4372`, `europe-west3`). Every merge to `main` deploys automatically via Cloud Build (`deploy-qontext-main`) to `https://qontext-core-333429242603.europe-west3.run.app`.

## Sync Before Every Task

Multiple teammates and agents ship small PRs rapidly. Stay aligned with `origin/main` before editing:

1. Run `bun run sync:check` (or `git fetch origin main && git log --oneline HEAD..origin/main`).
2. If `origin/main` is ahead, review `git diff --stat HEAD...origin/main` and run `bun run sync` before starting changes.
3. Before pushing to an existing PR branch, run `gh pr view <num> --json state,mergedAt`. If `MERGED` or `CLOSED`, cut a new branch from `origin/main`.
4. Always branch off fresh `origin/main` (prefer `git worktree add` for parallel agents).

## Small-PR & Track Hygiene

- **One track per PR:** Keep changes inside a single track whenever possible:
  - Track A · Web UI: `apps/web/`
  - Track B · Extractor worker: `services/extractor/`
  - Track C · Core API, MCP & Hook: `services/api/` + `packages/schema/`
  - Track D · Infra & CI: `infra/` + `.github/` + `scripts/`
- **Ship small and fast:** Target `< 300` changed lines per PR and `< 1h` branch lifetime. The hosted Gemini PR Maintainer (`.github/workflows/pr-maintainer.yml`) reviews collaborator PRs and enables squash auto-merge when zero blockers exist.
- **Auto-merge guardrails (always enforced):** External forks and non-collaborators are strictly skipped; draft PRs and PRs labeled `do-not-merge`, `wip`, or `hold` never auto-merge; `main` requires all 3 CI checks (`Secret Scan (Gitleaks)`, `Infra & Workflow Check`, `Sub-1-Min Bun Gate`) to pass before any merge.
- **Shared files first:** Land changes to `package.json`, `bun.lock`, or `packages/schema/` in small dedicated PRs immediately rather than carrying them inside feature branches.
- **Keep files modular:** Target `≤ 300` lines per source file so parallel edits avoid merge conflicts.

## Verification & Hard Guardrails

- **Zero secrets in Git:** Never commit `.env`, service-account JSONs, or API keys (including `VITE_GEMINI_API_KEY`). Gitleaks runs first in CI; any leaked key disables the hackathon GCP project.
- **Aikido Security Advisor:** `.mcp.json` wires `@aikidosec/mcp` so coding agents can scan modified files for SAST/secrets (`aikido_scan_paths`) before opening a PR. CI wraps `bun install` with **Aikido Safe Chain** (tokenless malware blocking) and runs `.github/workflows/aikido.yml` (`aikidosecurity/local-scanner`) automatically when `AIKIDO_API_KEY` is configured (or pair with the zero-CI-minute Aikido GitHub App at `app.aikido.dev`).
- **Run checks before opening a PR:**
  - `bun run test && bun run typecheck && bun run build && bun scripts/check-bundle-budget.mjs apps/web/dist`
  - `shellcheck -S warning infra/*.sh scripts/*.sh` (when editing shell scripts)
- **Respect Brotli budgets:** Entry JS `≤ 150 KiB`, lazy route JS `≤ 50 KiB`, total CSS `≤ 20 KiB`.
- **Script every GCP change:** Never configure GCP only in the Console. Parameterize scripts in `infra/` by `GCP_PROJECT_ID` and pin `CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack`.
- **Language:** Write all repository artifacts (code, comments, docs, commits, PRs) in English; keep end-user UI copy in the product language.
- **Tests stay offline:** Mock Gemini and Playwright in unit/CI tests so CI uses zero API quota.

## Knowledge & Context Pointers

Load these docs on demand — do not duplicate their contents here:

- [`docs/decisions.md`](docs/decisions.md) — **Read before** changing architecture, GCP services, data storage, Gemini auth, or CI/CD. **Update in the same PR** with a concise ADR whenever you make or reverse a durable decision.
- [`docs/meetings.md`](docs/meetings.md) — **Read for** product kickoff context, primary source links (Wispr Flow, `@pontusab` CI budgets, hackathon rules), team tracks, and pre-teardown handover steps. **Update** whenever new meeting notes or primary links are shared.
- [`infra/README.md`](infra/README.md) — **Read before** running GCP bootstrap, manual Cloud Run deploys, or `./infra/export-state.sh`.
