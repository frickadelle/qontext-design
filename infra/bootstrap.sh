#!/usr/bin/env bash
set -euo pipefail

# Idempotent 100% GCP bootstrap for Qontext Design.
# Targets an isolated gcloud configuration (default: "berlinhack") so your
# primary gcloud profile (e.g. work account) is never modified.
#
# Usage:
#   ./infra/bootstrap.sh
#   GCP_PROJECT_ID=qontext-prod ./infra/bootstrap.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -f "${SCRIPT_DIR}/config.env" ]]; then
  # shellcheck disable=SC1091
  source "${SCRIPT_DIR}/config.env"
fi

GCP_PROJECT_ID="${GCP_PROJECT_ID:-berlinhack26ber-4372}"
GCP_REGION="${GCP_REGION:-europe-west3}"
FIRESTORE_LOCATION="${FIRESTORE_LOCATION:-eur3}"
GCLOUD_CONFIG="${GCLOUD_CONFIG:-berlinhack}"
ARTIFACT_REPO="${ARTIFACT_REPO:-qontext}"
GCS_ASSETS_BUCKET="${GCS_ASSETS_BUCKET:-${GCP_PROJECT_ID}-design-assets}"
CLOUD_TASKS_QUEUE="${CLOUD_TASKS_QUEUE:-extract-jobs}"
GITHUB_REPO="${GITHUB_REPO:-frickadelle/qontext-design}"
WIF_POOL="${WIF_POOL:-github-pool}"
WIF_PROVIDER="${WIF_PROVIDER:-github-provider}"

CORE_SA_NAME="qontext-core-sa"
EXTRACTOR_SA_NAME="qontext-extractor-sa"
DEPLOYER_SA_NAME="qontext-deployer-sa"
CORE_SA="${CORE_SA_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
EXTRACTOR_SA="${EXTRACTOR_SA_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
DEPLOYER_SA="${DEPLOYER_SA_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"

log() { printf '\n==> %s\n' "$*"; }

# Ensure isolated gcloud configuration exists without changing the user's default config
if ! gcloud config configurations describe "${GCLOUD_CONFIG}" >/dev/null 2>&1; then
  log "Creating isolated gcloud configuration '${GCLOUD_CONFIG}' (does not modify 'default')"
  gcloud config configurations create "${GCLOUD_CONFIG}" --no-activate >/dev/null
fi

export CLOUDSDK_ACTIVE_CONFIG_NAME="${GCLOUD_CONFIG}"
gcloud config set project "${GCP_PROJECT_ID}" >/dev/null
gcloud config set run/region "${GCP_REGION}" >/dev/null

ACTIVE_ACCOUNT="$(gcloud config get-value account 2>/dev/null || true)"
if [[ -z "${ACTIVE_ACCOUNT}" || "${ACTIVE_ACCOUNT}" == "(unset)" ]]; then
  echo "ERROR: No Google account configured in gcloud config '${GCLOUD_CONFIG}'." >&2
  echo "Run first:" >&2
  echo "  CLOUDSDK_ACTIVE_CONFIG_NAME=${GCLOUD_CONFIG} gcloud auth login" >&2
  exit 1
fi

log "Verifying access to project '${GCP_PROJECT_ID}' as '${ACTIVE_ACCOUNT}'"
PROJECT_NUMBER="$(gcloud projects describe "${GCP_PROJECT_ID}" --format='value(projectNumber)')"
echo "Project number: ${PROJECT_NUMBER}"

log "Enabling required GCP APIs"
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  firestore.googleapis.com \
  storage.googleapis.com \
  cloudtasks.googleapis.com \
  secretmanager.googleapis.com \
  aiplatform.googleapis.com \
  iam.googleapis.com \
  iamcredentials.googleapis.com \
  sts.googleapis.com \
  --project="${GCP_PROJECT_ID}"

log "Creating Artifact Registry Docker repository '${ARTIFACT_REPO}' in ${GCP_REGION}"
if ! gcloud artifacts repositories describe "${ARTIFACT_REPO}" \
  --location="${GCP_REGION}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${ARTIFACT_REPO}" \
    --repository-format=docker \
    --location="${GCP_REGION}" \
    --description="Qontext Design container images" \
    --project="${GCP_PROJECT_ID}"
else
  echo "Artifact Registry repository '${ARTIFACT_REPO}' already exists."
fi

log "Creating Cloud Storage bucket 'gs://${GCS_ASSETS_BUCKET}' in ${GCP_REGION}"
if ! gcloud storage buckets describe "gs://${GCS_ASSETS_BUCKET}" \
  --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://${GCS_ASSETS_BUCKET}" \
    --location="${GCP_REGION}" \
    --uniform-bucket-level-access \
    --public-access-prevention \
    --project="${GCP_PROJECT_ID}"
else
  echo "Bucket 'gs://${GCS_ASSETS_BUCKET}' already exists."
fi

log "Ensuring Firestore Native database exists in ${FIRESTORE_LOCATION}"
if ! gcloud firestore databases describe --database="(default)" \
  --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud firestore databases create \
    --database="(default)" \
    --location="${FIRESTORE_LOCATION}" \
    --type=firestore-native \
    --project="${GCP_PROJECT_ID}"
else
  echo "Firestore (default) database already exists."
fi

log "Creating rate-limited Cloud Tasks queue '${CLOUD_TASKS_QUEUE}' in ${GCP_REGION}"
if ! gcloud tasks queues describe "${CLOUD_TASKS_QUEUE}" \
  --location="${GCP_REGION}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud tasks queues create "${CLOUD_TASKS_QUEUE}" \
    --location="${GCP_REGION}" \
    --max-dispatches-per-second=2 \
    --max-concurrent-dispatches=4 \
    --max-attempts=3 \
    --min-backoff=5s \
    --max-backoff=60s \
    --project="${GCP_PROJECT_ID}"
