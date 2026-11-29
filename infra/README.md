# Qontext Design — Google Cloud Infrastructure

All runtime, storage, AI, and delivery components run on Google Cloud Platform (`europe-west3` Frankfurt + `global` Gemini/Vertex AI). Every script is parameterized by `GCP_PROJECT_ID` so the hackathon environment (`berlinhack26ber-4372`) can be re-created on Qontext's production GCP project in a single command.

## Architecture Overview

| Service | Resource | Scaling / Region | Role |
| --- | --- | --- | --- |
| Cloud Run | `qontext-core` | `min=1`, `max=10`, 2 GiB, `europe-west3` | Static Vite UI + REST API (`/api/brands/*`, `/tokens.css`, `/sources`, `/media`) + MCP HTTP + Brand RAG |
| Cloud Run | `qontext-extractor` | `min=0`, `max=4`, 2 GiB, `europe-west3`, IAM-only | Isolated Playwright + Dembrandt URL crawler & token/SVG/font extractor |
| Cloud Tasks *(unused)* | `extract-jobs` | Provisioned, not wired in runtime | Reserved for future async crawl queueing; current extractions run synchronously via `/api/extract` |
| Firestore Native | `(default)` | `eur3` | `brands`, `brand_sources`, `brand_reviews`, and `brand_assets` (768-dim Cosine Vector RAG index) |
| Cloud Storage | `${GCP_PROJECT_ID}-design-assets` | `europe-west3`, uniform access | Uploaded raw images, fonts (`.woff2`/`.ttf`), PDFs, SVGs, and ZIP sources (zero base64 bloat in Firestore) |
| Vertex AI / Gemini | Tier 3 models | `global` | Flash-Lite (hook classifier), Gemini 3.1 Pro (extraction & redesigns) |
| Secret Manager | `gemini-api-key`, `clickhouse-*` | automatic | Optional AI Studio key & ClickHouse telemetry credentials |
| ClickHouse Cloud (opt.) | `qontext_events` (`MergeTree`) | Managed SaaS (`europe-west4`) | Sub-30ms agent hook, MCP call & design-drift analytics (falls back to memory buffer when unset) |
| Artifact Registry + WIF | `qontext` / `github-pool` | `europe-west3` / `global` | Keyless GitHub Actions Docker cache & Cloud Run deployment |

## 1. Isolated Hackathon Login (Does Not Touch Your Default `gcloud` Profile)

```bash
gcloud config configurations create berlinhack --no-activate
CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack gcloud auth login
```

Sign in with the temporary hackathon account that owns `berlinhack26ber-4372`. All scripts in `infra/` pin `CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack` automatically.

## 2. Bootstrap GCP Resources (Idempotent)

```bash
./infra/bootstrap.sh
```

- **Hackathon sandbox (`berlinhack26ber-4372`)**: Temporary `gcplab.me` accounts have `roles/editor` + service admins (`run.admin`, `storage.admin`, `secretmanager.admin`, `aiplatform.admin`), but not `resourcemanager.projectIamAdmin` / WIF admin. `bootstrap.sh` and `deploy.sh` detect this automatically, use the pre-authorized Compute SA (`333429242603-compute@developer.gserviceaccount.com`), bind resource-level `secretAccessor` / `run.invoker`, and deploy directly via `./infra/deploy.sh all --via-cloud-build`.
- **Production GCP (Monday handover)**: With project IAM admin, `bootstrap.sh` creates dedicated least-privilege Service Accounts (`qontext-core-sa`, `qontext-extractor-sa`, `qontext-deployer-sa`) plus keyless GitHub Actions Workload Identity Federation and prints the `gh variable set` commands.

## 3. Multi-Collaborator Auto-Deploy via Cloud Build (Recommended for Hackathon)

Because hackathon sandboxes do not allow inviting external Google accounts or creating WIF pools, connect GitHub once in **Cloud Build** so every collaborator's merge to `main` deploys automatically with zero shared keys or `gcloud` logins:

