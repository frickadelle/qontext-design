---
doc_type: decisions
code_paths:
  - infra/
  - .github/workflows/
  - apps/web/src/lib/gemini.ts
  - infra/ai/gemini.ts
  - scripts/
update_rule: Add or update an ADR in the same PR whenever a durable architecture, tooling, or workflow decision is made or reversed.
---

# Architecture & Workflow Decisions

Short, high-signal Architecture Decision Records (ADRs) for `frickadelle/qontext-design`. Keep each entry to 5–8 lines: decision, rationale, consequence/reversal path, and source link.

## ADR Template

```markdown
## ADR-NNN · Short Decision Title (YYYY-MM-DD)
- **Status:** Accepted | Superseded by ADR-XXX
- **Decision:** One sentence stating what we chose.
- **Why:** Concrete constraint or tradeoff that drove the choice.
- **Consequence / Exit:** What this unlocks or requires later (e.g. Monday handover).
- **Source:** PR / meeting link.
```

---

## ADR-001 · Two-Service All-GCP Cloud Run Topology (2026-11-28)
- **Status:** Accepted
- **Decision:** Run `qontext-core` (warm, `min=1`, 512 MiB) for static UI + REST API + MCP + `< 200ms` prompt hook, and isolate Playwright/Chromium crawling in `qontext-extractor` (`min=0`, 2 GiB, `--no-allow-unauthenticated`) buffered by Cloud Tasks (`extract-jobs`, 2/s).
- **Why:** Heavy Chromium images (~1 GiB) and RAM spikes must never degrade prompt-hook latency or crash the UI.
- **Consequence / Exit:** Path-filtered builds ensure UI/API commits never rebuild the Playwright container. Fully portable via `GCP_PROJECT_ID`.
- **Source:** [PR #1](https://github.com/frickadelle/qontext-design/pull/1), [`infra/README.md`](../infra/README.md)

## ADR-002 · Firestore Native + GCS Over Cloud SQL / Supabase (2026-11-28)
- **Status:** Accepted
- **Decision:** Store design contexts, templates, extraction jobs, and URL-hash cache in Firestore Native (`eur3`) and binary/SVG/screenshot assets in Cloud Storage (`${GCP_PROJECT_ID}-design-assets`).
- **Why:** Ready in seconds with IAM auth (zero DB passwords, no VPC/Auth-Proxy setup) and keeps the entire stack 100% on GCP during the hackathon.
- **Consequence / Exit:** Wrap persistence behind a thin repository interface in `packages/schema/` and export before hackathon teardown via `./infra/export-state.sh`; swap to Postgres in one adapter if production requires SQL/pgvector.
- **Source:** [PR #1](https://github.com/frickadelle/qontext-design/pull/1)

## ADR-003 · Serve Static Web UI from `qontext-core` with Auto API Handover (2026-11-28)
- **Status:** Accepted
- **Decision:** Build `apps/web` into `qontext-core` and serve `/assets/*` with 1-year `immutable` caching. `infra/Dockerfile.core` boots `services/api/src/index.ts` automatically once present and falls back to `infra/server.core.ts` until then.
- **Why:** Single origin eliminates CORS and Cloud Load Balancer setup while letting `apps/web` deploy live immediately.
- **Consequence / Exit:** Backend work in `services/api/` must also serve static files from `apps/web/dist` (or preserve SPA fallback + `/api/health`).
- **Source:** [PR #3](https://github.com/frickadelle/qontext-design/pull/3)

## ADR-004 · Cloud Build Auto-Deploy in Hackathon Sandbox, WIF in Prod (2026-11-28)
- **Status:** Accepted
- **Decision:** Use Cloud Build trigger `deploy-qontext-main` (`infra/cloudbuild.yaml`, Compute SA `333429242603-compute@developer.gserviceaccount.com`) on `main` in `berlinhack26ber-4372`, while keeping Workload Identity Federation (WIF) + dedicated least-privilege SAs in `infra/bootstrap.sh` for production GCP projects.
- **Why:** Ephemeral `gcplab.me` hackathon sandboxes lack `resourcemanager.projectIamAdmin` and WIF admin; Cloud Build lets every GitHub collaborator deploy keyless on merge to `main`.
- **Consequence / Exit:** On Monday handover, run `GCP_PROJECT_ID=<prod> GITHUB_REPO=<repo> ./infra/bootstrap.sh` to switch to least-privilege SAs and WIF.
- **Source:** [PR #2](https://github.com/frickadelle/qontext-design/pull/2)

## ADR-005 · Sub-1-Min Bun CI, Gitleaks Gate & Brotli Bundle Budgets (2026-11-28)
- **Status:** Accepted
- **Decision:** Run Gitleaks secret scanning, `shellcheck`, parallel Bun checks, and strict Brotli frontend budgets (`150 KiB` entry JS, `50 KiB` route JS, `20 KiB` CSS) on every PR, with AI/Playwright calls mocked in tests.
- **Why:** Keeps PR feedback under 1 minute, enforces frontend speed early, and prevents leaked keys from disabling the hackathon GCP project.
- **Consequence / Exit:** Heavy dependencies in `apps/web` must be lazy-loaded or kept server-side to stay within budget.
- **Source:** [PR #1](https://github.com/frickadelle/qontext-design/pull/1), [`scripts/check-bundle-budget.mjs`](../scripts/check-bundle-budget.mjs), [`docs/meetings.md`](meetings.md)

## ADR-006 · Temporary Browser Gemini Client Until `services/api/` Lands (2026-11-28)
- **Status:** Superseded by ADR-011
- **Decision:** `apps/web/src/lib/gemini.ts` temporarily calls Gemini directly from the browser using a user-entered `localStorage` key (or local-only `VITE_GEMINI_API_KEY`).
- **Why:** Unblocks interactive UI demos immediately before `services/api/` is implemented.
- **Consequence / Exit:** Never commit `VITE_GEMINI_API_KEY`. Replaced by `/api/gemini/chat` + `/api/gemini/status` on `qontext-core` (ADR-011).
- **Source:** Commit `efc8e7b`, [`apps/web/src/lib/gemini.ts`](../apps/web/src/lib/gemini.ts)

## ADR-007 · Fast Trunk-Based PR Flow & Pre-Prompt Main Drift Sync (2026-11-28)
- **Status:** Accepted
- **Decision:** Enable squash-only auto-merge, auto-delete head branches, and a lightweight `main` ruleset (PR required, 0 approvals, 3 CI checks required, no force-push). Pair this with a throttled read-only `UserPromptSubmit` hook (`scripts/check-main-drift.sh`) and `bun run sync`.
- **Why:** Three teammates and multiple coding agents push rapidly; unprotected direct pushes risk leaking keys or breaking live deploys, while large stale branches create merge conflicts.
- **Consequence / Exit:** Keep PRs small (`< 300` lines, single track), enable auto-merge, and sync `origin/main` before starting each task.
- **Source:** [PR #6](https://github.com/frickadelle/qontext-design/pull/6)

## ADR-008 · Hosted Gemini PR Maintainer & Auto-Merge Gatekeeper (2026-11-28)
- **Status:** Accepted
- **Decision:** Run a zero-dependency GitHub Actions maintainer (`.github/workflows/pr-maintainer.yml` + `scripts/gemini-pr-maintainer.mjs`) backed by Gemini (`gemini-3.8-flash` with `gemini-4-hydrogen` fallback) that reviews internal collaborator PRs against `AGENTS.md` + `docs/decisions.md`, guards against stale-branch regressions and merge conflicts, posts one SHA-pinned comment, enables squash auto-merge when zero blockers exist, and runs an immediate merge sweep after every `CI` completion, `main` push, and 10-minute cron.
- **Why:** Keeps `main` clean and merges fast PRs 24/7 without relying on a developer's laptop or paying for extra hosting; survives hackathon GCP teardown. Polling GitHub's `mergeable` state avoids `null`/`unknown` races after `main` pushes, triggering on `workflow_run` ("CI") removes the 10-minute merge lag, and gating `update-branch` behind an optional `MAINTAINER_PAT` prevents `GITHUB_TOKEN` from authoring un-CI'd commits that stall required checks.
- **Consequence / Exit:** Requires repo secret `GEMINI_API_KEY` (optional `MAINTAINER_PAT` enables automatic `update-branch` on behind PRs); strictly skips external forks, conflicting PRs, and PRs labeled `do-not-merge`/`wip`/`hold`. If stricter human review is needed post-hackathon, raise `required_approving_review_count` in the `main` ruleset.
- **Source:** `feat/gemini-pr-maintainer` PR, `t3/clean-merge-open-prs` PR

## ADR-009 · Aikido Security Advisor Across Agent MCP, Supply Chain & CI (2026-11-28)
- **Status:** Accepted
- **Decision:** Integrate Aikido Security across three layers: (1) `.mcp.json` (`@aikidosec/mcp`) for on-demand agent SAST/secret scans, (2) tokenless **Aikido Safe Chain** (`v1.5.30`, SHA256-pinned) wrapping `bun install` in `.github/workflows/ci.yml`, and (3) `.github/workflows/aikido.yml` running `aikidosecurity/local-scanner` PR/release gates whenever `AIKIDO_API_KEY` is configured (complementing the Aikido GitHub App at `app.aikido.dev`).
- **Why:** Protects rapid multi-agent coding against supply-chain malware, SAST bugs, and leaked credentials without slowing down the sub-1-min Bun gate or blocking merges before an Aikido account token is added.
- **Consequence / Exit:** Safe Chain and MCP work out of the box (MCP uses interactive `aikido_login` or `AIKIDO_API_KEY`); full SAST/SCA/IaC PR gating activates immediately via `app.aikido.dev` or `gh secret set AIKIDO_API_KEY`. Defer Aikido Zen (`@aikidosec/firewall`) until a Node-compatible API framework lands in `services/api/` (current `infra/server.core.ts` uses `Bun.serve`).
- **Source:** `t3/add-akidio-security-advisor` PR

## ADR-010 · F13 Espresso Vector Model Integration via Server Proxy (2026-11-28)
- **Status:** Superseded by ADR-023
- **Decision:** Integrate F13's `espresso` OpenAI-compatible SVG model (`https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1`) server-side in `qontext-core` (`infra/ai/f13.ts`, `POST /api/f13/draw`, `GET /api/f13/status`), supporting both text prompts and reference images (`PNG`/`JPEG`/`WebP` ≤ 5 MB base64 data URLs → SVG), render returned SVGs via `data:image/svg+xml` on the Design Canvas, and raise `qontext-core` Cloud Run `--timeout=300`.
- **Why:** F13 Espresso disallows direct browser calls, keeps `ESPRESSO_API_KEY` off the client, and vector drawings can take up to 300s (exceeding the previous 30s Cloud Run timeout and Bun's default 10s `idleTimeout`).
- **Consequence / Exit:** Bind `ESPRESSO_API_KEY` via GCP Secret Manager (`espresso-api-key`) or supply a 48h hackathon key per session in the Design Chat key drawer; migrate the route into `services/api/` once Track C replaces `infra/server.core.ts`.
- **Source:** [PR #15](https://github.com/frickadelle/qontext-design/pull/15), F13 Big Berlin Hack Espresso API guide

## ADR-011 · Server-Side Gemini 3.8 Flash Proxy on `qontext-core` (2026-11-28)
- **Status:** Accepted (Supersedes ADR-006)
- **Decision:** Proxy Gemini chat through `qontext-core` (`infra/ai/gemini.ts`, `GET /api/gemini/status`, `POST /api/gemini/chat`) backed by Secret Manager `gemini-api-key`, and upgrade the default model from deprecated `gemini-2.5-flash` (404) to `gemini-3.8-flash` with `gemini-flash-latest` fallback.
- **Why:** `gemini-2.5-flash` now returns HTTP 404 on new hackathon keys, and browser-only auth forced every visitor to supply a key instead of using `qontext-core`'s Secret Manager binding.
- **Consequence / Exit:** Keep optional `x-gemini-api-key` header override for local testing; migrate routes into `services/api/` once Track C lands.
- **Source:** [`infra/ai/gemini.ts`](../infra/ai/gemini.ts), [`apps/web/src/lib/gemini.ts`](../apps/web/src/lib/gemini.ts)

## ADR-012 · Agent-Side Design Enforcement via Zero-Dependency Hook Kit (2026-11-28)
- **Status:** Accepted
- **Decision:** Ship `packages/agent-kit/` (`qontext init | pull | retrieve | check | hook`), a zero-dependency Node CLI that reads the onboarding `BrandSystemProfile` JSON from a file or URL, scopes it by brand-tree path, and enforces it in consumer repos through harness hooks (`UserPromptSubmit` injects the scoped brief, `PostToolUse` checks every edited UI file) plus `AGENTS.md` rules for hook-less agents.
- **Why:** MCP/API access is optional for the model; hooks run deterministically in the harness. A delivery eval (7 variants x 4 formats) showed the biggest gain comes from the design system being in context at all (brand score 2.5 -> 6-7, colour compliance 35% -> 100%), so loading must be automatic.
- **Consequence / Exit:** The kit depends only on the profile shape, not on storage; point `--source` at the API once Track C serves profiles. Colour/font checks are deterministic; visual verification (screenshot judge, `Stop` hook) and a CI gate follow in separate PRs.
- **Source:** [`packages/agent-kit/README.md`](../packages/agent-kit/README.md)

## ADR-013 · Firestore Native Vector Search + 4-Dimension Brand RAG on `qontext-core` (2026-11-28)
- **Status:** Accepted
- **Decision:** Implement Brand RAG directly in `qontext-core` (`infra/rag/`, `GET /api/rag/status`, `POST /api/rag/index`, `POST /api/rag/retrieve`) using Firestore Native Vector Search (`findNearest` COSINE on `brand_assets`, 768-dim composite index provisioned in `infra/bootstrap.sh`) and Gemini embeddings (`gemini-embedding-001` with `text-embedding-004` fallback), extending `treePath` scoping with `audience` (`global | external | internal | content`), `channel`, and a first-class `logo` category.
- **Why:** Zero extra infrastructure beyond existing Firestore + Cloud Run IAM, sub-200ms pre-filtered ancestor retrieval (`companyId` + `treePath IN ancestors`), and strict audience isolation so internal-tooling tokens never leak into external customer or social content outputs.
- **Consequence / Exit:** Falls back cleanly to an in-memory deterministic cosine store in local dev and offline tests; migrate handlers into `services/api/` once Track C lands.
- **Source:** [`infra/rag/service.ts`](../infra/rag/service.ts), [`infra/bootstrap.sh`](../infra/bootstrap.sh)

## ADR-014 · Stop-Hook Gate with Rendered Measurement and Agent Self-Review (2026-11-28)
- **Status:** Accepted (extends ADR-012)
- **Decision:** `qontext verify` checks agent output cheapest-first: source check, then a rendered measurement in the developer's local headless Chrome (rendered colours, fonts, control height and radius against the surface rules). `qontext init` registers it as a `Stop` hook that blocks finishing for at most 3 rounds; once the numbers pass, the hook screenshots the output and has the working agent itself compare it with the brief (max 2 looks). No second model or API key is involved (an earlier optional Gemini judge was removed).
- **Why:** Enforcement must work from installing the kit alone, independent of repo/org CI setup, and must not depend on the working LLM's vision quality. Measuring numbers is deterministic, costs about 1s per file and needs no API key.
- **Consequence / Exit:** Numeric rules are read from px ranges in sub-layer override text until the extraction emits `subLayer.constraints.{controlHeight,controlRadius}`. Hooks are wired for Claude Code; other agents get the same steps via `AGENTS.md`.
- **Source:** [`packages/agent-kit/README.md`](../packages/agent-kit/README.md)

## ADR-015 · Unified Brand Store, Extractor→Profile Bridge, Structured Gemini Proxy & Stateless MCP (2026-11-28)
- **Status:** Accepted
- **Decision:** Unify `services/extractor`, `apps/web`, `infra/rag`, and `packages/agent-kit` through `qontext-core`: add `infra/brands/` (`GET/PUT /api/brands/:id`, `GET /api/brands/:id/design.md`, `POST /api/brands/from-extract`, human review `/reviews`), `POST /api/gemini/structured`, and a zero-dependency stateless JSON-RPC 2.0 `POST /mcp` handler (`infra/mcp/handler.ts`) reusing `BrandStore`, `BrandRagService`, and `agent-kit`'s `checkText`.
- **Why:** Previously all five subsystems operated as isolated islands (no persistence across page reloads, onboarding bypassed `/api/gemini/*` and `/api/extract`, `/api/rag/*` had zero callers, and there was no human escalation loop or MCP server).
- **Consequence / Exit:** Saving any brand automatically re-indexes Firestore RAG; `qontext init --source https://.../api/brands/:id` uses live vector retrieval and escalates unresolved Stop-hook drift directly into `ChangesView` for human sign-off.
- **Source:** [`infra/brands/routes.ts`](../infra/brands/routes.ts), [`infra/mcp/handler.ts`](../infra/mcp/handler.ts)

## ADR-015 · Open-Source-First Policy, `dembrandt`, and `DESIGN.md` Standard (2026-11-28)
- **Status:** Accepted
- **Decision:** Adopt an Open-Source-First policy in `AGENTS.md` (symlinked by `CLAUDE.md`) requiring agents to evaluate verifiable, permissively licensed (`MIT`/`Apache-2.0`/`BSD`/`ISC`) OSS tools before building non-trivial subsystems from scratch, and standardize on `dembrandt` (MIT) for brand extraction and the `DESIGN.md` open format (`google-labs-code/design.md` & `VoltAgent/awesome-design-md`) alongside W3C DTCG.
- **Why:** Rebuilding solved extraction/token/protocol layers from scratch wastes hackathon velocity while verified OSS tools already outperform custom heuristics; enforcing stars, maintenance, permissive licenses (blocking `AGPL` copyleft), and Aikido Safe Chain prevents supply-chain and legal risks.
- **Consequence / Exit:** All coding agents working in this repo receive the OSS-first nudge automatically via `AGENTS.md`/`CLAUDE.md`; individual tracks adopt pre-vetted OSS packages in dedicated small PRs while keeping `apps/web` within Brotli budgets.
- **Source:** [`AGENTS.md`](../AGENTS.md)

## ADR-016 · Hybrid Brand Extractor Powered by `dembrandt` (MIT) + Smart Playwright Crawl (2026-11-28)
- **Status:** Accepted (implements ADR-015 for Track B)
- **Decision:** Run `dembrandt@0.41.0` (`dembrandt/extractors`, `dembrandt/markdown`, `dembrandt/dtcg-export`) directly against the existing Playwright `Browser` in `services/extractor/` alongside our Smart 2-Layer Archetype Crawl (SSRF-guarded, light/dark surface SVG logo pairing, inline brand images), emitting `designMd` (`@google/design.md` v0.4), `dtcgTokens` (W3C DTCG 2025.10), `constraints.{controlHeight,controlRadius}` for `packages/agent-kit`, WCAG summary, and detected frameworks.
- **Why:** Reuses `dembrandt`'s battle-tested semantic color, typography, WCAG, and control-geometry extractors without launching a second Chromium process while preserving Qontext's multi-page logo surface pairing and hero imagery; gracefully degrades to pure Playwright extraction if `dembrandt` fails on a site.
- **Consequence / Exit:** Connects Track B extraction directly to Track C Brand RAG (`POST /api/extract` proxy on `qontext-core`) and `packages/agent-kit`'s `Stop`-hook measurement rules (`subLayer.constraints`); Cloud Build deploys `qontext-extractor` automatically on merge to `main`.
- **Source:** [PR #24](https://github.com/frickadelle/qontext-design/pull/24), [`services/extractor/src/dembrandtBridge.ts`](../services/extractor/src/dembrandtBridge.ts)

## ADR-017 · OSS Upgrades for SVG Hygiene, Perceptual Color, Palette Editing & PDF Brandbook Extraction (2026-11-28)
- **Status:** Accepted
- **Decision:** Adopt `dompurify` (Apache-2.0) and `react-colorful` (MIT) in `apps/web/`, and `culori` (MIT), `svgo` (MIT), and `unpdf` (MIT) in `services/extractor/` + `qontext-core` (`POST /api/extract/pdf`), converting embedded PDF and crawled website visuals into reusable PNG/image data URIs surfaced directly in F13 Design Chat.
- **Why:** Replaces brittle hand-rolled color/SVG regexes with standards-compliant perceptual color math (OKLCH/CIEDE2000), XSS-safe SVG handling, live palette editing within the 150 KiB Brotli budget, and deterministic brandbook PDF ingestion (including embedded reference images for F13 / image generation) with zero Chromium or native binary dependencies.
- **Consequence / Exit:** `qontext-core` handles `/api/extract/pdf` directly in-process using `unpdf` + pure-JS PNG encoding; `ChatPanel` automatically surfaces extracted brand visuals as 1-click F13 reference images.
- **Source:** [PR #58](https://github.com/frickadelle/qontext-design/pull/58), [PR #59](https://github.com/frickadelle/qontext-design/pull/59), [`services/extractor/src/pdfExtract.ts`](../services/extractor/src/pdfExtract.ts)

## ADR-018 · Live Brand-in-Action Playground, Firestore Collection Hydration, Spec-Compliant MCP HTTP & Self-Hosted Agent-Kit Installer (2026-11-28)
- **Status:** Accepted
- **Decision:** Always regenerate `DESIGN.md` on brand mutations (with downloadable `/api/brands/:id/logos/:variant.svg` endpoints and serialized voice spectrum axes), hydrate brands & reviews from Firestore collections on cold start with startup RAG warm-indexing, enforce proper `OPTIONS`/`405` + `X-Qontext-Brand` on `/mcp`, add `POST /api/brands/:id/playground` (live parallel A/B generation + MCP trace + auto-fix + Gemini Brand Taste Judge), and serve a runnable zero-dependency installer at `GET /api/agent-kit/install.sh` with live hook telemetry.
- **Why:** Eliminates stale `DESIGN.md` drift after UI edits, cold-start wipeouts on Cloud Run, broken `GET /mcp` SPA HTML responses, non-runnable `qontext init` copy commands, and static before/after demo mocks.
- **Consequence / Exit:** Any brand edit propagates immediately to every connected agent; judges can execute both the live Brand Playground in the UI and `curl ... | sh` hooks in their own terminal with real ClickHouse telemetry.
- **Source:** [`infra/brands/playground.ts`](../infra/brands/playground.ts), [`infra/brands/store.ts`](../infra/brands/store.ts), [`infra/server.core.ts`](../infra/server.core.ts)

## ADR-019 · GCS Raw Asset Storage, Map-Reduce Visual Style Clusters & Unified Visual Brand RAG (2026-11-28)
- **Status:** Accepted
- **Decision:** Store arbitrary uploaded brand binaries (images, ZIPs, PDFs, SVGs) in the provisioned Cloud Storage bucket (`gs://${GCP_PROJECT_ID}-design-assets`, local fallback offline) via `POST /api/brands/:id/sources` with SHA-256 deduplication and lightweight Firestore metadata (`brand_sources`), run an incremental Map-Reduce Gemini Vision pipeline (`infra/brands/photoContext.ts`) that separates visual worlds into `photoClusters` with 2–4 Golden Reference photos per cluster, and index all clusters and labeled photos (`category: "imagery"`, `gcsUri`) into `BrandRagService` for unified MCP (`get_brand_photos`) and CLI (`qontext retrieve` / `brief`) retrieval.
- **Why:** Storing base64 images inside Firestore hits the 1 MiB document ceiling after ~10 uploads, and mixing studio cutouts, UI screenshots, and lifestyle photography into one flat style degrades Nano Banana / Veo outputs.
- **Consequence / Exit:** Teams can dump dozens or hundreds of mixed brand assets into one workspace without blowing Firestore limits or re-labeling existing photos; all GCS binaries and Firestore records remain exportable via `./infra/export-state.sh`.
- **Source:** [`infra/storage/gcs.ts`](../infra/storage/gcs.ts), [`infra/brands/sources.ts`](../infra/brands/sources.ts), [`infra/brands/photoContext.ts`](../infra/brands/photoContext.ts), [`infra/brands/ragIndexer.ts`](../infra/brands/ragIndexer.ts)

## ADR-020 · Complete Look & Feel RAG Chunks, Reusable Brand Fonts & `tokens.css` Delivery (2026-11-29)
- **Status:** Accepted
- **Decision:** Index every brand's full Look & Feel deterministically into `BrandRagService` via 5 compact master chunks (`master-colors`, `master-typography`, `master-spacing`, `master-voice`, `master-logos`) plus 1 scoped chunk per `subLayer`, accept user-uploaded font binaries (`.woff2`, `.woff`, `.ttf`, `.otf`) in `POST /api/brands/:id/sources` (stored in GCS and served with CORS/CORP headers at `/media/:assetId`), capture allowlisted public webfont stylesheets (`fonts.googleapis.com`, `fonts.bunny.net`, `api.fontshare.com`, `use.typekit.net`, `rsms.me`) during extraction/harvesting, and serve a sanitized drop-in `GET /api/brands/:id/tokens.css` stylesheet (`@import` + `@font-face` + `:root` CSS variables).
- **Why:** Previously Brand RAG missed master typography/colors/logos/voice chunks and only captured font family names without loadable font sources; never re-hosting third-party crawled font binaries avoids copyright/hotlink issues while uploaded company fonts + public font stylesheets give agents immediately renderable brand typography.
- **Consequence / Exit:** Any generated HTML/UI/slide or Brand Book can load `<link rel="stylesheet" href="/api/brands/:id/tokens.css">` to render in the real brand font and palette; 100% additive and reversible via `git revert` or Cloud Run revision rollback.
- **Source:** [`infra/brands/tokensCss.ts`](../infra/brands/tokensCss.ts), [`infra/brands/ragIndexer.ts`](../infra/brands/ragIndexer.ts), [`infra/brands/routes.ts`](../infra/brands/routes.ts)

## ADR-021 · Direct Logo Fetching + Gemini Vision Logo Verification (Replacing F13 Onboarding Vectorization) (2026-11-29)
- **Status:** Accepted
- **Decision:** Remove F13 Espresso raster-to-SVG conversion and references from the brand onboarding flow (`OnboardingIntake`, `LogoSvgStepCard`, `onboardingFlowUtils`), keep fetched header SVGs and PNG/WebP logos directly in their native format, and verify extracted logo candidates with Gemini Vision (`services/extractor/src/logoSelector.ts`, `gemini-3.8-flash` with `gemini-flash-latest` fallback) using a header screenshot and Playwright-rasterized candidate thumbnails.
- **Why:** Most target company sites already serve their real logo in the header as an SVG or clean PNG (`logo.svg` / `logo.png`), so raster-to-SVG conversion is out of scope; the real failure mode is selecting third-party seals or partner badges (e.g. TÜV badges) instead of the company's own mark.
- **Consequence / Exit:** Falls back cleanly to deterministic header heuristics (`canonicalizeExtractedLogos`) when `GEMINI_API_KEY` is absent or unavailable (keeping CI tests offline); F13 Espresso remains optional only in the separate Design Chat tool (ADR-010).
- **Source:** [`services/extractor/src/logoSelector.ts`](../services/extractor/src/logoSelector.ts), [`apps/web/src/components/onboarding/LogoSvgStepCard.tsx`](../apps/web/src/components/onboarding/LogoSvgStepCard.tsx)

## ADR-022 · Offline `.fig`, Local `.html`, and `.pptx`/`.docx` Ingestion in Universal Brand Sources Dump (2026-11-29)
- **Status:** Accepted
- **Decision:** Adopt `kiwi-schema@0.5.0` (MIT, `evanw/kiwi`) and `fzstd@0.1.1` (MIT, `101arrowz/fzstd`) in `services/extractor/` to decode local `.fig` exports (`canvas.fig` Kiwi schema + Zstd/Deflate scenegraph + `images/*` + `meta.json`) offline without a Figma API token (`services/extractor/src/figFileExtract.ts`), add zero-dependency `.html`/`.htm` and `.pptx`/`.docx` extractors (`infra/brands/officeHtmlExtract.ts`), and wire `.fig`, `.html`, `.pptx`, `.docx`, `.json`, and `.css` into `POST /api/brands/:id/sources` and the Brand Hub dropzone file picker.
- **Why:** Teams frequently hold local `.fig` exports, saved HTML pages, PowerPoint brand decks (`.pptx`), or Word guidelines (`.docx`) without live URLs or Figma PATs; `kiwi-schema` (by Figma's co-founder) decodes the self-describing schema embedded in `.fig` archives cleanly with zero native binaries, while Office Open XML and HTML parsing reuse existing ZIP/CSS/font-stylesheet extractors.
- **Consequence / Exit:** All new formats flow into GCS asset storage, BrandSystemProfile tokens/typography/guidelines, Gemini Vision photo clustering, and Brand RAG automatically; `apps/web` bundle size is unaffected because all parsers run server-side in `qontext-core`.
- **Source:** [`services/extractor/src/figFileExtract.ts`](../services/extractor/src/figFileExtract.ts), [`infra/brands/officeHtmlExtract.ts`](../infra/brands/officeHtmlExtract.ts), [`infra/brands/sources.ts`](../infra/brands/sources.ts)

## ADR-023 · Remove F13 Espresso Across Backend, Web UI & Infra (2026-11-29)
- **Status:** Accepted (Supersedes ADR-010)
- **Decision:** Remove all remaining F13 Espresso endpoints (`GET /api/f13/status`, `POST /api/f13/draw`), server client (`infra/ai/f13.ts`), secret bindings (`espresso-api-key` in `infra/cloudbuild.yaml`, `infra/deploy.sh`, `infra/bootstrap.sh`), and web chat UI (`apps/web/src/lib/f13.ts`, `VectorPreview.tsx`, model switcher in `ChatPanel.tsx` / `ChatKeyDrawer.tsx`).
- **Why:** F13 vectorization was already retired from onboarding (ADR-021) and is no longer part of the product scope; keeping unused proxies, secrets, and chat controls added surface area and confusion.
- **Consequence / Exit:** `ChatPanel` runs cleanly on `gemini-3.8-flash` only, `qontext-core` drops an external dependency and secret binding, and the web bundle shrinks further under the 150 KiB Brotli budget.
- **Source:** `chore/remove-f13-espresso` PR

## ADR-024 · Vonage Verify v2 2FA, Scoped MCP API Keys & MCP OAuth 2.1 (2026-11-29)
- **Status:** Accepted
- **Decision:** Protect `qontext-core` (`infra/auth/`) with fail-closed Vonage Verify v2 authentication (supporting Basic Auth SMS/WhatsApp OTP and JWT Silent Auth, phone allowlisting, and anti-SMS-pumping rate limits), HMAC-signed HttpOnly session cookies, Firestore-persisted SHA-256-hashed brand-scoped Bearer API keys (`qtx_live_...`), and full MCP OAuth 2.1 discovery + Dynamic Client Registration + PKCE `S256` consent (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/oauth/register`, `/oauth/authorize`, `/oauth/token`).
- **Why:** `qontext-core` previously exposed `/mcp`, `/api/brands/*`, `/api/gemini/*`, and `/api/extract*` unauthenticated on the public internet; placing Vonage 2FA at the human trust boundary (web login, key minting step-up, and OAuth consent) secures both the UI and automated AI agents without blocking background MCP tool calls.
- **Consequence / Exit:** Activates automatically once `vonage-api-key` and `vonage-api-secret` (or JWT app credentials) exist in GCP Secret Manager, while remaining 100% offline-testable in CI via mock mode; read-only brand assets (`tokens.css`, `logos/*`, `media/*`) continue rendering via HMAC `?sig=` URLs.
- **Source:** [`infra/auth/vonage.ts`](../infra/auth/vonage.ts), [`infra/auth/routes.ts`](../infra/auth/routes.ts), [`apps/web/src/components/VonageAuthGate.tsx`](../apps/web/src/components/VonageAuthGate.tsx)
