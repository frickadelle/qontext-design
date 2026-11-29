---
doc_type: runbook
code_paths:
  - infra/export-state.sh
  - infra/export-firestore-json.mjs
  - infra/bootstrap.sh
  - infra/deploy.sh
update_rule: Update whenever new GCP resources, Firestore collections, or secrets are added to qontext-core or qontext-extractor.
---

# Qontext Design — Post-Teardown Archive, Restore & Local Runbook

The hackathon GCP sandbox (`berlinhack26ber-4372`) is ephemeral and deleted after the event. This guide explains what is inside the exported ZIP archive, how to restore Qontext Design onto a permanent GCP project, and how to run it locally without GCP.

## 1. What Is Inside the Archive

| Path in ZIP | Contents | Used For |
| --- | --- | --- |
| `README.md` | This guide | Offline reference |
| `MANIFEST.txt` | Timestamp, GCP project, Git SHA, file counts | Audit & verification |
| `firestore/` | Native Firestore `(default)` binary export | 1-command `gcloud firestore import` into a new GCP project |
| `firestore-json/` | Portable JSON dumps (`brands.json`, `brand_sources.json`, `brand_reviews.json`, `brand_assets.json`) plus `brands/<id>.json` and `brands/<id>.DESIGN.md` | Offline inspection, local re-import, or migration to Postgres/SQLite |
| `assets/` | All GCS objects under `brands/` (uploaded photos, logos, fonts, PDFs, generated media) | Restoring `gs://<NEW_PROJECT>-design-assets` or serving via `QONTEXT_LOCAL_ASSETS_DIR` |
| `gcp-config/` | Cloud Run service specs (`qontext-core`, `qontext-extractor`), Cloud Build triggers, Firestore indexes, and `secrets-inventory.txt` | Reproducing runtime sizing, env vars, and secret bindings |
| `repo/` | Clean `git archive` tarball (`qontext-design-<sha>.tar.gz`, zero `.env` or `node_modules`) | Self-contained source snapshot (also hosted at `github.com/frickadelle/qontext-design`) |

> **Security note:** Secret Manager **values**, `.env` files, and `auth_*` collections in `firestore-json/` are intentionally excluded so the archive can be stored safely without leaking API keys or personal MCP tokens. Recreate secrets in the new project using the table in Section 3.

---

## 2. Option A — Restore to a Permanent GCP Project

### Prerequisites
- `gcloud` CLI authenticated with a permanent GCP account (`roles/owner` or `editor` + `projectIamAdmin` + `run.admin` + `storage.admin` + `datastore.owner` + `secretmanager.admin`).
- Target project created with billing enabled (e.g. `qontext-prod`).
- Unzip the archive locally:
  ```bash
  unzip berlinhack26ber-4372-<STAMP>.zip
  cd berlinhack26ber-4372-<STAMP>
  ```

### Step 1: Extract or clone the repository
```bash
git clone https://github.com/frickadelle/qontext-design.git
# Or offline from this archive:
# mkdir qontext-design && tar -xzf repo/qontext-design-*.tar.gz -C qontext-design
```

### Step 2: Bootstrap GCP infrastructure (idempotent)
Creates APIs, Artifact Registry, GCS bucket (`<NEW_PROJECT>-design-assets`), Firestore Native (`eur3`) + 768-dim Vector RAG index, Cloud Tasks queue, least-privilege Service Accounts, and GitHub Actions WIF:

```bash
cd qontext-design
GCP_PROJECT_ID=<NEW_PROJECT> \
GITHUB_REPO=<ORG/REPO> \
GCLOUD_CONFIG=default \
  ./infra/bootstrap.sh
```

### Step 3: Restore GCS assets and Firestore database
Run from the unzipped archive directory:

```bash
NEW_PROJECT=<NEW_PROJECT>

# 1. Upload brand binary assets (images, SVGs, fonts, PDFs)
gcloud storage rsync -r ./assets "gs://${NEW_PROJECT}-design-assets" \
  --project="${NEW_PROJECT}"

# 2. Stage and import Firestore (default) database
gcloud storage rsync -r ./firestore "gs://${NEW_PROJECT}-design-assets/_import" \
  --project="${NEW_PROJECT}"

gcloud firestore import "gs://${NEW_PROJECT}-design-assets/_import" \
  --database="(default)" \
  --project="${NEW_PROJECT}"
```

> **Note on GCS URIs:** Imported `brand_sources` and `brand_assets` documents may still reference `gs://berlinhack26ber-4372-design-assets/...`. `GcsAssetStore` resolves objects relative to `GCS_ASSETS_BUCKET` via `objectPath`, and for any stored full `gcsUri` you can rewrite the bucket prefix in `firestore-json/` or re-upload via `POST /api/brands/:id/sources` if needed.

### Step 4: Recreate Secret Manager secrets
See Section 3 below for every secret name and command. At minimum, add `gemini-api-key` (or rely on Vertex AI ADC on Cloud Run).

### Step 5: Deploy `qontext-core` and `qontext-extractor`
```bash
cd qontext-design
GCP_PROJECT_ID=<NEW_PROJECT> GCLOUD_CONFIG=default ./infra/deploy.sh all --via-cloud-build
```

