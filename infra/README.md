# Qontext Design — Google Cloud Infrastructure

All runtime, storage, AI, and delivery components run on Google Cloud Platform (`europe-west3` Frankfurt + `global` Gemini/Vertex AI). Every script is parameterized by `GCP_PROJECT_ID` so the hackathon environment (`berlinhack26ber-4372`) can be re-created on Qontext's production GCP project in a single command.

## Architecture Overview

| Service | Resource | Scaling / Region | Role |
| --- | --- | --- | --- |
| Cloud Run | `qontext-core` | `min=1`, `max=10`, 512 MiB, `europe-west3` | Static Vite UI + REST API + MCP HTTP + sub-200ms prompt-classifier hook |
| Cloud Run | `qontext-extractor` | `min=0`, `max=4`, 2 GiB, `europe-west3`, IAM-only | Isolated Playwright + Chromium URL crawler & token/SVG extractor |
| Cloud Tasks | `extract-jobs` | 2 dispatches/s, 4 concurrent, `europe-west3` | Buffers URL extractions, enforces rate limits & retries |
| Firestore Native | `(default)` | `eur3` | Design contexts, templates (web/internal), job status, URL-hash cache |
| Cloud Storage | `${GCP_PROJECT_ID}-design-assets` | `europe-west3`, uniform access | Extracted light/dark SVG logos, screenshots, export bundles |
| Vertex AI / Gemini | Tier 3 models | `global` | Flash-Lite (hook classifier), Gemini 3.1 Pro (extraction & redesigns) |
| Secret Manager | `gemini-api-key` | automatic | Optional AI Studio key fallback if a preview model is not on Vertex ADC |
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

At the end, the script prints the exact `gh variable set` commands to connect keyless GitHub Actions deploys via Workload Identity Federation. No static JSON service-account keys are created or stored.

## 3. Deploy Manually (Optional Fallback to GitHub Actions)

```bash
./infra/deploy.sh all
./infra/deploy.sh core --via-cloud-build
./infra/deploy.sh core --tag pr-12   # preview URL with zero prod traffic
```

## 4. Export Everything Before Hackathon Teardown

Temporary hackathon accounts are deleted the next day. Before finishing the hackathon, export all Firestore documents and GCS assets locally:

```bash
./infra/export-state.sh
```

## 5. Monday Handover to Production GCP

```bash
GCP_PROJECT_ID=qontext-prod GITHUB_REPO=qontext/qontext-design ./infra/bootstrap.sh
```

Then run the restore commands printed by `export-state.sh` to import all design systems and SVG assets into the new project.
