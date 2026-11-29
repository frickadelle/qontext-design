# Qontext Design — Brand as Software

> **The home for a company's brand and design system:** the single source of truth every AI coding & creative agent reads—and is verified against—so everything your company ships feels unmistakably like your brand.

Built for **Big Berlin Hack 2026** (`{Tech: Europe}`) by **Team KI Buben** (Julius Frick, Jan Heiselbetz, Luca Buss).

- **Live App (Google Cloud Run):** https://qontext-core-333429242603.europe-west3.run.app
- **GitHub Repository:** https://github.com/frickadelle/qontext-design
- **Track:** Qontext — *Brand as Software*
- **Partner Technologies (5):** Google DeepMind (Gemini), ClickHouse, Vonage, Aikido Security, Tavily
- **License:** [MIT](LICENSE)

---

## Table of Contents

1. [What Qontext Design Solves](#what-qontext-design-solves)
2. [Architecture Overview](#architecture-overview)
3. [Partner Technologies & Side Challenges](#partner-technologies--side-challenges)
4. [Gemini Models & AI Core Path](#gemini-models--ai-core-path)
5. [Monorepo Structure](#monorepo-structure)
6. [Quickstart & Local Setup](#quickstart--local-setup)
7. [Environment Variables](#environment-variables)
8. [REST API Reference](#rest-api-reference)
9. [MCP Server Reference (Streamable HTTP JSON-RPC 2.0)](#mcp-server-reference-streamable-http-json-rpc-20)
10. [Agent-Side Enforcement (`packages/agent-kit`)](#agent-side-enforcement-packagesagent-kit)
11. [Frameworks, Open-Source Libraries & Standards](#frameworks-open-source-libraries--standards)
12. [Testing, CI & Performance Budgets](#testing-ci--performance-budgets)
13. [Cloud Deployment (Google Cloud)](#cloud-deployment-google-cloud)
14. [Demo Hub & A/B Benchmarks](#demo-hub--ab-benchmarks)

---

## What Qontext Design Solves

When AI agents can ship UIs, decks, emails, and social campaigns in seconds, **brand taste and coherence** become the bottleneck. Qontext Design turns a company's brand into executable software across three pillars:

1. **A Home for the Brand (`apps/web/`, `infra/brands/`, `infra/storage/`):**
   A living workspace for logos (light/dark SVG & PNG), color palettes, typography & uploaded font binaries (`.woff2`/`.ttf`/`.otf`), spacing/radii tokens, visual photography clusters, multi-channel Tone of Voice, and scoped brand-tree sub-layers (`/`, `/web`, `/internal-tooling`, `/social`, `/email`, `/slides`, `/tv`). Every edit regenerates `DESIGN.md`, W3C DTCG tokens, and drop-in `tokens.css`, and re-indexes Firestore Vector RAG.
2. **Proactive, Agent-Driven Onboarding (`services/extractor/`, `infra/brands/sources.ts`):**
   Zero-friction onboarding regardless of starting material:
   - **Live URL Extraction:** Playwright + `dembrandt` (MIT) 2-layer archetype crawl with SSRF guards, Cloudflare early detection, computed-style token extraction, WCAG contrast checks, and **Gemini Vision logo verification** to filter out third-party badges/seals.
   - **Universal Brand Sources Dump:** Drag-and-drop ingestion for `.pdf` brandbooks (`unpdf`), local `.fig` exports (`kiwi-schema` + `fzstd`, no Figma API token required), `.pptx`/`.docx` decks, `.html`, `.css`, `.json`, `.svg`, font files, and ZIP archives stored in GCS with SHA-256 deduplication and Map-Reduce Gemini Vision photo clustering.
   - **Async Channel Voice Research:** Tavily + Gemini research across public LinkedIn, Instagram, and web presence to synthesize channel-specific Tone of Voice guidelines.
   - **No-Website-Yet Flow:** Guided AI interview that creates a complete brand system from scratch.
3. **Brand in Action (`infra/mcp/`, `packages/agent-kit/`, `infra/brands/playground.ts`, `demo/`):**
   - **Stateless MCP v2 Server (`/mcp` & `/mcp/:brandId`):** 12 tools, 5 prompts, and 4 resources usable from Claude Code, Cursor, Codex, or any MCP client, secured by **Vonage Verify v2 2FA + OAuth 2.1**.
   - **Deterministic Agent Hooks (`packages/agent-kit`):** Zero-dependency CLI & Claude Code hooks (`UserPromptSubmit` brief injection, `PostToolUse` source compliance check, `Stop` gate with headless Chrome rendered pixel measurement & agent self-review).
   - **Live Brand Playground & A/B Benchmarks:** Side-by-side baseline vs. Qontext generation with MCP trace, auto-fix loop, and Gemini Brand Taste Judge—backed by reproducible 8-model and 50-company benchmarks in [`demo/`](demo/README.md).

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser / Brand Team"] --> Core["Cloud Run: qontext-core<br/>(Bun HTTP + React SPA + REST + MCP + OAuth 2.1)"]
  Agent["Coding / Creative Agents<br/>(Claude Code, Cursor, Codex)"] -->|POST /mcp + OAuth 2.1| Core
  Agent -->|CLI Hooks| Kit["packages/agent-kit<br/>(Prompt / PostToolUse / Stop Gate)"]
  Kit -->|GET /api/brands/:id + Telemetry| Core

  Core -->|Crawl / Extract| Extractor["Cloud Run: qontext-extractor<br/>(Playwright + dembrandt + Gemini Vision)"]
  Core -->|Brand Profiles & 768-dim Vector RAG| Firestore["Firestore Native (eur3)"]
  Core -->|Logos, Fonts, Photos, PDFs| GCS["Cloud Storage Bucket"]
  Core -->|LLM, Vision, Image, Video, Embeddings| Gemini["Google Gemini API"]
  Core -->|SMS / OTP 2FA Verify v2| Vonage["Vonage Verify v2"]
  Core -->|Async Channel Voice Search| Tavily["Tavily Search API"]
  Core -->|Real-time Agent Telemetry| CH["ClickHouse Cloud (qontext_events)"]
```

---

## Partner Technologies & Side Challenges

| Partner | Side Challenge | How Qontext Design Uses It | Key Files |
| --- | --- | --- | --- |
| **Google DeepMind** | *Best use of Gemini* | Powers the entire live AI core path: `gemini-3.8-flash` (onboarding, Vision logo verification, Map-Reduce photo clustering, Tone of Voice, Brand Playground Judge, design chat), `gemini-2.5-flash-image` (Nano Banana on-brand image generation), `veo-2.0-generate-001` (video generation), and `gemini-embedding-001` (768-dim Firestore Vector Search RAG). | [`infra/ai/gemini.ts`](infra/ai/gemini.ts), [`infra/ai/media.ts`](infra/ai/media.ts), [`infra/rag/firestore.ts`](infra/rag/firestore.ts), [`services/extractor/src/logoSelector.ts`](services/extractor/src/logoSelector.ts) |
| **ClickHouse** | *Best Build on ClickHouse* | Real-time agent telemetry & compliance analytics (`qontext_events` MergeTree table partitioned by month). Tracks `hook_classify`, `stop_gate`, `mcp_tool_call`, `drift_detected`, `extract_job`, and `web_action` events with sub-second aggregations powering the live Analytics dashboard. | [`infra/clickhouse/schema.sql`](infra/clickhouse/schema.sql), [`infra/telemetry/clickhouse.ts`](infra/telemetry/clickhouse.ts), [`apps/web/src/components/AnalyticsView.tsx`](apps/web/src/components/AnalyticsView.tsx) |
| **Vonage** | *Lock It Down with 2FA* | Full 4-step **Vonage Verify v2** 2FA flow protecting the workspace, API keys, and MCP OAuth 2.1 consent: **(1) Trigger** (named login or MCP OAuth consent) → **(2) Delivery** (OTP via Vonage Verify v2) → **(3) Verification** (server-side code check) → **(4) Result** (access granted with signed session & personal MCP token, or denied). | [`infra/auth/vonage.ts`](infra/auth/vonage.ts), [`infra/auth/routes.ts`](infra/auth/routes.ts), [`infra/auth/oauthPage.ts`](infra/auth/oauthPage.ts), [`infra/auth/middleware.ts`](infra/auth/middleware.ts) |
| **Aikido Security** | *Most Secure Build* | Three-layer security integration: **(1) Aikido Safe Chain** (`v1.5.30`, SHA-256 pinned) wrapping `bun install` in CI to block supply-chain malware; **(2) Aikido MCP** (`@aikidosec/mcp` in `.mcp.json`) for on-demand SAST/secrets scanning during coding; **(3) Aikido Local Scanner** workflow (`.github/workflows/aikido.yml`) + Gitleaks secret gate on every PR & push. | [`.mcp.json`](.mcp.json), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/aikido.yml`](.github/workflows/aikido.yml), [`infra/setup-aikido-gcp.sh`](infra/setup-aikido-gcp.sh) |
| **Tavily** | *Best use of Tavily* | Asynchronous brand & social-channel research (`POST https://api.tavily.com/search`) discovering real brand copy across LinkedIn, Instagram, and web channels to ground channel-specific Tone of Voice specs. | [`infra/ai/tavily.ts`](infra/ai/tavily.ts), [`infra/brands/toneContext.ts`](infra/brands/toneContext.ts) |

---

## Gemini Models & AI Core Path

All Gemini API calls execute **server-side** on `qontext-core` and `qontext-extractor` with `GEMINI_API_KEY` stored exclusively in GCP Secret Manager (`gemini-api-key`)—zero API keys are ever committed to Git or bundled into `apps/web`.

| Capability | Primary Model | Fallback Model | Implementation |
| --- | --- | --- | --- |
| Brand Chat, Onboarding, Structured Extraction & Taste Judge | `gemini-3.8-flash` | `gemini-flash-latest` | [`infra/ai/gemini.ts`](infra/ai/gemini.ts), [`infra/brands/playground.ts`](infra/brands/playground.ts) |
| Multimodal Logo Verification (header screenshot + thumbnails) | `gemini-3.8-flash` | `gemini-flash-latest` | [`services/extractor/src/logoSelector.ts`](services/extractor/src/logoSelector.ts) |
| Map-Reduce Visual Photo Clustering & Golden References | `gemini-3.8-flash` | `gemini-flash-latest` | [`infra/brands/photoContext.ts`](infra/brands/photoContext.ts) |
| On-Brand Image Generation (Nano Banana) | `gemini-2.5-flash-image` | `gemini-2.0-flash-exp-image-generation` | [`infra/ai/media.ts`](infra/ai/media.ts), [`infra/mcp/mediaTools.ts`](infra/mcp/mediaTools.ts) |
| On-Brand Video Generation (Veo) | `veo-2.0-generate-001` | — | [`infra/ai/media.ts`](infra/ai/media.ts), [`infra/mcp/mediaTools.ts`](infra/mcp/mediaTools.ts) |
| 768-dim Brand RAG Embeddings (Firestore `findNearest` COSINE) | `gemini-embedding-001` | `text-embedding-004` | [`infra/rag/firestore.ts`](infra/rag/firestore.ts) |
| Automated PR Review Maintainer (GitHub Actions) | `gemini-3.8-flash` | `gemini-4-hydrogen` | [`scripts/gemini-pr-maintainer.mjs`](scripts/gemini-pr-maintainer.mjs) |

---

## Monorepo Structure

| Path | Package / Service | Responsibility |
| --- | --- | --- |
| [`apps/web/`](apps/web/) | `@qontext/web` | React 19 + Vite 6 + Tailwind v4 SPA (Onboarding, Brand Home, Asset Library, Playground, Analytics, Team/2FA Auth). Served statically by `qontext-core`. |
| [`infra/`](infra/) | `qontext-core` runtime & GCP IaC | Bun HTTP server (`server.core.ts`), Brand Store (`brands/`), Stateless MCP (`mcp/`), Firestore Vector RAG (`rag/`), Vonage 2FA & OAuth 2.1 (`auth/`), ClickHouse telemetry (`telemetry/`, `clickhouse/`), GCS storage (`storage/`), Gemini/Tavily clients (`ai/`), Cloud Build & bootstrap scripts. |
| [`services/extractor/`](services/extractor/) | `@qontext/extractor` | Isolated Cloud Run Playwright + Chromium worker (`dembrandt`, `culori`, `svgo`, `unpdf`, `kiwi-schema`, `fzstd`, Gemini Vision logo selector). |
| [`packages/agent-kit/`](packages/agent-kit/) | Qontext Agent Kit | Zero-dependency Node/Bun CLI (`qontext init \| pull \| retrieve \| check \| verify \| hook`) for deterministic agent-side brand enforcement. |
| [`packages/schema/`](packages/schema/) | `@qontext/schema` | Shared TypeScript contracts across extractor, core API, and web UI. |
| [`demo/`](demo/) | Presentation & A/B Suite | Self-contained HTML demo hub, 8-model & 50-company A/B benchmarks, and Bundesliga / MEILLER brand showcases. |
| [`docs/`](docs/) | Documentation & ADRs | 23 Architecture Decision Records ([`docs/decisions.md`](docs/decisions.md)), meeting notes ([`docs/meetings.md`](docs/meetings.md)), and PRDs. |

---

## Quickstart & Local Setup

### Prerequisites

- **Bun** `>= 1.2` (`curl -fsSL https://bun.sh/install | bash`)
- **Node.js** `>= 18` (optional, for running `packages/agent-kit` in Node-only repos)
- Optional for full live integrations: `GEMINI_API_KEY`, ClickHouse Cloud credentials, Vonage Verify v2 credentials, `TAVILY_API_KEY` (all subsystems degrade cleanly to offline/in-memory fallbacks when env vars are unset).

### 1. Install Dependencies

```bash
git clone https://github.com/frickadelle/qontext-design.git
cd qontext-design
bun install
cp .env.example .env
```

### 2. Run Locally (Frontend + Core API + Optional Extractor)

```bash
# Terminal 1 — Build frontend bundle & start qontext-core (API, MCP, Auth, Static UI on :8080)
bun run build
bun run infra/server.core.ts

# Terminal 2 (optional) — Hot-reload Vite dev server for apps/web (:5173)
bun run dev

# Terminal 3 (optional) — Start Playwright brand extractor worker (:8081)
PORT=8081 bun run --cwd services/extractor start
```

Open `http://localhost:8080` (or `http://localhost:5173` during frontend development).

### 3. Verify Health & Tests (100% Offline)

```bash
# Run full unit & integration test suite (zero API quota used)
bun run test

# Typecheck & production build + strict Brotli bundle budget check
bun run typecheck
bun run build
bun scripts/check-bundle-budget.mjs apps/web/dist

# Check live health endpoint
curl -s http://localhost:8080/api/health | jq .
```

---

## Environment Variables

Copy [`.env.example`](.env.example) to `.env` for local development. **Never commit `.env` or real keys.**

| Variable | Service | Required? | Purpose |
| --- | --- | --- | --- |
| `PORT` | `qontext-core` / `extractor` | No (`8080`) | HTTP listen port |
| `EXTRACTOR_URL` | `qontext-core` | No | URL of `qontext-extractor` worker (e.g. `http://localhost:8081`) |
| `GEMINI_API_KEY` | `qontext-core` / `extractor` | For live AI | Google Gemini API key (Secret Manager `gemini-api-key` on Cloud Run) |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL` | `qontext-core` | No | Override default `gemini-3.8-flash` / `gemini-flash-latest` |
| `GEMINI_IMAGE_MODEL` / `GEMINI_VIDEO_MODEL` | `qontext-core` | No | Override `gemini-2.5-flash-image` / `veo-2.0-generate-001` |
| `RAG_EMBEDDING_MODEL` | `qontext-core` | No | Override `gemini-embedding-001` |
| `GCP_PROJECT_ID` / `GCS_ASSETS_BUCKET` | `qontext-core` | For GCP | Enables Firestore Native & GCS persistence (falls back to in-memory/local disk offline) |
| `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `CLICKHOUSE_DATABASE` | `qontext-core` | For ClickHouse | ClickHouse Cloud HTTP endpoint & credentials for `qontext_events` |
| `VONAGE_API_KEY`, `VONAGE_API_SECRET`, `VONAGE_VERIFY_BRAND` | `qontext-core` | For 2FA | Vonage Verify v2 SMS/OTP authentication |
| `QONTEXT_AUTH_SECRET`, `QONTEXT_ALLOWED_PHONES`, `QONTEXT_AUTH_REQUIRED` | `qontext-core` | For 2FA | Session signing secret, phone allowlist, and strict auth enforcement toggle |
| `QONTEXT_AUTH_DEV_MOCK` | `qontext-core` | Local dev | Enables deterministic local OTP mock without sending real SMS |
| `TAVILY_API_KEY` | `qontext-core` | For Tavily | Enables async multi-channel Tone of Voice web/social research |
| `FIGMA_ACCESS_TOKEN` / `INSTAGRAM_ACCESS_TOKEN` | `qontext-core` / `extractor` | Optional | Optional live Figma REST & Instagram Graph connectors (`.fig` files work offline without a token) |
| `AIKIDO_API_KEY` | GitHub Actions / MCP | Optional | Activates `.github/workflows/aikido.yml` local scanner PR/release gates |

---

## REST API Reference

All endpoints are served from `qontext-core` (`https://qontext-core-333429242603.europe-west3.run.app` or `http://localhost:8080`).

### Health & Agent Kit Distribution

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service status, connected backends (Firestore, GCS, Gemini, ClickHouse, Vonage, MCP). |
| `GET` | `/api/agent-kit/install.sh` | Self-hosted zero-dependency installer script (`curl -fsSL .../api/agent-kit/install.sh \| sh`). |
| `GET` | `/api/agent-kit/files/:file` | Serves individual `packages/agent-kit` runtime modules. |

### Brands, Assets, Deliverables & Playground

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/brands` | List all stored brand systems. |
| `POST` | `/api/brands/from-extract` | Convert an extraction result into a persisted `BrandSystemProfile` + trigger RAG indexing. |
| `GET` / `PUT` / `DELETE` | `/api/brands/:id` | Read, update (auto-regenerates `DESIGN.md` & re-indexes RAG), or delete a brand. |
| `GET` | `/api/brands/:id/design.md` | Download generated `DESIGN.md` (`@google/design.md` open standard). |
| `GET` | `/api/brands/:id/tokens.css` | Drop-in sanitized stylesheet (`@import` + `@font-face` + `:root` CSS variables). |
| `GET` | `/api/brands/:id/deliverables/:channel` | Channel-scoped deliverable spec (`?format=md` for Markdown) across 7 channels (`web`, `email`, `linkedin`, `instagram`, `slides`, `internal-app`, `tv`). |
| `GET` | `/api/brands/:id/logos/:variant.svg` | Download canonical light/dark SVG brand logos. |
| `GET` | `/api/brands/:id/brand-book.html` | Rendered standalone HTML Brand Book. |
| `POST` / `GET` | `/api/brands/:id/sources` | Upload brand binaries (images, PDFs, `.fig`, `.pptx`, `.docx`, `.html`, `.woff2`/`.ttf`/`.otf`, ZIPs) to GCS with Vision clustering. |
| `POST` | `/api/brands/:id/playground` | Live parallel A/B generation (Baseline vs. Qontext MCP) + auto-fix + Gemini Brand Taste Judge. |
| `GET` / `POST` / `PATCH` | `/api/brands/:id/reviews[/:reviewId]` | Human-in-the-loop review queue for agent-proposed brand updates & unresolved drift escalations. |

### Extraction, Gemini & Brand RAG

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/extract` | Proxy to `qontext-extractor` (Playwright + `dembrandt` + Gemini Vision logo verification). |
| `POST` | `/api/extract/pdf` | In-process PDF brandbook & embedded visual extraction (`unpdf`). |
| `POST` | `/api/extract/tokens` | Parse CSS/JSON/W3C DTCG design tokens. |
| `POST` | `/api/extract/figma` | Extract styles & tokens from Figma file URLs. |
| `POST` | `/api/extract/social` | Extract visual & voice signals from social profiles. |
| `GET` | `/api/connectors/status` | Report configured external connector status. |
| `GET` / `POST` | `/api/gemini/status`, `/api/gemini/chat`, `/api/gemini/structured` | Server-side Gemini 3.8 Flash proxy for chat and structured JSON extraction. |
| `GET` / `POST` | `/api/rag/status`, `/api/rag/index`, `/api/rag/retrieve` | 4-dimension Brand RAG (`companyId`, `treePath`, `audience`, `channel`) backed by Firestore Native Vector Search. |

### Authentication (Vonage Verify v2 2FA & OAuth 2.1 for MCP)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/auth/status`, `/api/auth/me` | Auth enforcement status and current authenticated user profile + personal MCP token. |
| `POST` | `/api/auth/start`, `/api/auth/verify`, `/api/auth/logout` | 4-step Vonage Verify v2 SMS/OTP login & session lifecycle. |
| `PATCH` | `/api/auth/profile` | Update user display name. |
| `POST` | `/api/auth/personal-token/rotate` | Rotate personal MCP bearer token. |
| `GET` / `POST` | `/api/auth/team`, `/api/auth/keys` | Team directory & scoped API key management. |
| `GET` | `/.well-known/oauth-protected-resource[/mcp*]`, `/.well-known/oauth-authorization-server` | RFC 9728 / OAuth 2.1 discovery metadata for 1-click MCP client auth. |
| `GET` / `POST` | `/oauth/register`, `/oauth/authorize`, `/oauth/authorize/start`, `/oauth/authorize/approve`, `/oauth/authorize/approve-session`, `/oauth/token` | Dynamic Client Registration (DCR) + PKCE OAuth 2.1 authorization code flow gated by Vonage 2FA. |

### Telemetry & Analytics (ClickHouse)

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/telemetry/events` | Ingest agent hook, Stop-gate, MCP, and drift events into ClickHouse `qontext_events`. |
| `POST` | `/api/telemetry/simulate`, `/api/telemetry/flush` | Seed demo telemetry or flush buffered batches to ClickHouse. |
| `GET` | `/api/analytics[/:companyId]` | Real-time compliance KPIs, latency percentiles, drift breakdown, and agent leaderboard from ClickHouse. |

---

## MCP Server Reference (Streamable HTTP JSON-RPC 2.0)

Connect any MCP client (Claude Code, Cursor, Codex) to:
- **Workspace endpoint:** `POST https://qontext-core-333429242603.europe-west3.run.app/mcp` (pass `X-Qontext-Brand: <slug>` or `brandId` argument)
- **Brand-scoped endpoint:** `POST https://qontext-core-333429242603.europe-west3.run.app/mcp/<brandId>`

### Tools (12)

| Tool | Purpose |
| --- | --- |
| `get_brand_brief` | Scoped brand brief (master tokens + sub-layer overrides + component catalog) for a `treePath`. |
| `get_brand_tokens` | Structured color, typography, spacing, and radius tokens (W3C DTCG compatible). |
| `get_brand_components` | Scoped UI component specs and code examples. |
| `get_brand_voice` | Channel-specific Tone of Voice spectrum, do/don't rules, and vocabulary. |
| `get_brand_assets` | Canonical brand logos (light/dark SVG URLs) and uploaded fonts. |
| `get_brand_photos` | Visually clustered photography & Golden Reference photos from GCS + Vector RAG. |
| `get_brand_deliverable` | Ready-to-execute deliverable brief across 7 channels (`web`, `email`, `linkedin`, `instagram`, `slides`, `internal-app`, `tv`). |
| `retrieve_brand_assets` | Semantic 768-dim vector search across brand assets, tokens, and imagery. |
| `get_brand_image` | Pass `context` (e.g. "Black Friday offer, Instagram"): reuses a fitting Asset Library photo (Gemini fit check), otherwise generates one via Nano Banana and adds it to the Asset Library. |
| `generate_brand_image` | Generate on-brand imagery via Gemini Nano Banana (`gemini-2.5-flash-image`) grounded in brand tokens & Golden References. |
| `generate_brand_video` | Start/poll on-brand video generation via Veo (`veo-2.0-generate-001`). |
| `check_brand_compliance` | Deterministic token/color/font compliance check against the active brand system. |
| `propose_brand_update` | Escalate a proposed token/rule change into the Brand Home human review queue. |

### Prompts (5) & Resources (4)

- **Prompts:** `landing-page`, `pitch-deck`, `social-post`, `email-campaign`, `brand-copy`
- **Resources:** `Brand DESIGN.md`, `Brand tokens.css`, `Brand W3C DTCG Tokens`, `Channel Deliverable`

---

## Agent-Side Enforcement (`packages/agent-kit`)

MCP makes brand context *available*; hooks make compliance *automatic*. Install into any repository with zero dependencies:

```bash
# Self-hosted one-liner from qontext-core
curl -fsSL https://qontext-core-333429242603.europe-west3.run.app/api/agent-kit/install.sh | sh

# Or run directly from this monorepo
node packages/agent-kit/src/cli.mjs init \
  --source https://qontext-core-333429242603.europe-west3.run.app/api/brands/finn \
  --path /internal-tooling
```

`qontext init` wires `.claude/settings.json` and `AGENTS.md`:

| Hook / Command | When It Runs | What It Enforces |
| --- | --- | --- |
| `UserPromptSubmit` (`qontext pull`) | Before agent generates UI | Injects the scoped brand brief for the detected brand-tree branch. |
| `PostToolUse` (`qontext check`) | After every UI file edit (ms) | Flags off-palette colors and foreign fonts in source code and suggests the nearest brand token. |
| `Stop` (`qontext verify`) | Before agent finishes | Renders edited UI in local headless Chrome (~1s/file), measures computed colors, fonts, control heights & radii against surface constraints, and triggers agent screenshot self-review (max 3 rounds). |

See [`packages/agent-kit/README.md`](packages/agent-kit/README.md) for full CLI details.

---

## Frameworks, Open-Source Libraries & Standards

Every adopted library uses a permissive license (`MIT` or `Apache-2.0`)—see [`AGENTS.md`](AGENTS.md) and [`docs/decisions.md`](docs/decisions.md):

- **Runtime & Frontend:** Bun, TypeScript 5.8, React 19, Vite 6, Tailwind CSS 4, `lucide-react` (ISC), `dompurify` (Apache-2.0), `react-colorful` (MIT).
- **Extraction & Asset Processing:** `playwright-core` (Apache-2.0), `dembrandt` (MIT), `culori` (MIT), `svgo` (MIT), `unpdf` (MIT), `kiwi-schema` (MIT, offline `.fig` decoding), `fzstd` (MIT).
- **Open Standards:** `@google/design.md` (`DESIGN.md` format), W3C Design Tokens Community Group (`DTCG 2025.10`), Model Context Protocol (MCP Streamable HTTP JSON-RPC 2.0), OAuth 2.1 + PKCE + RFC 9728.
- **Security & DevOps:** Aikido Safe Chain + `@aikidosec/mcp` + `aikidosecurity/local-scanner`, Gitleaks, `shellcheck`, GitHub Actions, Google Cloud Build.

---

## Testing, CI & Performance Budgets

CI (`.github/workflows/ci.yml`) runs in **under 1 minute** on every PR and push to `main`:

1. **Secret Scan (Gitleaks):** Blocks any accidentally committed API key or credential.
2. **Infra & Workflow Check:** Runs `shellcheck -S warning infra/*.sh scripts/*.sh`.
3. **Sub-1-Min Bun Gate (wrapped in Aikido Safe Chain):** Runs `bun run test`, `bun run typecheck`, `bun run build`, and enforces strict **Brotli frontend bundle budgets** (`scripts/check-bundle-budget.mjs`):
   - Entry JS: `≤ 150 KiB`
   - Lazy route JS: `≤ 50 KiB`
   - Total CSS: `≤ 20 KiB`
4. **Aikido Security Advisor (`.github/workflows/aikido.yml`):** Runs SAST / SCA / IaC / Secrets gating when `AIKIDO_API_KEY` is configured or via the Aikido GitHub App.

---

## Cloud Deployment (Google Cloud)

Every merge to `main` deploys automatically via Cloud Build (`infra/cloudbuild.yaml`) to two isolated Cloud Run services:

- **`qontext-core`** (`europe-west3`, warm `min=1`, 512 MiB): Static Web UI + REST API + MCP + Vonage 2FA + ClickHouse telemetry + Firestore Vector RAG.
- **`qontext-extractor`** (`europe-west3`, `min=0`, 2 GiB, private IAM): Playwright + Chromium + `dembrandt` brand extraction worker.

For one-command GCP bootstrap, Secret Manager setup, Workload Identity Federation (WIF), and pre-teardown state export (`./infra/export-state.sh`), see [`infra/README.md`](infra/README.md).

---

## Demo Hub & A/B Benchmarks

Open the self-contained presentation & benchmark hub locally (no server required):

```bash
open demo/index.html
```

Includes:
- **8-Model A/B Benchmark** (`demo/ab-testing/meiller-8-models/report.html`): 8 frontier models × 3 conditions (24 rendered pages) proving brand-compliance uplift with Qontext.
- **50-Company Extraction Audit** (`demo/ab-testing/sweep-50/neon-verified-50.json`): Live extraction quality across 50 real-world company sites.
- **Multi-Format & Bundesliga Showcases** (`demo/football/index.html`, `demo/ab-testing/social-ads/report.html`): Landing pages, 600px HTML newsletters, and social ad formats.

---

## Further Documentation

- [`docs/decisions.md`](docs/decisions.md) — 23 Architecture Decision Records (ADRs) documenting every technical choice.
- [`infra/README.md`](infra/README.md) — GCP bootstrap, Cloud Run deploys, Secret Manager, and handover export.
- [`packages/agent-kit/README.md`](packages/agent-kit/README.md) — Agent-side enforcement hooks and CLI reference.
- [`demo/README.md`](demo/README.md) — Presentation hub and reproducible A/B testing benchmarks.
- [`AGENTS.md`](AGENTS.md) — Repository engineering contract and Open-Source-First policy.
