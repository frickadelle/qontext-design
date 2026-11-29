# Qontext Design — Brand as Software

> **The home for a company's brand and design system:** the single source of truth every AI coding & creative agent reads—and is verified against—so everything your company ships feels unmistakably like your brand.

Built for **Big Berlin Hack 2026** (`{Tech: Europe}`) by **Team KI Buben** (Julius Frick, Jan Heiselbetz, Luca Buss).

- **Live App (Google Cloud Run):** https://qontext-core-333429242603.europe-west3.run.app
- **GitHub Repository:** https://github.com/frickadelle/qontext-design
- **Track:** Qontext — *Brand as Software*
- **Partner Technologies (5):** Google DeepMind (Gemini), ClickHouse, Vonage, Aikido Security, Tavily
- **License:** [MIT](LICENSE)

---

## Product Tour (Live Screenshots)

### 1. Brand Home — Living Tokens, Logos, Typography & Editable Tone of Voice
![Qontext Brand Home — FINN Brandbook](docs/screenshots/brand-home.png)

### 2. Proactive Onboarding — URL, Figma, PDF, `.fig`, Office & Universal Brand Dump
![Qontext Brand Onboarding — Universal Brand Import](docs/screenshots/onboarding-import.png)

### 3. Brand in Action — 1-Click Hosted MCP & CLI Setup
![Qontext MCP Client Setup](docs/screenshots/setup-mcp.png)

### 4. Real-Time Agent Telemetry & Drift Diagnostics (ClickHouse Live — 58 ms)
![Qontext ClickHouse Live Analytics](docs/screenshots/analytics-clickhouse.png)

### 5. Workspace Access, Scoped MCP Keys & Vonage Verify v2 2FA / OAuth 2.1
![Qontext Access & MCP Security](docs/screenshots/access-vonage-2fa.png)

---

## Table of Contents