1. Open [Cloud Build Triggers (`europe-west3`)](https://console.cloud.google.com/cloud-build/triggers;region=europe-west3?project=berlinhack26ber-4372).
2. Connect repository `frickadelle/qontext-design` (GitHub App OAuth).
3. Create a trigger on branch `^main$`:
   - **Configuration:** Cloud Build configuration file → `infra/cloudbuild.yaml`
   - **Service account:** `333429242603-compute@developer.gserviceaccount.com`
   - **Optional speed split:** Create two triggers with included-files filters:
     - `deploy-core`: `apps/web/**`, `services/api/**`, `packages/schema/**`, `infra/Dockerfile.core` with substitution `_TARGET=core`
     - `deploy-extractor`: `services/extractor/**`, `packages/schema/**`, `infra/Dockerfile.extractor` with substitution `_TARGET=extractor`

Each teammate keeps their own hackathon account (`devstarXXXX@gcplab.me`) and local `.env` API key for local development so Gemini quota stays isolated per person.

## 4. Connect ClickHouse Cloud (Optional Agent Telemetry)

`qontext-core` ships with ClickHouse HTTP telemetry (`infra/telemetry/clickhouse.ts`) and an `Analytics` tab in `apps/web`. Without ClickHouse secrets, it serves a seeded in-memory ring buffer so local dev and early demos work out of the box.

To switch `qontext-core` to ClickHouse Cloud (table `qontext_events` from `infra/clickhouse/schema.sql` is created automatically on first request):

```bash
printf '%s' 'https://<service>.europe-west4.gcp.clickhouse.cloud:8443' | \
  CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack gcloud secrets versions add clickhouse-url --data-file=- --project=berlinhack26ber-4372
printf '%s' 'default' | \
  CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack gcloud secrets versions add clickhouse-user --data-file=- --project=berlinhack26ber-4372
printf '%s' '<CLICKHOUSE_PASSWORD>' | \
  CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack gcloud secrets versions add clickhouse-password --data-file=- --project=berlinhack26ber-4372
```

Then redeploy (`./infra/deploy.sh core --via-cloud-build` or merge to `main`); Cloud Build binds every enabled secret automatically.

## 5. Aikido Security Advisor (Code, Supply Chain, Cloud & Live App)

- **Supply chain (active):** `.github/workflows/ci.yml` wraps `bun install` with tokenless **Aikido Safe Chain** (`v1.5.30`, SHA256-verified).
- **Agent MCP (active):** `.mcp.json` registers `@aikidosec/mcp` and `.claude/skills/aikido-scan/SKILL.md` guides coding agents to scan modified files via `aikido_scan_paths`.
- **PR & release SAST/SCA/IaC gating:** Connect `frickadelle/qontext-design` in [app.aikido.dev](https://app.aikido.dev) (recommended, 0 CI minutes + AutoFix PRs) and/or run `gh secret set AIKIDO_API_KEY --repo frickadelle/qontext-design` to activate `.github/workflows/aikido.yml`.
- **Live URL DAST / AI Pentest:** Add `https://qontext-core-333429242603.europe-west3.run.app` under **Domains / Attack** in Aikido.
- **GCP Cloud Posture (CSPM):** Grant read-only access with:
  ```bash
  ./infra/setup-aikido-gcp.sh <aikido-service-account-email>
  ```
- **Runtime firewall (Zen):** `infra/cloudbuild.yaml` auto-binds Secret Manager `aikido-token` -> `AIKIDO_TOKEN` when present (ready for Node-based `services/api/`).

## 7. Deploy Manually (Optional Fallback)

```bash
./infra/deploy.sh all
./infra/deploy.sh core --via-cloud-build
./infra/deploy.sh core --tag pr-12   # preview URL with zero prod traffic
```

## 8. Instant Rollback (Code & Cloud Run Traffic)

- **Code rollback:** Every PR is additive and self-contained — revert in one command with `git revert <merge-sha>`.
- **Live Cloud Run rollback (< 5s, zero rebuild):**
  ```bash
  CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack gcloud run revisions list --service=qontext-core --region=europe-west3 --project=berlinhack26ber-4372 --limit=5
  CLOUDSDK_ACTIVE_CONFIG_NAME=berlinhack gcloud run services update-traffic qontext-core --region=europe-west3 --project=berlinhack26ber-4372 --to-revisions=<PREVIOUS_REVISION>=100
  ```

## 9. Export Everything Before Hackathon Teardown

Temporary hackathon accounts are deleted the next day. Before finishing the hackathon, create a self-contained ZIP archive containing the Firestore native export, portable JSON + `DESIGN.md` dumps, GCS binary assets, GCP config metadata (secret names only, zero values), a clean Git archive, and the restore runbook:

```bash
./infra/export-state.sh
# Optional: write to a custom directory outside a worktree
./infra/export-state.sh --out-dir /path/to/exports
```

## 10. Post-Teardown Restore & Local Offline Runbook

See [`docs/handover-and-restore.md`](../docs/handover-and-restore.md) (also bundled as `README.md` inside every exported ZIP) for step-by-step instructions to:

- Restore Firestore, GCS assets, secrets, and Cloud Run onto a permanent GCP project (`GCP_PROJECT_ID=qontext-prod GITHUB_REPO=qontext/qontext-design ./infra/bootstrap.sh`).
- Run `qontext-core` 100% locally after GCP teardown using `QONTEXT_LOCAL_ASSETS_DIR` and `firestore-json/brands/*.json`.
