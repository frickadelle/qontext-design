<div align="center">

# Qontext Design

### Brand as Software — The living design system your AI agents actually follow.

Turn any company website, PDF brandbook, Figma file, or asset dump into a living Brand Home, a hosted MCP server, and a zero-dependency CLI — so Claude Code, Cursor, Codex, and creative agents ship on-brand UIs, launch emails, decks, and social posts out of the box.

[![Live App](https://img.shields.io/badge/Live_App-Try_Now-3B44F6?style=for-the-badge)](https://qontext-core-333429242603.europe-west3.run.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-111827?style=for-the-badge)](LICENSE)
[![MCP v2](https://img.shields.io/badge/MCP-Streamable_HTTP_v2-0F766E?style=for-the-badge)](#what-your-agents-get-mcp--cli)
[![Built with Bun](https://img.shields.io/badge/Runtime-Bun_%2B_React_19-111827?style=for-the-badge)](#run-locally)

[**Try the Live App**](https://qontext-core-333429242603.europe-west3.run.app) · [**Connect in 60 Seconds**](#try-it-in-60-seconds) · [**Product Tour**](#product-tour) · [**MCP & CLI**](#what-your-agents-get-mcp--cli) · [**Built With**](#built-with--hackathon-partners) · [**Meet the Team**](#about-us--team-ki-buben)

</div>

<br />

![Qontext Design — Brand Home with living tokens, logos, typography, and tone of voice](docs/screenshots/brand-home.png)

---

## Why Qontext Design?

AI coding and creative agents can ship a landing page, newsletter, or pitch deck in seconds — and still miss your brand completely. Colors drift into generic Tailwind blues, fonts fall back to system sans, logos get recreated as broken SVGs, and emails read like walls of hype copy.

**Qontext Design turns your brand into executable software:**

1. **Zero-Friction Onboarding** — Drop in a URL, a PDF brandbook, an offline `.fig` file, slide decks, CSS/DTCG tokens, or an image folder (or start from scratch with a guided interview). Qontext extracts your palette, typography, light/dark logos, icon library, tagged photography, and channel tone of voice automatically.
2. **One Living Brand Home** — Edit colors, fonts, corner radii, canonical photo tags (`Hero`, `Product`, `Editorial`, `Social`, `Off-brand`), Tone of Voice sliders, and channel rules in one clean workspace. Every change updates `DESIGN.md`, W3C DTCG tokens, `tokens.css`, and vector search immediately.
3. **Instant Enforcement Across Every Agent** — Connect **Claude Code, Cursor, Codex, Antigravity, or Higgsfield** in one click via our stateless Hosted MCP server or the 1:1 parity `qontext` CLI. In our [8-model A/B benchmark](demo/README.md), Qontext lifted brand color compliance from **35% → 100%**.

---

## Try It in 60 Seconds

Qontext Design is open and live — anyone can explore existing brands or import their own with zero setup.

### 1. Open the Public Web App

Visit **[qontext-core-333429242603.europe-west3.run.app](https://qontext-core-333429242603.europe-west3.run.app)** to:
- Browse live brand systems (e.g. **FINN**, **KILN & NORD**) with their Brandbook, tagged Asset Library, and 1-click Setup Instructions.
- Click **+ Import brand** to extract a full brand system from any public website URL, PDF brandbook, `.fig` export, or brand dump.
- Test baseline vs. Qontext-grounded generation live in the **Brand Playground** or inspect real-time drift in **Analytics**.

### 2. Connect Your AI Agent (Hosted MCP — Zero Install)

Every brand gets its own stateless Streamable HTTP MCP endpoint at `/mcp/<brandId>` (no local server required):

```bash
# Claude Code (1-click connect)
claude mcp add --transport http qontext-design https://qontext-core-333429242603.europe-west3.run.app/mcp/finn
```

Or drop this into **Cursor**, **Windsurf**, **Codex**, or **Antigravity** (`mcp.json`):

```json
{
  "mcpServers": {
    "qontext-design": {
      "url": "https://qontext-core-333429242603.europe-west3.run.app/mcp/finn"
    }
  }
}
```

> Replace `finn` with your own brand slug after importing your company in the web app (or point to `/mcp` and pass `brandId` per tool call).

### 3. Or Use the Zero-Dependency CLI (`qontext`)

Prefer a terminal workflow, CI script, or an agent without native MCP? Install our zero-dependency Node/Bun CLI with **1:1 MCP payload parity** plus headless Chrome visual verification:

```bash
curl -fsSL https://qontext-core-333429242603.europe-west3.run.app/api/agent-kit/install.sh | sh

# Connect a project to your brand and pull a scoped brief
qontext init --source https://qontext-core-333429242603.europe-west3.run.app/api/brands/finn --path /web
qontext pull
qontext deliverable email
qontext verify dist/index.html
```

---

## Product Tour

| **Universal Brand Onboarding** — Import from any URL (fast 2-level scrape + async 5-level deep crawl), `.pdf`, offline `.fig`, `.pptx`/`.docx`, CSS/DTCG tokens, or drag-and-drop asset folders. | **1-Click Agent Setup** — Copy-paste Hosted MCP configs for Cursor, Claude Code, Codex, Antigravity, and Higgsfield — or switch to the 1:1 parity CLI tab. |
| --- | --- |
| ![Universal Brand Onboarding](docs/screenshots/onboarding-import.png) | ![1-Click Hosted MCP & CLI Setup](docs/screenshots/setup-mcp.png) |

| **Real-Time Agent Analytics** — Track every agent tool call, off-brand hex/font drift violation, and extraction job live (~58 ms queries via ClickHouse Cloud). | **Workspace Access & 2FA Security** — Scoped MCP keys (`qtx_live_*`), team directory, and OAuth 2.1 consent protected by Vonage Verify v2 SMS 2FA. |
| --- | --- |
| ![Real-Time ClickHouse Analytics](docs/screenshots/analytics-clickhouse.png) | ![Workspace Access & Vonage 2FA](docs/screenshots/access-vonage-2fa.png) |

---

## What Your Agents Get (MCP & CLI)

Every tool exposed by the Hosted MCP server (`/mcp/:brandId`) is mirrored 1:1 in the `qontext` CLI (`packages/agent-kit`), so coding and creative agents receive the exact same brand truth regardless of how they connect.

| MCP Tool (13) | CLI Command | What It Delivers |
| --- | --- | --- |
| `get_brand_brief` | `qontext pull` | Scoped `DESIGN.md` brief (master tokens + sub-layer overrides + component rules). |
| `get_brand_tokens` | `qontext tokens` | Color, typography, spacing, and radius tokens in `css`, `json`, or W3C `dtcg` format. |
| `get_brand_components` | `qontext components` | Button CSS, surface constraints, component patterns, and detected reusable icon library. |
| `get_brand_voice` | `qontext voice` | Editable Tone of Voice spectrum, address style, vocabulary, and channel do/don'ts. |
| `get_brand_assets` | `qontext assets` | Canonical light/dark SVG logos, favicons, and loadable font stylesheets/binaries. |
| `get_brand_photos` | `qontext photos` | Curated, tag-filtered Asset Library photography (`Hero`, `Product`, `Editorial`, `Social`) & reference prompts — with favicons/UI buttons excluded by default. |
| `get_brand_image` | — | Smart media tool: searches your Asset Library via a Gemini fit judge to reuse an existing photo, or generates and saves a new on-brand image via Nano Banana so future calls reuse it. |
| `generate_brand_image` | — | Direct on-brand image generation (`gemini-2.5-flash-image`) grounded in brand tokens and Golden References. |
| `generate_brand_video` | — | Start/poll on-brand video generation via Veo (`veo-2.0-generate-001`). |
| `get_brand_deliverable` | `qontext deliverable <channel>` | Channel-ready execution kits across 7 channels (`web`, `email`, `linkedin`, `instagram`, `slides`, `internal-app`, `tv`), including strict craft rules (e.g., 1-1-1 product-launch emails ≤ 55 words, standalone 4:5 Instagram posts without pitch-deck wrappers). |
| `retrieve_brand_assets` | `qontext retrieve "<query>"` | Semantic 768-dim vector search across brand tokens, guidelines, and assets. |
| `check_brand_compliance` | `qontext check <files>` | Deterministic palette, font, and copy check catching off-brand hexes, foreign fonts, and AI-slop hype words. |
| `propose_brand_update` | `qontext propose` | Escalates a proposed token or rule change into the Brand Home human review queue. |
| — | `qontext verify` / `screenshot` | Local headless Chrome verification of rendered colors, fonts, and corner radii + PNG capture. |

- **5 Built-In MCP Prompts:** `landing-page`, `pitch-deck`, `social-post`, `email-campaign`, `brand-copy`
- **4 MCP Resources:** `Brand DESIGN.md`, `Brand tokens.css`, `Brand W3C DTCG Tokens`, `Channel Deliverable`

---

## Built With & Hackathon Partners

Qontext Design is built on open standards (`DESIGN.md`, W3C DTCG `2025.10`, MCP Streamable HTTP v2, OAuth 2.1 + PKCE) and permissive open-source libraries (`MIT`, `Apache-2.0`, `ISC` — `dembrandt`, `playwright-core`, `culori`, `svgo`, `unpdf`, `kiwi-schema`, `dompurify`).

| Partner | Track / Role | How We Use It |
| --- | --- | --- |
| **Google DeepMind (Gemini)** | *Best use of Gemini* | Powers our full live AI pipeline server-side: `gemini-3.8-flash` (onboarding, Vision logo verification, asset tagging & fit judge, Tone of Voice, Brand Assistant chat, Playground Taste Judge), `gemini-2.5-flash-image` (Nano Banana media), `veo-2.0-generate-001` (video), and `gemini-embedding-001` (768-dim Firestore Vector Search). |
| **ClickHouse** | *Best Build on ClickHouse* | Real-time agent telemetry & drift root-cause analytics (`qontext_events` MergeTree table) powering ~58 ms live dashboards in [AnalyticsView.tsx](apps/web/src/components/AnalyticsView.tsx). |
| **Vonage** | *Lock It Down with 2FA* | Complete 4-step **Vonage Verify v2** SMS OTP flow securing workspace login, personal MCP keys, and OAuth 2.1 consent (`QONTEXT_AUTH_REQUIRED=false` on the open public preview; flip to `true` to enforce globally). |
| **Aikido Security** | *Most Secure Build* | Three-layer security posture: Aikido GitHub App (`check code` + `Deep Review` on every PR), SHA-256-pinned **Aikido Safe Chain** wrapping `bun install` in CI, and `@aikidosec/mcp` + Gitleaks secret scanning. |
| **Tavily** | *Best use of Tavily* | Asynchronous web & social-channel research discovering authentic public brand copy across LinkedIn, Instagram, and web pages to ground editable channel Tone of Voice guidelines. |

---

## Benchmarks & Demo Hub

Want to see the before/after impact? Open the self-contained benchmark & showcase hub locally (no server needed):

```bash
open demo/index.html
```

- **8-Model A/B Benchmark** ([`demo/ab-testing/meiller-8-models/report.html`](demo/ab-testing/meiller-8-models/report.html)): 8 frontier models × 3 conditions showing `35% → 100%` color compliance uplift.
- **50-Company Extraction Audit** ([`demo/ab-testing/sweep-50/neon-verified-50.json`](demo/ab-testing/sweep-50/neon-verified-50.json)): Live extraction verification across 50 real websites.
- **Multi-Format Showcases** ([`demo/README.md`](demo/README.md)): Landing pages, 600px HTML newsletters, slides, and social campaigns.

---

## Run Locally

Everything runs locally with **zero external API keys required** (Firestore, GCS, Gemini, ClickHouse, and Vonage degrade cleanly to offline/in-memory fallbacks for local development and tests).

```bash
git clone https://github.com/frickadelle/qontext-design.git
cd qontext-design
bun install
cp .env.example .env

# Build the React SPA and start Qontext (Web UI + API + Hosted MCP on http://localhost:8080)
bun run build
bun run infra/server.core.ts
```

Optional commands for active development & verification:

```bash
bun run dev                                          # Hot-reload frontend on http://localhost:5173
PORT=8081 bun run --cwd services/extractor start     # Local Playwright + dembrandt extractor worker
bun run test && bun run typecheck                    # Full offline test suite & TypeScript check
```

---

## Technical Reference (Optional Deep Dive)

We keep the main README focused on the product — expand any section below for architecture diagrams, API endpoints, environment variables, or deployment details.

<details>
<summary><strong>Architecture Overview & Monorepo Structure</strong></summary>

```mermaid
flowchart LR
  User["Browser / Brand Team"] --> Core["qontext-core<br/>(Bun HTTP + React SPA + REST + MCP + OAuth 2.1)"]
  Agent["AI Agents<br/>(Claude Code, Cursor, Codex, Antigravity)"] -->|POST /mcp/:brandId| Core
  Agent -->|1:1 Parity CLI| Kit["packages/agent-kit<br/>(qontext CLI + Chrome Verify)"]
  Kit -->|MCP / REST + Telemetry| Core

  Core -->|2-Level Scrape + Async 5-Level Deep Crawl| Extractor["qontext-extractor<br/>(Playwright + dembrandt + Gemini Vision)"]
  Core -->|Brand Profiles & 768-dim Vector RAG| Firestore["Firestore Native"]
  Core -->|Logos, Fonts, Photos, PDFs| GCS["Cloud Storage"]
  Core -->|LLM, Vision, Image, Video, Embeddings| Gemini["Google Gemini API"]
  Core -->|SMS / OTP 2FA| Vonage["Vonage Verify v2"]
  Core -->|Async Channel Voice Research| Tavily["Tavily Search API"]
  Core -->|Real-time Agent Telemetry| CH["ClickHouse Cloud"]
```

| Path | Package / Service | Responsibility |
| --- | --- | --- |
| [`apps/web/`](apps/web/) | `@qontext/web` | React 19 + Vite 6 + Tailwind v4 SPA (Onboarding, Brand Home, Asset Library, Setup Instructions, Playground, Analytics, Access & MCP). |
| [`infra/`](infra/) | `qontext-core` | Bun HTTP server (`server.core.ts`), Brand Store & deep crawl (`brands/`), Stateless MCP (`mcp/`), Firestore Vector RAG (`rag/`), Vonage 2FA & OAuth 2.1 (`auth/`), ClickHouse telemetry (`telemetry/`), GCS (`storage/`), and Gemini/Tavily clients (`ai/`). |
| [`services/extractor/`](services/extractor/) | `@qontext/extractor` | Isolated Playwright + Chromium worker (`dembrandt`, `culori`, `svgo`, `unpdf`, `kiwi-schema`, `fzstd`, icon library detector, Gemini Vision logo selector). |
| [`packages/agent-kit/`](packages/agent-kit/) | Qontext Agent Kit | Zero-dependency Node/Bun CLI with 1:1 Hosted MCP parity + local Chrome rendered verification. |
| [`packages/schema/`](packages/schema/) | `@qontext/schema` | Shared TypeScript contracts across extractor, core API, and web UI. |
| [`demo/`](demo/) | Demo & Benchmarks | Self-contained presentation hub, 8-model & 50-company A/B benchmarks, and format showcases. |
| [`docs/`](docs/) | Documentation | Architecture Decision Records ([`docs/decisions.md`](docs/decisions.md)), meeting notes, and live screenshots. |

</details>

<details>
<summary><strong>Gemini Models & AI Pipeline</strong></summary>

All Gemini API calls execute server-side with `GEMINI_API_KEY` stored in Secret Manager — zero API keys are committed to Git or bundled into `apps/web`.

| Capability | Primary Model | Fallback Model | Implementation |
| --- | --- | --- | --- |
| Brand Chat, Onboarding, Structured Extraction, Asset Fit Judge & Taste Judge | `gemini-3.8-flash` | `gemini-flash-latest` | [`infra/ai/gemini.ts`](infra/ai/gemini.ts), [`infra/mcp/brandImageTool.ts`](infra/mcp/brandImageTool.ts), [`infra/brands/playground.ts`](infra/brands/playground.ts) |
| Multimodal Logo Verification (header screenshot + thumbnails) | `gemini-3.8-flash` | `gemini-flash-latest` | [`services/extractor/src/logoSelector.ts`](services/extractor/src/logoSelector.ts) |
| Map-Reduce Visual Photo Tagging & Reference Prompts | `gemini-3.8-flash` | `gemini-flash-latest` | [`infra/brands/photoContext.ts`](infra/brands/photoContext.ts) |
| On-Brand Image Generation (Nano Banana) | `gemini-2.5-flash-image` | `gemini-2.0-flash-exp-image-generation` | [`infra/ai/media.ts`](infra/ai/media.ts), [`infra/mcp/mediaTools.ts`](infra/mcp/mediaTools.ts) |
| On-Brand Video Generation (Veo) | `veo-2.0-generate-001` | — | [`infra/ai/media.ts`](infra/ai/media.ts), [`infra/mcp/mediaTools.ts`](infra/mcp/mediaTools.ts) |
| 768-dim Brand RAG Embeddings (Firestore `findNearest` COSINE) | `gemini-embedding-001` | `text-embedding-004` | [`infra/rag/firestore.ts`](infra/rag/firestore.ts) |
| Automated PR Review Maintainer | `gemini-3.8-flash` | `gemini-4-hydrogen` | [`scripts/gemini-pr-maintainer.mjs`](scripts/gemini-pr-maintainer.mjs) |

</details>

<details>
<summary><strong>REST API Reference</strong></summary>

All endpoints are served from `qontext-core` (`https://qontext-core-333429242603.europe-west3.run.app` or `http://localhost:8080`).

#### Brands, Assets, Deliverables & Playground

| Method | Path | What It Does |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness and readiness status of Firestore, GCS, Gemini, ClickHouse, Vonage Auth, and `/mcp`. |
| `GET` | `/api/agent-kit/install.sh` | Self-hosted shell installer for the zero-dependency `qontext` CLI. |
| `GET` | `/api/brands` | Lists all persisted brand profiles. |
| `POST` | `/api/brands/from-extract` | Saves an extracted `BrandSystemProfile` and asynchronously triggers Vision photo tagging, Tavily voice research, 5-level deep crawl enrichment, and RAG indexing. |
| `GET` / `PUT` / `PATCH` | `/api/brands/:id` | Read, replace, or partially update brand tokens, assets, and editable Tone of Voice rules. |
| `GET` | `/api/brands/:id/design.md` | Live-generated `DESIGN.md` specification (`@google/design.md` open standard). |
| `GET` | `/api/brands/:id/tokens.css` | Sanitized drop-in CSS stylesheet (`@import` / `@font-face` + `:root` custom properties). |
| `GET` | `/api/brands/:id/deliverables/:channel` | Channel execution kit (`web`, `email`, `linkedin`, `instagram`, `slides`, `internal-app`, `tv`). Append `?format=md` for Markdown. |
| `GET` | `/api/brands/:id/logos/:variant.svg` | Canonical sanitized SVG brand logos (`onLight` / `onDark`). |
| `GET` | `/api/brands/:id/brand-book.html` | Standalone HTML Brand Book preview styled with the brand's own tokens. |
| `POST` / `GET` | `/api/brands/:id/sources` & `/api/brands/:id/media` | Universal Brand Sources Dump (images, SVG, PDF, `.fig`, `.pptx`, `.docx`, CSS/JSON, fonts, ZIP, URLs) with SHA-256 deduplication and Vision tagging. |
| `POST` | `/api/brands/:id/playground` | Parallel A/B generation (Baseline LLM vs. Qontext MCP) with compliance check, auto-fix, and Gemini Taste Judge. |
| `GET` / `POST` / `PATCH` | `/api/brands/:id/reviews[/:reviewId]` | Human-in-the-loop review queue for agent-proposed brand updates. |

#### Extraction, Connectors, Gemini, RAG, Auth & Telemetry

| Method | Path | What It Does |
| --- | --- | --- |
| `POST` | `/api/extract` | Live URL extraction via `qontext-extractor` (Playwright + `dembrandt` + Gemini Vision logo verification + icon library detection). |
| `POST` | `/api/extract/pdf` · `/tokens` · `/figma` · `/social` | Direct ingestion for brandbook PDFs, CSS/DTCG token files, Figma URLs, and social profiles. |
| `GET` / `POST` | `/api/gemini/status`, `/chat`, `/structured` | Server-side Gemini proxy for Brand Assistant chat and schema-validated JSON extraction. |
| `GET` / `POST` | `/api/rag/status`, `/index`, `/retrieve` | 4-dimension Brand RAG (`companyId`, `treePath`, `audience`, `channel`) via Firestore Vector Search. |
| `GET` / `POST` | `/api/auth/status`, `/me`, `/start`, `/verify`, `/logout`, `/team`, `/keys` | Vonage Verify v2 2FA login, team directory, and brand-scoped MCP keys (`qtx_live_*`). |
| `GET` / `POST` | `/.well-known/oauth-*`, `/oauth/register`, `/authorize*`, `/token` | RFC 9728 / OAuth 2.1 + PKCE + Dynamic Client Registration for 1-click MCP client auth. |
| `POST` / `GET` | `/api/telemetry/events`, `/api/analytics[/:companyId]` | Streams `qontext_events` into ClickHouse Cloud and serves parameterized live drift analytics. |

</details>

<details>
<summary><strong>Environment Variables, CI Budgets & Self-Hosting / Cloud Deployment</strong></summary>

Copy [`.env.example`](.env.example) to `.env` for local configuration (never commit `.env` or real keys):

| Variable | Required? | Purpose |
| --- | --- | --- |
| `PORT` | No (`8080`) | HTTP listen port |
| `EXTRACTOR_URL` | Optional | URL of `qontext-extractor` worker (e.g. `http://localhost:8081`) |
| `GEMINI_API_KEY` | For live AI | Google Gemini API key (server-side only) |
| `GCP_PROJECT_ID` / `GCS_ASSETS_BUCKET` | For GCP | Enables Firestore Native & GCS persistence (in-memory fallback offline) |
| `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `CLICKHOUSE_DATABASE` | For analytics | ClickHouse Cloud credentials for `qontext_events` |
| `VONAGE_API_KEY`, `VONAGE_API_SECRET`, `VONAGE_VERIFY_BRAND` | For 2FA | Vonage Verify v2 SMS/OTP authentication |
| `QONTEXT_AUTH_SECRET`, `QONTEXT_ALLOWED_PHONES`, `QONTEXT_AUTH_REQUIRED` | For 2FA | Session signing secret, phone allowlist, and enforcement toggle |
| `TAVILY_API_KEY` | Optional | Async multi-channel Tone of Voice web/social research |
| `FIGMA_ACCESS_TOKEN` / `INSTAGRAM_ACCESS_TOKEN` | Optional | Live Figma REST & Instagram Graph connectors (`.fig` uploads work offline without a token) |

**CI & Performance Budgets:** Every PR runs Gitleaks, `shellcheck`, Aikido Safe Chain + Aikido GitHub App, unit tests, typecheck, and strict Brotli frontend bundle budgets (`≤ 150 KiB` entry JS, `≤ 50 KiB` lazy route JS, `≤ 20 KiB` total CSS) in under 1 minute.

**Cloud Deployment:** Merges to `main` auto-deploy to Google Cloud Run (`qontext-core` + `qontext-extractor`) via `infra/cloudbuild.yaml`. See [`infra/README.md`](infra/README.md) for bootstrap, Secret Manager, and state export scripts.

</details>

---

## About Us — Team KI Buben

Qontext Design was built in 48 hours at **Big Berlin Hack 2026 (`{Tech: Europe}`)** on the **Qontext — *Brand as Software*** track. We wanted to solve a problem we kept hitting ourselves: coding and creative agents are fast enough to build almost anything, yet keeping every landing page, email, slide deck, and campaign faithfully on-brand still took constant manual babysitting.

| Builder | GitHub | Focus |
| --- | --- | --- |
| **Julius Frick** | [@frickadelle](https://github.com/frickadelle) | Product Vision, Brand Home UI, Onboarding & Cloud Deployment |
| **Jan Heiselbetz** | [@heiselbenz](https://github.com/heiselbenz) | Core Platform, Hosted MCP Server, Vonage 2FA & ClickHouse Analytics |
| **Luca Buss** | [@bussIightyear](https://github.com/bussIightyear) | Extraction Pipeline, Asset Intelligence, CLI Parity & Agent Channel Craft |

### Further Reading

- [`docs/decisions.md`](docs/decisions.md) — Architecture Decision Records (ADRs)
- [`packages/agent-kit/README.md`](packages/agent-kit/README.md) — Agent Kit CLI reference
- [`demo/README.md`](demo/README.md) — Presentation hub & reproducible A/B benchmarks
- [`infra/README.md`](infra/README.md) — Self-hosting & GCP bootstrap scripts
- [`AGENTS.md`](AGENTS.md) — Engineering contract & Open-Source-First policy

---

## Contributing & License

Issues, feedback, and pull requests are welcome — feel free to open an issue or fork the repository and submit a PR.

Released under the **[MIT License](LICENSE)** — free to use, adapt, and build on.