1. [What Qontext Design Solves](#what-qontext-design-solves)
2. [Architecture Overview](#architecture-overview)
3. [Partner Technologies & Side Challenges](#partner-technologies--side-challenges)
4. [Gemini Models & AI Core Path](#gemini-models--ai-core-path)
5. [Monorepo Structure](#monorepo-structure)
6. [Quickstart & Local Setup](#quickstart--local-setup)
7. [Environment Variables](#environment-variables)
8. [REST API Reference (Detailed Endpoint Guide)](#rest-api-reference-detailed-endpoint-guide)
9. [MCP Server Reference (13 Tools, 5 Prompts, 4 Resources)](#mcp-server-reference-13-tools-5-prompts-4-resources)
10. [Agent Kit CLI — 1:1 MCP Parity (`packages/agent-kit`)](#agent-kit-cli--11-mcp-parity-packagesagent-kit)
11. [Frameworks, Open-Source Libraries & Standards](#frameworks-open-source-libraries--standards)
12. [Testing, CI & Performance Budgets](#testing-ci--performance-budgets)
13. [Cloud Deployment (Google Cloud)](#cloud-deployment-google-cloud)
14. [Demo Hub & A/B Benchmarks](#demo-hub--ab-benchmarks)

---

## What Qontext Design Solves

When AI agents can ship UIs, decks, emails, and social campaigns in seconds, **brand taste and coherence** become the bottleneck. Qontext Design turns a company's brand into executable software across three pillars:

1. **A Home for the Brand (`apps/web/`, `infra/brands/`, `infra/storage/`):**
   A living workspace for light/dark SVG & PNG logos, editable color palettes, typography & uploaded font binaries (`.woff2`/`.ttf`/`.otf`), interactive corner radii, detected icon libraries, visual photography clusters with reverse-engineered reference prompts, editable multi-channel Tone of Voice, and scoped brand-tree sub-layers (`/`, `/web`, `/internal-tooling`, `/social`, `/email`, `/slides`, `/tv`). Every edit regenerates `DESIGN.md`, W3C DTCG tokens, and drop-in `tokens.css`, and re-indexes Firestore Vector RAG.
2. **Proactive, Agent-Driven Onboarding (`services/extractor/`, `infra/brands/deepCrawl.ts`, `infra/brands/sources.ts`):**
   Zero-friction onboarding regardless of starting material:
   - **Fast 2-Level Scrape + Async 5-Level Deep Crawl:** Playwright + `dembrandt` (MIT) extracts tokens immediately on level 2 (with SSRF guards, Cloudflare early detection, WCAG contrast checks, reusable icon library detection, and **Gemini Vision logo verification**), then continues an asynchronous 5-level deep crawl in the background to enrich assets and icons without clobbering user edits.
   - **Universal Brand Sources Dump:** Drag-and-drop ingestion for `.pdf` brandbooks (`unpdf`), offline `.fig` exports (`kiwi-schema` + `fzstd`, no Figma API token required), `.pptx`/`.docx` decks, `.html`, `.css`, `.json`, `.svg`, font files, and ZIP archives stored in GCS with SHA-256 deduplication and Map-Reduce Gemini Vision photo clustering.
   - **Async Channel Voice Research:** Tavily + Gemini research across public LinkedIn, Instagram, and web presence to synthesize editable, channel-specific Tone of Voice guidelines.
   - **No-Website-Yet Flow:** Guided AI interview that creates a complete brand system from scratch.
3. **Brand in Action (`infra/mcp/`, `packages/agent-kit/`, `infra/brands/playground.ts`, `demo/`):**
   - **Stateless Hosted MCP v2 Server (`/mcp` & `/mcp/:brandId`):** **13 tools** (including smart reuse-or-generate `get_brand_image`), **5 prompts**, and **4 resources** usable from Claude Code, Cursor, Codex, Antigravity, or Higgsfield, secured by **Vonage Verify v2 2FA + scoped API keys + OAuth 2.1**.
   - **1:1 Parity Zero-Dependency CLI (`packages/agent-kit`):** Every MCP tool is mirrored as a CLI command (`qontext pull | tokens | components | voice | assets | photos | deliverable | retrieve | check | verify | screenshot | propose`) with deterministic source checks and headless Chrome rendered pixel verification.
   - **Live Brand Playground & A/B Benchmarks:** Side-by-side baseline vs. Qontext generation with MCP trace, auto-fix loop, and Gemini Brand Taste Judge—backed by reproducible 8-model and 50-company benchmarks in [`demo/`](demo/README.md).

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser / Brand Team"] --> Core["Cloud Run: qontext-core<br/>(Bun HTTP + React SPA + REST + MCP + OAuth 2.1)"]
  Agent["Coding & Creative Agents<br/>(Claude Code, Cursor, Codex, Antigravity)"] -->|POST /mcp/:brandId| Core
  Agent -->|1:1 Parity CLI| Kit["packages/agent-kit<br/>(qontext CLI + Chrome Verify)"]
  Kit -->|MCP / REST + Telemetry| Core

  Core -->|2-Level Scrape + 5-Level Deep Crawl| Extractor["Cloud Run: qontext-extractor<br/>(Playwright + dembrandt + Gemini Vision)"]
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
| **Google DeepMind** | *Best use of Gemini* | Powers the entire live AI core path: `gemini-3.8-flash` (onboarding, Vision logo verification, Map-Reduce photo clustering, asset fit judging, Tone of Voice, Brand Playground Judge, design chat), `gemini-2.5-flash-image` (Nano Banana on-brand image generation), `veo-2.0-generate-001` (video generation), and `gemini-embedding-001` (768-dim Firestore Vector Search RAG). | [`infra/ai/gemini.ts`](infra/ai/gemini.ts), [`infra/ai/media.ts`](infra/ai/media.ts), [`infra/rag/firestore.ts`](infra/rag/firestore.ts), [`services/extractor/src/logoSelector.ts`](services/extractor/src/logoSelector.ts) |
| **ClickHouse** | *Best Build on ClickHouse* | Real-time agent telemetry & root-cause drift analytics (`qontext_events` MergeTree table partitioned by month). Tracks `hook_classify`, `stop_gate`, `mcp_tool_call`, `drift_detected`, `extract_job`, and `web_action` events with ~58 ms live queries powering [`AnalyticsView.tsx`](apps/web/src/components/AnalyticsView.tsx). | [`infra/clickhouse/schema.sql`](infra/clickhouse/schema.sql), [`infra/telemetry/clickhouse.ts`](infra/telemetry/clickhouse.ts), [`apps/web/src/components/AnalyticsView.tsx`](apps/web/src/components/AnalyticsView.tsx) |
| **Vonage** | *Lock It Down with 2FA* | Full 4-step **Vonage Verify v2** 2FA flow protecting workspace login, team directory, personal MCP keys, and MCP OAuth 2.1 consent: **(1) Trigger** → **(2) Delivery** (SMS OTP via Vonage Verify v2) → **(3) Verification** (server-side code check) → **(4) Result** (signed session + personal MCP token granted or denied). *(Default `QONTEXT_AUTH_REQUIRED=false` on the open hackathon preview; toggle `QONTEXT_AUTH_REQUIRED=true` to enforce 2FA across all routes.)* | [`infra/auth/vonage.ts`](infra/auth/vonage.ts), [`infra/auth/routes.ts`](infra/auth/routes.ts), [`infra/auth/oauthPage.ts`](infra/auth/oauthPage.ts), [`infra/auth/middleware.ts`](infra/auth/middleware.ts) |
| **Aikido Security** | *Most Secure Build* | Three-layer security integration: **(1) Aikido GitHub App** (`Aikido Security: check code` & `Deep Review` running on every PR); **(2) Aikido Safe Chain** (`v1.5.30`, SHA-256 pinned) wrapping `bun install` in CI to block supply-chain malware; **(3) Aikido MCP** (`@aikidosec/mcp` in `.mcp.json`) + `.github/workflows/aikido.yml` local scanner + Gitleaks secret gate. | [`.mcp.json`](.mcp.json), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/aikido.yml`](.github/workflows/aikido.yml), [`infra/setup-aikido-gcp.sh`](infra/setup-aikido-gcp.sh) |
| **Tavily** | *Best use of Tavily* | Asynchronous brand & social-channel research (`POST https://api.tavily.com/search`) discovering real brand copy across LinkedIn, Instagram, and web channels to ground editable channel-specific Tone of Voice specs. | [`infra/ai/tavily.ts`](infra/ai/tavily.ts), [`infra/brands/toneContext.ts`](infra/brands/toneContext.ts) |

---

## Gemini Models & AI Core Path

All Gemini API calls execute **server-side** on `qontext-core` and `qontext-extractor` with `GEMINI_API_KEY` stored exclusively in GCP Secret Manager (`gemini-api-key`)—zero API keys are committed to Git or bundled into `apps/web`.

| Capability | Primary Model | Fallback Model | Implementation |
| --- | --- | --- | --- |
| Brand Chat, Onboarding, Structured Extraction, Asset Fit Judge & Taste Judge | `gemini-3.8-flash` | `gemini-flash-latest` | [`infra/ai/gemini.ts`](infra/ai/gemini.ts), [`infra/mcp/brandImageTool.ts`](infra/mcp/brandImageTool.ts), [`infra/brands/playground.ts`](infra/brands/playground.ts) |
| Multimodal Logo Verification (header screenshot + thumbnails) | `gemini-3.8-flash` | `gemini-flash-latest` | [`services/extractor/src/logoSelector.ts`](services/extractor/src/logoSelector.ts) |
| Map-Reduce Visual Photo Clustering & Reverse-Engineered Reference Prompts | `gemini-3.8-flash` | `gemini-flash-latest` | [`infra/brands/photoContext.ts`](infra/brands/photoContext.ts) |
| On-Brand Image Generation (Nano Banana) | `gemini-2.5-flash-image` | `gemini-2.0-flash-exp-image-generation` | [`infra/ai/media.ts`](infra/ai/media.ts), [`infra/mcp/mediaTools.ts`](infra/mcp/mediaTools.ts) |
| On-Brand Video Generation (Veo) | `veo-2.0-generate-001` | — | [`infra/ai/media.ts`](infra/ai/media.ts), [`infra/mcp/mediaTools.ts`](infra/mcp/mediaTools.ts) |
| 768-dim Brand RAG Embeddings (Firestore `findNearest` COSINE) | `gemini-embedding-001` | `text-embedding-004` | [`infra/rag/firestore.ts`](infra/rag/firestore.ts) |
| Automated PR Review Maintainer (GitHub Actions) | `gemini-3.8-flash` | `gemini-4-hydrogen` | [`scripts/gemini-pr-maintainer.mjs`](scripts/gemini-pr-maintainer.mjs) |

---

## Monorepo Structure

| Path | Package / Service | Responsibility |
| --- | --- | --- |
| [`apps/web/`](apps/web/) | `@qontext/web` | React 19 + Vite 6 + Tailwind v4 SPA (Onboarding, Brand Home, Asset Library, Setup Instructions, Playground, Analytics, Access & MCP). Served statically by `qontext-core`. |
| [`infra/`](infra/) | `qontext-core` runtime & GCP IaC | Bun HTTP server (`server.core.ts`), Brand Store & deep crawl (`brands/`), Stateless MCP (`mcp/`), Firestore Vector RAG (`rag/`), Vonage 2FA & OAuth 2.1 (`auth/`), ClickHouse telemetry (`telemetry/`, `clickhouse/`), GCS storage (`storage/`), Gemini/Tavily clients (`ai/`), Cloud Build & bootstrap scripts. |
| [`services/extractor/`](services/extractor/) | `@qontext/extractor` | Isolated Cloud Run Playwright + Chromium worker (`dembrandt`, `culori`, `svgo`, `unpdf`, `kiwi-schema`, `fzstd`, icon library detector, Gemini Vision logo selector). |
| [`packages/agent-kit/`](packages/agent-kit/) | Qontext Agent Kit | Zero-dependency Node/Bun CLI with 1:1 Hosted MCP parity + local Chrome rendered verification (`qontext init \| pull \| tokens \| components \| voice \| assets \| photos \| deliverable \| retrieve \| check \| verify \| screenshot \| propose`). |
| [`packages/schema/`](packages/schema/) | `@qontext/schema` | Shared TypeScript contracts across extractor, core API, and web UI. |
| [`demo/`](demo/) | Presentation & A/B Suite | Self-contained HTML demo hub, 8-model & 50-company A/B benchmarks, and Bundesliga / MEILLER brand showcases. |
| [`docs/`](docs/) | Documentation & ADRs | 23 Architecture Decision Records ([`docs/decisions.md`](docs/decisions.md)), meeting notes ([`docs/meetings.md`](docs/meetings.md)), PRDs, and live screenshots. |

---

## Quickstart & Local Setup

### Prerequisites

- **Bun** `>= 1.2` (`curl -fsSL https://bun.sh/install | bash`)
- **Node.js** `>= 18` (optional, for running `packages/agent-kit` in Node-only repos)
- Optional for live external integrations: `GEMINI_API_KEY`, ClickHouse Cloud credentials, Vonage Verify v2 credentials, `TAVILY_API_KEY` (all subsystems degrade cleanly to offline/in-memory fallbacks when unset).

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

# Typecheck, production build & strict Brotli bundle budget check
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

## REST API Reference (Detailed Endpoint Guide)

All endpoints are served from `qontext-core` (`https://qontext-core-333429242603.europe-west3.run.app` or `http://localhost:8080`).

### Health & Agent Kit Distribution

| Method | Path | What It Does |
| --- | --- | --- |
| `GET` | `/api/health` | Returns liveness and readiness status of Firestore, GCS, Gemini, ClickHouse, Vonage Auth, and the `/mcp` endpoint. |
| `GET` | `/api/agent-kit/install.sh` | Serves a self-hosted shell installer (`curl -fsSL .../api/agent-kit/install.sh \| sh`) that installs the zero-dependency `qontext` CLI into any repo. |
| `GET` | `/api/agent-kit/files/:file` | Serves individual `packages/agent-kit` ESM runtime files fetched by the installer. |

### Brands, Assets, Deliverables & Live Playground

| Method | Path | What It Does |
| --- | --- | --- |
| `GET` | `/api/brands` | Lists all persisted brand profiles (hydrating from Firestore on cold start so Cloud Run restarts never lose data). |
| `POST` | `/api/brands/from-extract` | Converts an extraction payload into a persisted `BrandSystemProfile`, immediately returns the saved brand, and asynchronously runs Gemini Vision photo clustering, Tavily voice research, 5-level deep crawl enrichment, and Firestore RAG indexing. |
| `GET` | `/api/brands/:id` | Returns the full canonical `BrandSystemProfile` JSON (master tokens, logos, fonts, icon library, photo clusters, tone of voice, sub-layers). |
| `PUT` | `/api/brands/:id` | Replaces and saves a brand profile, regenerates `DESIGN.md` & `tokens.css`, and re-indexes Firestore Vector RAG. |
| `PATCH` | `/api/brands/:id` & `/api/brands/:id/tone` | Partially updates brand fields or editable Tone of Voice rules (address style, spectrum sliders, channel do/don'ts) without overwriting concurrent background crawl assets. |
| `GET` | `/api/brands/:id/design.md` | Returns the live-generated `DESIGN.md` specification (`@google/design.md` open standard) including downloadable logo URLs and serialized voice axes. |
| `GET` | `/api/brands/:id/tokens.css` | Returns a sanitized drop-in CSS stylesheet (`@import` for allowlisted webfonts, `@font-face` for uploaded company fonts, and `:root` CSS custom properties). |
| `GET` | `/api/brands/:id/deliverables/:channel` | Returns a channel-scoped execution kit across 7 channels (`web`, `email`, `linkedin`, `instagram`, `slides`, `internal-app`, `tv`). Append `?format=md` for agent-ready Markdown. |
| `GET` | `/api/brands/:id/logos/:variant.svg` | Serves canonical sanitized SVG brand logos (`onLight` / `onDark`) directly with SVG content headers. |
| `GET` | `/api/brands/:id/brand-book.html` | Renders a standalone, styled HTML Brand Book preview using the brand's own `tokens.css` and fonts. |
| `POST` / `GET` | `/api/brands/:id/sources` & `/api/brands/:id/media` | Universal Brand Sources Dump: accepts multipart/base64 uploads (`.png`, `.jpg`, `.svg`, `.pdf`, `.fig`, `.pptx`, `.docx`, `.html`, `.css`, `.json`, `.woff2`/`.ttf`/`.otf`, `.zip`) or webpage/Google Drive URLs, deduplicates by SHA-256 into GCS, serves binaries at `/media/:assetId`, and triggers Vision tagging. |
| `POST` | `/api/brands/:id/playground` | Runs a live parallel A/B generation (Baseline LLM vs. Qontext MCP-grounded LLM), executes deterministic compliance checks + auto-fix, and scores both outputs with the Gemini Brand Taste Judge. |
| `GET` / `POST` / `PATCH` | `/api/brands/:id/reviews[/:reviewId]` | Human-in-the-loop review queue: agents propose brand token/rule updates (`POST`) and brand owners approve or reject them (`PATCH`) in the `Changes` view. |

### Extraction, Connectors, Gemini & Brand RAG

| Method | Path | What It Does |
| --- | --- | --- |
| `POST` | `/api/extract` | Proxies a target URL to `qontext-extractor` (Playwright + `dembrandt` + Gemini Vision logo verification + icon library detection + Cloudflare early detection). |
| `POST` | `/api/extract/pdf` | Parses uploaded brandbook PDFs in-process via `unpdf`, extracting HEX/RGB/CMYK palettes, typography families, guidelines, and embedded reference images. |
| `POST` | `/api/extract/tokens` | Parses uploaded CSS stylesheets or W3C DTCG / Tokens Studio JSON files (resolving `{alias.path}` token chains). |
| `POST` | `/api/extract/figma` | Extracts colors, variables, typography, and component sets from a Figma file URL (requires `FIGMA_ACCESS_TOKEN`; offline `.fig` uploads via `/sources` need no token). |
| `POST` | `/api/extract/social` | Pulls visual & caption Tone of Voice signals from public social profiles / Instagram Graph API. |
| `GET` | `/api/connectors/status` | Reports which optional external connectors (Figma, Instagram, Tavily, Extractor) are configured. |
| `GET` / `POST` | `/api/gemini/status`, `/api/gemini/chat`, `/api/gemini/structured` | Server-side Gemini 3.8 Flash proxy for interactive design chat and schema-validated JSON extraction (keeps `GEMINI_API_KEY` off the client). |
| `GET` / `POST` | `/api/rag/status`, `/api/rag/index`, `/api/rag/retrieve` | 4-dimension Brand RAG (`companyId`, `treePath`, `audience`, `channel`) backed by 768-dim Gemini embeddings + Firestore Native Vector Search (`findNearest` COSINE). |

### Authentication (Vonage Verify v2 2FA & OAuth 2.1 for MCP)

| Method | Path | What It Does |
| --- | --- | --- |
| `GET` | `/api/auth/status`, `/api/auth/me` | Returns whether strict 2FA enforcement is enabled, current user identity, display name, and stable personal MCP bearer token. |
| `POST` | `/api/auth/start` | **Vonage Step 1 & 2 (Trigger + Delivery):** Validates phone against team allowlist and dispatches an OTP via Vonage Verify v2 SMS. |
| `POST` | `/api/auth/verify` | **Vonage Step 3 & 4 (Verification + Result):** Verifies the user's OTP against Vonage Verify v2 and issues an HTTP-only signed session cookie + personal MCP token (or returns 401 on invalid code). |
| `POST` / `PATCH` | `/api/auth/logout`, `/api/auth/profile`, `/api/auth/personal-token/rotate` | Clears session cookie, updates user display name, or rotates the personal MCP token. |
| `GET` / `POST` | `/api/auth/team`, `/api/auth/keys` | Manages the team phone allowlist directory and brand-scoped MCP/API keys (`qtx_live_*`). |
| `GET` | `/.well-known/oauth-protected-resource[/mcp*]`, `/.well-known/oauth-authorization-server` | RFC 9728 / OAuth 2.1 discovery metadata for 1-click MCP client login (automatically hidden when `QONTEXT_AUTH_REQUIRED=false`). |
| `GET` / `POST` | `/oauth/register`, `/oauth/authorize`, `/oauth/authorize/start`, `/oauth/authorize/approve`, `/oauth/authorize/approve-session`, `/oauth/token` | Dynamic Client Registration (DCR) + PKCE S256 OAuth 2.1 authorization code flow gated by Vonage Verify v2 2FA (1-click approval if already logged in). |

### Real-Time Telemetry & Analytics (ClickHouse)

| Method | Path | What It Does |
| --- | --- | --- |
| `POST` | `/api/telemetry/events` | Buffers and streams structured `qontext_events` (`hook_classify`, `stop_gate`, `mcp_tool_call`, `drift_detected`, `extract_job`, `web_action`) into ClickHouse Cloud (`JSONEachRow`). |
| `POST` | `/api/telemetry/simulate`, `/api/telemetry/flush` | Generates labeled demo telemetry (`is_simulated=1`, hidden by default in Analytics) or immediately flushes pending event batches to ClickHouse. |
| `GET` | `/api/analytics[/:companyId]` | Executes parameterized real-time aggregations on ClickHouse `qontext_events` (~58 ms live), returning drift violations, top offending hex/font values, extraction errors, p95 latency, and live event streams. |

---

## MCP Server Reference (13 Tools, 5 Prompts, 4 Resources)

Connect any MCP client (Claude Code, Cursor, Codex, Antigravity, Higgsfield) to:
- **Workspace endpoint:** `POST https://qontext-core-333429242603.europe-west3.run.app/mcp` (pass `X-Qontext-Brand: <slug>` or `brandId` argument)
- **Brand-scoped endpoint:** `POST https://qontext-core-333429242603.europe-west3.run.app/mcp/<brandId>`

```bash
# Example: 1-click connect in Claude Code
claude mcp add --transport http qontext-design https://qontext-core-333429242603.europe-west3.run.app/mcp/finn
```

### Tools (13)

| Tool | Purpose |
| --- | --- |
| `get_brand_brief` | Scoped `DESIGN.md` brief (master tokens + sub-layer overrides + component catalog) for a `treePath`. |
| `get_brand_tokens` | Structured color, typography, spacing, radius tokens (`css`, `json`, or W3C `dtcg` format). |
| `get_brand_components` | Scoped UI component specs, button CSS, surface constraints, and detected reusable icon library. |
| `get_brand_voice` | Channel-specific Tone of Voice spectrum, do/don't rules, address style, and vocabulary. |
| `get_brand_assets` | Canonical light/dark SVG logo URLs, favicons, and loadable brand fonts. |
| `get_brand_photos` | Visually clustered Asset Library photography, Golden Reference photos & reverse-engineered prompts. |
| `get_brand_image` | Smart media tool: searches the Asset Library and uses a Gemini fit judge to reuse a matching photo—or generates & stores a new on-brand image via Nano Banana (forbidding on-image text) so future calls reuse it. |
| `generate_brand_image` | Direct on-brand image generation via Gemini Nano Banana (`gemini-2.5-flash-image`) grounded in brand tokens & Golden References. |
| `generate_brand_video` | Start/poll on-brand video generation via Veo (`veo-2.0-generate-001`). |
| `get_brand_deliverable` | Ready-to-execute deliverable kit across 7 channels (`web`, `email`, `linkedin`, `instagram`, `slides`, `internal-app`, `tv`). |
| `retrieve_brand_assets` | Semantic 768-dim Firestore Vector Search across brand assets, tokens, and imagery. |
| `check_brand_compliance` | Deterministic token/color/font/copy compliance check against the active brand system. |
| `propose_brand_update` | Escalate a proposed token/rule change into the Brand Home human review queue. |

### Prompts (5) & Resources (4)

- **Prompts:** `landing-page`, `pitch-deck`, `social-post`, `email-campaign`, `brand-copy`
- **Resources:** `Brand DESIGN.md`, `Brand tokens.css`, `Brand W3C DTCG Tokens`, `Channel Deliverable`

---

## Agent Kit CLI — 1:1 MCP Parity (`packages/agent-kit`)

For terminal agents, scripts, or environments without native MCP support, `packages/agent-kit` ships a **zero-dependency Node/Bun CLI** with **1:1 payload parity** against the Hosted MCP server—plus local headless Chrome verification:

```bash
# Install via self-hosted one-liner
curl -fsSL https://qontext-core-333429242603.europe-west3.run.app/api/agent-kit/install.sh | sh

# Or run directly from this repo
node packages/agent-kit/src/cli.mjs init \
  --source https://qontext-core-333429242603.europe-west3.run.app/api/brands/finn \
  --path /internal-tooling
```

| CLI Command | Hosted MCP Equivalent | Purpose |
| --- | --- | --- |
| `qontext init --source <url\|file> [--path /branch]` | — | Writes `.qontext/config.json` and `AGENTS.md` instructions. |
| `qontext pull [--intent "..."] [--path /branch]` | `get_brand_brief` | Prints the scoped `DESIGN.md` brief for the target branch. |
| `qontext tokens [--format css\|json\|dtcg]` | `get_brand_tokens` | Outputs brand colors, typography, spacing, and `tokens.css`. |
| `qontext components [--kind all\|button\|icon\|pattern]` | `get_brand_components` | Returns button CSS, component patterns, constraints & icons. |
| `qontext voice [--channel web\|linkedin\|...]` | `get_brand_voice` | Returns Tone of Voice rules and channel wording. |
| `qontext assets` | `get_brand_assets` | Lists canonical logos, favicons, and font stylesheets. |
| `qontext photos [--tag Hero] [--subject "..."]` | `get_brand_photos` | Queries categorized Asset Library photos & reference prompts. |
| `qontext deliverable <channel> [--format markdown\|json]` | `get_brand_deliverable` | Outputs a ready-to-use 7-channel deliverable kit. |
| `qontext retrieve "<query>" [--channel all]` | `retrieve_brand_assets` | Runs semantic Brand RAG search. |
| `qontext check <file...>` | `check_brand_compliance` | Deterministic source check for off-palette colors & foreign fonts. |
| `qontext verify <file...>` | — | Source check + local headless Chrome rendered color/font/radius measurement. |
| `qontext screenshot <file> [--out shot.png]` | — | Renders a PNG screenshot for visual inspection. |
| `qontext propose --title "..." --summary "..."` | `propose_brand_update` | Submits a brand update proposal to the human review queue. |

---

## Frameworks, Open-Source Libraries & Standards

Every adopted library uses a permissive license (`MIT`, `Apache-2.0`, or `ISC`)—see [`AGENTS.md`](AGENTS.md) and [`docs/decisions.md`](docs/decisions.md):

- **Runtime & Frontend:** Bun, TypeScript 5.8, React 19, Vite 6, Tailwind CSS 4, `lucide-react` (ISC), `dompurify` (Apache-2.0), `react-colorful` (MIT).
- **Extraction & Asset Processing:** `playwright-core` (Apache-2.0), `dembrandt` (MIT), `culori` (MIT), `svgo` (MIT), `unpdf` (MIT), `kiwi-schema` (MIT, offline `.fig` decoding), `fzstd` (MIT).
- **Open Standards:** `@google/design.md` (`DESIGN.md` format), W3C Design Tokens Community Group (`DTCG 2025.10`), Model Context Protocol (MCP Streamable HTTP JSON-RPC 2.0), OAuth 2.1 + PKCE + RFC 9728.
- **Security & DevOps:** Aikido GitHub App + Aikido Safe Chain + `@aikidosec/mcp` + `aikidosecurity/local-scanner`, Gitleaks, `shellcheck`, GitHub Actions, Google Cloud Build.

---

## Testing, CI & Performance Budgets

CI (`.github/workflows/ci.yml`) runs in **under 1 minute** on every PR and push to `main`:

1. **Secret Scan (Gitleaks):** Blocks any accidentally committed API key or credential.
2. **Infra & Workflow Check:** Runs `shellcheck -S warning infra/*.sh scripts/*.sh`.
3. **Sub-1-Min Bun Gate (wrapped in Aikido Safe Chain):** Runs `bun run test`, `bun run typecheck`, `bun run build`, and enforces strict **Brotli frontend bundle budgets** (`scripts/check-bundle-budget.mjs`):
   - Entry JS: `≤ 150 KiB`
   - Lazy route JS: `≤ 50 KiB`
   - Total CSS: `≤ 20 KiB`
4. **Aikido Security Advisor:** Runs via the Aikido GitHub App (`check code` + `Deep Review`) and `.github/workflows/aikido.yml`.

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
- **8-Model A/B Benchmark** (`demo/ab-testing/meiller-8-models/report.html`): 8 frontier models × 3 conditions (24 rendered pages) proving brand-compliance uplift (`35% → 100%` color compliance).
- **50-Company Extraction Audit** (`demo/ab-testing/sweep-50/neon-verified-50.json`): Live extraction quality across 50 real-world company sites.
- **Multi-Format & Bundesliga Showcases** (`demo/football/index.html`, `demo/ab-testing/social-ads/report.html`): Landing pages, 600px HTML newsletters, and social ad formats.

---

## Further Documentation

- [`docs/decisions.md`](docs/decisions.md) — 23 Architecture Decision Records (ADRs) documenting every technical choice.
- [`infra/README.md`](infra/README.md) — GCP bootstrap, Cloud Run deploys, Secret Manager, and handover export.
- [`packages/agent-kit/README.md`](packages/agent-kit/README.md) — Agent Kit CLI reference.
- [`demo/README.md`](demo/README.md) — Presentation hub and reproducible A/B testing benchmarks.
- [`AGENTS.md`](AGENTS.md) — Repository engineering contract and Open-Source-First policy.