else
  echo "Cloud Tasks queue '${CLOUD_TASKS_QUEUE}' already exists."
fi

ensure_sa() {
  local name="$1"
  local display="$2"
  local email="${name}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
  if ! gcloud iam service-accounts describe "${email}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
    gcloud iam service-accounts create "${name}" \
      --display-name="${display}" \
      --project="${GCP_PROJECT_ID}"
  else
    echo "Service account '${email}' already exists."
  fi
}

bind_project_role() {
  local member="$1"
  local role="$2"
  gcloud projects add-iam-policy-binding "${GCP_PROJECT_ID}" \
    --member="${member}" \
    --role="${role}" \
    --condition=None \
    --quiet >/dev/null
}

log "Creating least-privilege Service Accounts"
ensure_sa "${CORE_SA_NAME}" "Qontext Design Core (UI + API + MCP + Hook)"
ensure_sa "${EXTRACTOR_SA_NAME}" "Qontext Design Extractor (Playwright Worker)"
ensure_sa "${DEPLOYER_SA_NAME}" "Qontext Design GitHub Actions Deployer"

log "Binding IAM roles for runtime Service Accounts"
# Core: Firestore, GCS read/write, Cloud Tasks enqueue, Vertex AI (ADC), Secret Manager read, invoke extractor
for role in \
  roles/datastore.user \
  roles/storage.objectAdmin \
  roles/cloudtasks.enqueuer \
  roles/aiplatform.user \
  roles/secretmanager.secretAccessor \
  roles/run.invoker; do
  bind_project_role "serviceAccount:${CORE_SA}" "${role}"
done

# Allow Core SA to mint OIDC tokens for Extractor SA when enqueueing Cloud Tasks
gcloud iam service-accounts add-iam-policy-binding "${EXTRACTOR_SA}" \
  --member="serviceAccount:${CORE_SA}" \
  --role="roles/iam.serviceAccountUser" \
  --project="${GCP_PROJECT_ID}" --quiet >/dev/null

# Extractor: Firestore write, GCS asset upload, Vertex AI (Gemini Vision/Pro), Secret Manager fallback
for role in \
  roles/datastore.user \
  roles/storage.objectAdmin \
  roles/aiplatform.user \
  roles/secretmanager.secretAccessor; do
  bind_project_role "serviceAccount:${EXTRACTOR_SA}" "${role}"
done

# Deployer (GitHub Actions WIF): Artifact Registry push, Cloud Run deploy, act as runtime SAs
for role in \
  roles/artifactregistry.writer \
  roles/run.admin \
  roles/cloudbuild.builds.editor \
  roles/iam.serviceAccountUser; do
  bind_project_role "serviceAccount:${DEPLOYER_SA}" "${role}"
done

log "Ensuring Secret Manager placeholder 'gemini-api-key' (optional fallback to Vertex AI ADC)"
if ! gcloud secrets describe gemini-api-key --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud secrets create gemini-api-key \
    --replication-policy="automatic" \
    --project="${GCP_PROJECT_ID}"
else
  echo "Secret 'gemini-api-key' already exists."
fi

log "Configuring Workload Identity Federation (keyless GitHub Actions -> GCP)"
if ! gcloud iam workload-identity-pools describe "${WIF_POOL}" \
  --location="global" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "${WIF_POOL}" \
    --location="global" \
    --display-name="GitHub Actions Pool" \
    --project="${GCP_PROJECT_ID}"
fi

if ! gcloud iam workload-identity-pools providers describe "${WIF_PROVIDER}" \
  --workload-identity-pool="${WIF_POOL}" \
  --location="global" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "${WIF_PROVIDER}" \
    --workload-identity-pool="${WIF_POOL}" \
    --location="global" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.actor=assertion.actor,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository == '${GITHUB_REPO}'" \
    --project="${GCP_PROJECT_ID}"
fi

WIF_PROVIDER_RESOURCE="projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WIF_POOL}/providers/${WIF_PROVIDER}"
gcloud iam service-accounts add-iam-policy-binding "${DEPLOYER_SA}" \
  --project="${GCP_PROJECT_ID}" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WIF_POOL}/attribute.repository/${GITHUB_REPO}" \
  --quiet >/dev/null

log "Bootstrap complete! Set these GitHub repository variables (NO secrets needed):"
cat <<EOF
gh variable set GCP_PROJECT_ID     --repo "${GITHUB_REPO}" --body "${GCP_PROJECT_ID}"
gh variable set GCP_REGION         --repo "${GITHUB_REPO}" --body "${GCP_REGION}"
gh variable set GCP_WIF_PROVIDER   --repo "${GITHUB_REPO}" --body "${WIF_PROVIDER_RESOURCE}"
gh variable set GCP_DEPLOYER_SA    --repo "${GITHUB_REPO}" --body "${DEPLOYER_SA}"
gh variable set GCP_ASSETS_BUCKET  --repo "${GITHUB_REPO}" --body "${GCS_ASSETS_BUCKET}"
gh variable set GCP_ARTIFACT_REPO  --repo "${GITHUB_REPO}" --body "${ARTIFACT_REPO}"

Optional (only if a preview model requires an AI Studio API key instead of Vertex AI ADC):
printf '%s' 'YOUR_KEY' | CLOUDSDK_ACTIVE_CONFIG_NAME=${GCLOUD_CONFIG} gcloud secrets versions add gemini-api-key --data-file=- --project="${GCP_PROJECT_ID}"
EOF
