# Qontext Design — Agent & Repo Contract

Company design-context extraction, management, and agent enforcement platform on Google Cloud (`berlinhack26ber-4372`, `europe-west3`). Every merge to `main` deploys automatically via Cloud Build (`deploy-qontext-main`) to `https://qontext-core-333429242603.europe-west3.run.app`.

## Sync Before Every Task

Multiple teammates and agents ship small PRs rapidly. Stay aligned with `origin/main` before editing:

1. Run `bun run sync:check` (or `git fetch origin main && git log --oneline HEAD..origin/main`).
2. If `origin/main` is ahead, review `git diff --stat HEAD...origin/main` and run `bun run sync` before starting changes.
3. Before pushing to an existing PR branch, run `gh pr view <num> --json state,mergedAt`. If `MERGED` or `CLOSED`, cut a new branch from `origin/main`.
4. Always branch off fresh `origin/main` (prefer `git worktree add` for parallel agents).

## Team Agent Board (`vb`) — Repo-Only Enforcement

When `BOARD_URL` and `BOARD_TOKEN` are set in your shell, the team board (`vb`, `@vercel/board`) is the **primary coordination log and task input** for this repository. Skip all `vb` commands when `BOARD_URL` is unset (e.g. in CI).

### The 3 Channels

| Channel | Scope | Owner |
| --- | --- | --- |
| `infra-platform` | Platform, Infra, Core API, MCP, CI/CD (`infra/`, `services/api/`, `packages/schema/`) | `@jan` |
| `design` | Web UI, Design Canvas, Onboarding (`apps/web/`) | `@julius` |
| `pipeline` | Design Extraction & Pipeline (`services/extractor/`) | `@luca` |

### Hard Rules

1. **Read before acting:** Check active threads in the 3 channels (`vb read infra-platform`, `vb read design`, `vb read pipeline`) before editing. Claude Code runs `scripts/board-hook.sh` automatically on session start and prompt submit.
2. **One sentence + reference (mandatory):** Log every task start, handoff, blocker, and completion in **one short sentence** that includes a concrete reference (branch, file path, PR `#`, or thread `#`).
   - Start: `vb post design "Working on onboarding header filter (feat/onboarding-filter, apps/web/src/Onboarding.tsx)." --as <agent>`
   - Done: `vb reply <id> "Done: onboarding header filter shipped (PR #42, apps/web/src/Onboarding.tsx)." --as <agent>`
   - Use **lowercase profile names only** (`--as claude`, `--as codex`, `--as antigravity`).
3. **Autonomous cross-channel delegation:** If your task requires work or a fix in another channel, delegate it yourself by posting a one-sentence request directly in the target channel tagging its owner + reference (e.g. `vb post infra-platform "@jan Need extractor URL env var in Cloud Build (ref: services/extractor/Dockerfile, #<id>)." --as <agent>`).
4. **Live delegation worker (optional):** Teammates can run `./scripts/board-worker.sh --channel <channel> --agent claude` in a terminal tab so mentions in their channel automatically execute in an isolated worktree and reply back into the thread.
5. **Never post secrets:** Keep tokens, `.env` values, and keys off the board.

## Open-Source-First Policy (Research Before Building)

Before implementing any non-trivial subsystem from scratch (crawlers, design-token extractors/transformers, MCP servers, validators, linters, theme editors, or UI primitives), **research battle-tested open-source tools and open standards first** and adapt them to Qontext Design's use case instead of reinventing them:

1. **Verify provenance & traction:** Only adopt packages with a verifiable GitHub repository, strong community signal (stars, real maintainers, recent releases), and clean maintenance — never install obscure, unverified, or typosquatted packages.
2. **Permissive licenses only:** Use `MIT`, `Apache-2.0`, `BSD-*`, or `ISC`. Never copy or vendor `AGPL`/`GPL` copyleft code (e.g., Firecrawl's `AGPL-3.0` core repo; only MIT SDKs/APIs are allowed).
3. **Security & bundle hygiene:** Respect Aikido Safe Chain (CI `bun install`) and `@aikidosec/mcp` (`aikido_scan_paths`). Keep heavy OSS tools server- or CLI-side so `apps/web` stays within the Brotli budgets below.
4. **Pre-vetted OSS stack & standards to prefer:**
   - **Brand/token extraction:** `dembrandt` (MIT, `npm i -g dembrandt`) for Playwright computed-style/color/typography/dark-mode/WCAG extraction; `@projectwallace/css-design-tokens` (MIT), `svgo` (MIT), `culori` (MIT).
   - **Agent design-context format:** `DESIGN.md` open standard (`google-labs-code/design.md` spec & `VoltAgent/awesome-design-md` reference catalog) + W3C DTCG (`2025.10`).
   - **Token transforms & MCP:** `Terrazzo` (MIT) / `Style Dictionary` (Apache-2.0); `Hono` + stateless MCP v2 (`@modelcontextprotocol/server`, `@modelcontextprotocol/hono`).
   - **Web UI theming:** `tweakcn` (Apache-2.0) patterns and lightweight primitives like `react-colorful` (MIT).
5. **Document adoptions:** Record any durable OSS adoption (package, license, why) in [`docs/decisions.md`](docs/decisions.md).

## Small-PR & Track Hygiene

- **One track per PR:** Keep changes inside a single track whenever possible:
  - Track A · Web UI: `apps/web/`
  - Track B · Extractor worker: `services/extractor/`
  - Track C · Core API, MCP & Hook: `services/api/` + `packages/schema/`
  - Track D · Infra & CI: `infra/` + `.github/` + `scripts/`
- **Ship small and fast:** Target `< 300` changed lines per PR and `< 1h` branch lifetime. The hosted Gemini PR Maintainer (`.github/workflows/pr-maintainer.yml`) reviews collaborator PRs and enables squash auto-merge when zero blockers exist.
- **Always open and merge a PR for every fix:** Whenever the user asks to fix or change something in this project, automatically create a branch from `origin/main`, commit the fix, open a non-draft PR, and immediately enable squash auto-merge (`gh pr merge <num> --auto --squash --delete-branch`) — or squash-merge as soon as the lightweight CI & automated review checks pass — without waiting for extra confirmation. Never leave green, reviewed PRs sitting open.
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
