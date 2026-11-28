---
doc_type: meetings
code_paths:
  - README.md
  - infra/
  - apps/web/
update_rule: Append new meeting notes, shared links, and track ownership updates here as the team aligns.
---

# Meetings, Primary Sources & Team Context

Central index of meeting notes, design/engineering references, live environments, and team tracks for `frickadelle/qontext-design`.

## Environments & Live Links

| Resource | Value / URL | Notes |
| --- | --- | --- |
| Live App (`qontext-core`) | https://qontext-core-333429242603.europe-west3.run.app | Auto-deployed on merge to `main` via Cloud Build |
| GitHub Repository | https://github.com/frickadelle/qontext-design | Squash-only auto-merge, 0 approvals + CI gate on `main` |
| Hackathon GCP Project | `berlinhack26ber-4372` (`europe-west3` + `global` AI) | Ephemeral account — export before teardown! |
| Cloud Build Trigger | `deploy-qontext-main` (`infra/cloudbuild.yaml`) | Watches `^main$` in `europe-west3` |
| GCS Assets Bucket | `gs://berlinhack26ber-4372-design-assets` | Extracted SVG logos, screenshots, export bundles |

## Collaborators & Parallel Tracks

| Track | Path | Target | Collaborators |
| --- | --- | --- | --- |
| A · Web UI & Design Canvas | `apps/web/` | Static bundle in `qontext-core` | `heiselbenz` (Jan), `frickadelle` (Julius), `bussIightyear` |
| B · URL Extractor Worker | `services/extractor/` | Cloud Run `qontext-extractor` | Open / assign per PR |
| C · Core API, MCP & Hook | `services/api/` + `packages/schema/` | Cloud Run `qontext-core` | Open / assign per PR |
| D · Infra, CI & Repo Hygiene | `infra/` + `.github/` + `scripts/` | GCP + GitHub | `frickadelle` (Julius) |

## Meeting Notes & Primary Sources

| Date | Topic | Source / Link | Key Takeaways |
| --- | --- | --- | --- |
| 2026-11-28 | Kickoff: Company Design Context Platform | [Wispr Flow Shared Note](https://notes.wisprflow.ai/shared/xl-SCpBwZrBe9IV-IDDX4I_xBy_726A2PhaIQgKtHs8) | Product vision: extract company design context from URLs (colors, typography, light/dark SVG logos, templates), edit in Qontext Design tab, enforce in coding agents via `< 200ms` prompt hook + MCP. Goal: live at Qontext on Monday. |
| 2026-11-27 | Sub-1-Min CI & Frontend Speed Budgets | [`@pontusab` Sub-1-Min CI](https://x.com/pontusab/status/2123750671795261748) · [`@pontusab` Fastest Web App](https://x.com/pontusab/status/2125238513478296021/photo/1) | Consolidate tooling on Bun, run lint/typecheck/tests in parallel, enforce Brotli budgets (`150 KiB` entry JS / `50 KiB` route JS / `20 KiB` CSS), serve immutable static assets. |
| 2026-11-28 | Big Berlin Hack GCP Guardrails | [goo.gle/hackathon-account](https://goo.gle/hackathon-account) | Ephemeral account deleted next day; leaked API key in GitHub disables all project keys; use `global` endpoint for Tier 3 Gemini preview models; cap crawlers/loops to avoid 429s. |
| 2026-11-28 | Infra, Sandbox & First Live Deploy | [PR #1](https://github.com/frickadelle/qontext-design/pull/1) · [PR #2](https://github.com/frickadelle/qontext-design/pull/2) · [PR #3](https://github.com/frickadelle/qontext-design/pull/3) | GCP bootstrap (`berlinhack26ber-4372`), keyless Cloud Build trigger `deploy-qontext-main`, first live `apps/web` deploy on Cloud Run. |
| 2026-11-28 | Qontext feedback + team discussion on enforcement & brand layers | [`docs/notes/`](notes/README.md) (structured notes + raw transcripts) | USP vs. per-repo Markdown is the key open question; capture design intent → master layer → sub layers per context (internal / customer-facing / media); MCP gives access but only hooks / review bot / CI can enforce; next step: MVP walkthrough with FINN URLs + assets via Gemini API. |

## Pre-Teardown & Monday Handover Checklist

1. Before finishing the hackathon, export all Firestore documents and GCS assets locally:
   ```bash
   ./infra/export-state.sh
   ```
2. On Monday, provision Qontext's permanent GCP project in one command:
   ```bash
   GCP_PROJECT_ID=<prod-project> GITHUB_REPO=<org/repo> ./infra/bootstrap.sh
   ```
3. Run the restore commands printed by `export-state.sh` to import all design contexts and SVG assets.