Then connect the GitHub repository in Cloud Build Triggers (`europe-west3`, `infra/cloudbuild.yaml`, branch `^main$`) or use the GitHub Actions WIF variables printed by `bootstrap.sh`.

### Step 6: Verify the restored deployment
```bash
CORE_URL="$(gcloud run services describe qontext-core --region=europe-west3 --project="${NEW_PROJECT}" --format='value(status.url)')"
curl -s "${CORE_URL}/api/health"
curl -s "${CORE_URL}/api/brands"
```

---

## 3. Secret Manager Inventory (Recreate in New Project)

Check `gcp-config/secrets-inventory.txt` inside the archive for the exact list present at export time.

| Secret Name | Required? | Purpose | How to Add |
| --- | --- | --- | --- |
| `gemini-api-key` | **Required** (unless using Vertex AI ADC) | Gemini chat, structured extraction, Vision photo clustering & embeddings | `printf '%s' '<KEY>' \| gcloud secrets versions add gemini-api-key --data-file=- --project=$NEW_PROJECT` |
| `clickhouse-url` | Optional | ClickHouse Cloud HTTPS endpoint (`:8443`) for agent telemetry | `printf '%s' 'https://...' \| gcloud secrets versions add clickhouse-url --data-file=- --project=$NEW_PROJECT` |
| `clickhouse-user` | Optional | ClickHouse Cloud username (`default`) | `printf '%s' 'default' \| gcloud secrets versions add clickhouse-user --data-file=- --project=$NEW_PROJECT` |
| `clickhouse-password` | Optional | ClickHouse Cloud password | `printf '%s' '<PW>' \| gcloud secrets versions add clickhouse-password --data-file=- --project=$NEW_PROJECT` |
| `vonage-api-key` | Optional (if auth enabled) | Vonage Verify v2 SMS/WhatsApp OTP | `printf '%s' '<KEY>' \| gcloud secrets versions add vonage-api-key --data-file=- --project=$NEW_PROJECT` |
| `vonage-api-secret` | Optional (if auth enabled) | Vonage Verify v2 secret | `printf '%s' '<SECRET>' \| gcloud secrets versions add vonage-api-secret --data-file=- --project=$NEW_PROJECT` |
| `qontext-auth-secret` | Optional (if auth enabled) | 32-byte HMAC/AES key for sessions & personal MCP tokens | `openssl rand -hex 32 \| gcloud secrets versions add qontext-auth-secret --data-file=- --project=$NEW_PROJECT` |
| `qontext-allowed-phones` | Optional (if auth enabled) | Comma-separated `+49...:Name` allowlist for team login | `printf '%s' '+49...:Name' \| gcloud secrets versions add qontext-allowed-phones --data-file=- --project=$NEW_PROJECT` |

> `espresso-api-key` was retired in ADR-023 and is no longer needed.

---

## 4. Option B — Run 100% Locally / Offline (Without GCP)

`qontext-core` automatically falls back to in-memory Firestore + local disk assets (`QONTEXT_LOCAL_ASSETS_DIR`) when no GCP metadata server is reachable.

### Step 1: Unpack and install dependencies
```bash
mkdir -p qontext-design && tar -xzf repo/qontext-design-*.tar.gz -C qontext-design
cd qontext-design
bun install
bun run build
```

### Step 2: Start `qontext-core` pointing at the exported assets
```bash
export PORT=8080
export QONTEXT_LOCAL_ASSETS_DIR="/absolute/path/to/berlinhack26ber-4372-<STAMP>/assets"
export GEMINI_API_KEY="<your-ai-studio-key>"   # optional; UI & MCP work without it for static reads
bun run infra/server.core.ts
```

Open `http://localhost:8080` in your browser.

### Step 3: Load exported brands into the local server
In a second terminal, replay every exported brand JSON into the running server:

```bash
for f in /absolute/path/to/berlinhack26ber-4372-<STAMP>/firestore-json/brands/*.json; do
  id="$(basename "$f" .json)"
  curl -sf -X PUT "http://localhost:8080/api/brands/${id}" \
    -H "Content-Type: application/json" \
    --data-binary "@${f}" >/dev/null && echo "Loaded brand: ${id}"
done
```

### Step 4: Use exported `DESIGN.md` directly (zero server needed)
Every brand's generated `DESIGN.md` is also stored as a plain file at:
- `firestore-json/brands/<brand-id>.DESIGN.md`

You can drop it straight into any repository or pass `firestore-json/brands/<brand-id>.json` to `packages/agent-kit`:
```bash
node packages/agent-kit/bin/qontext.mjs brief --source ./firestore-json/brands/finn.json
```

---

## 5. Creating a Fresh Archive

While the GCP project is still alive, re-run the archive script anytime:

```bash
./infra/export-state.sh
# Or specify a custom output directory:
./infra/export-state.sh --out-dir /path/to/exports
```

This creates both `<out-dir>/<project>-<timestamp>/` and `<out-dir>/<project>-<timestamp>.zip`.
