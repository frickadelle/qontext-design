#!/usr/bin/env bash
set -euo pipefail

# Build and deploy Qontext Design services to Google Cloud Run.
# Automatically selects dedicated least-privilege SAs when bound, or falls back
# to the project's pre-authorized Compute SA in hackathon sandboxes.
#
# Usage:
#   ./infra/deploy.sh [core|extractor|all] [--via-cloud-build] [--tag pr-12]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
if [[ -f "${SCRIPT_DIR}/config.env" ]]; then
  # shellcheck disable=SC1091
  source "${SCRIPT_DIR}/config.env"
fi

# Work around Homebrew gcloud + Python 3.14+ ssl.PROTOCOL_TLSv1 crash in GCS uploads
if [[ -z "${CLOUDSDK_PYTHON:-}" ]]; then
  for py in /opt/homebrew/opt/python@3.12/bin/python3.12 /opt/homebrew/opt/python@3.11/bin/python3.11; do
    if [[ -x "${py}" ]]; then
      export CLOUDSDK_PYTHON="${py}"
      break
    fi
  done
fi

TARGET="${1:-all}"
shift || true

VIA_CLOUD_BUILD="false"
REVISION_TAG=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --via-cloud-build) VIA_CLOUD_BUILD="true"; shift ;;
    --tag) REVISION_TAG="${2:?--tag requires a value}"; shift 2 ;;
    *) echo "Unknown flag: $1" >&2; exit 1 ;;
  esac
done

GCP_PROJECT_ID="${GCP_PROJECT_ID:-berlinhack26ber-4372}"
GCP_REGION="${GCP_REGION:-europe-west3}"
GCLOUD_CONFIG="${GCLOUD_CONFIG:-berlinhack}"
ARTIFACT_REPO="${ARTIFACT_REPO:-qontext}"
GCS_ASSETS_BUCKET="${GCS_ASSETS_BUCKET:-${GCP_PROJECT_ID}-design-assets}"
CLOUD_TASKS_QUEUE="${CLOUD_TASKS_QUEUE:-extract-jobs}"
CORE_SERVICE="${CORE_SERVICE:-qontext-core}"
EXTRACTOR_SERVICE="${EXTRACTOR_SERVICE:-qontext-extractor}"
GEMINI_LOCATION="${GEMINI_LOCATION:-global}"

export CLOUDSDK_ACTIVE_CONFIG_NAME="${GCLOUD_CONFIG}"

IMAGE_BASE="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${ARTIFACT_REPO}"
GIT_SHA="$(git -C "${ROOT_DIR}" rev-parse --short HEAD 2>/dev/null || echo 'local')"
PROJECT_NUMBER="$(gcloud projects describe "${GCP_PROJECT_ID}" --format='value(projectNumber)')"
COMPUTE_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

# Use dedicated SAs if they have project IAM bindings; otherwise use Compute SA (sandbox mode)
DEDICATED_CORE_SA="qontext-core-sa@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
DEDICATED_EXTRACTOR_SA="qontext-extractor-sa@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
if gcloud projects get-iam-policy "${GCP_PROJECT_ID}" \
  --flatten="bindings[].members" \
  --filter="bindings.members:serviceAccount:${DEDICATED_CORE_SA}" \
  --format="value(bindings.role)" 2>/dev/null | grep -q .; then
  CORE_SA="${DEDICATED_CORE_SA}"
  EXTRACTOR_SA="${DEDICATED_EXTRACTOR_SA}"
else
  CORE_SA="${COMPUTE_SA}"
  EXTRACTOR_SA="${COMPUTE_SA}"
fi

build_and_push() {
  local service="$1"
  local dockerfile="$2"
  local image="${IMAGE_BASE}/${service}:${GIT_SHA}"
  local latest="${IMAGE_BASE}/${service}:latest"

  if [[ "${VIA_CLOUD_BUILD}" == "true" ]]; then
    gcloud builds submit "${ROOT_DIR}" \
      --project="${GCP_PROJECT_ID}" \
      --region="${GCP_REGION}" \
      --service-account="projects/${GCP_PROJECT_ID}/serviceAccounts/${COMPUTE_SA}" \
      --gcs-source-staging-dir="gs://${GCS_ASSETS_BUCKET}/_cloudbuild_source" \
      --config=/dev/stdin <<EOF
options:
  logging: CLOUD_LOGGING_ONLY
steps:
  - name: 'gcr.io/cloud-builders/docker'
    env: ['DOCKER_BUILDKIT=1']
    args: ['build', '-f', '${dockerfile}', '--build-arg', 'BUILDKIT_INLINE_CACHE=1', '--cache-from', '${latest}', '-t', '${image}', '-t', '${latest}', '.']
images:
  - '${image}'
  - '${latest}'
EOF
  else
    gcloud auth configure-docker "${GCP_REGION}-docker.pkg.dev" --quiet
    docker build --platform=linux/amd64 -f "${ROOT_DIR}/${dockerfile}" -t "${image}" -t "${latest}" "${ROOT_DIR}"
    docker push "${image}"
    docker push "${latest}"
  fi
}

secret_flag_if_ready() {
  local pairs=()
  local mappings=(
    "GEMINI_API_KEY:gemini-api-key"
    "CLICKHOUSE_URL:clickhouse-url"
    "CLICKHOUSE_USER:clickhouse-user"
    "CLICKHOUSE_PASSWORD:clickhouse-password"
    "VONAGE_API_KEY:vonage-api-key"
    "VONAGE_API_SECRET:vonage-api-secret"
    "VONAGE_APPLICATION_ID:vonage-application-id"
    "VONAGE_PRIVATE_KEY:vonage-private-key"
    "QONTEXT_AUTH_SECRET:qontext-auth-secret"
    "QONTEXT_ALLOWED_PHONES:qontext-allowed-phones"
  )
  local entry env_name secret_name
  for entry in "${mappings[@]}"; do
    env_name="${entry%%:*}"
    secret_name="${entry#*:}"
    if gcloud secrets versions list "${secret_name}" --filter="state=ENABLED" \
      --format="value(name)" --project="${GCP_PROJECT_ID}" 2>/dev/null | grep -q .; then
      pairs+=("${env_name}=${secret_name}:latest")
    fi
  done
  if [[ ${#pairs[@]} -gt 0 ]]; then
    local IFS=","
    echo "${pairs[*]}"
  fi
}

deploy_extractor() {
  local image="${IMAGE_BASE}/${EXTRACTOR_SERVICE}:${GIT_SHA}"
  build_and_push "${EXTRACTOR_SERVICE}" "infra/Dockerfile.extractor"

  local extra_flags=()
  local secret_spec
  secret_spec="$(secret_flag_if_ready)"
  if [[ -n "${secret_spec}" ]]; then
    extra_flags+=(--set-secrets="${secret_spec}")
  fi

  gcloud run deploy "${EXTRACTOR_SERVICE}" \
    --project="${GCP_PROJECT_ID}" \
    --region="${GCP_REGION}" \
    --image="${image}" \
    --service-account="${EXTRACTOR_SA}" \
    --no-allow-unauthenticated \
    --cpu=2 \
    --memory=2Gi \
    --concurrency=1 \
    --timeout=120 \
    --min-instances=0 \
    --max-instances=8 \
    --set-env-vars="GCP_PROJECT_ID=${GCP_PROJECT_ID},GCP_REGION=${GCP_REGION},GCS_ASSETS_BUCKET=${GCS_ASSETS_BUCKET},GEMINI_LOCATION=${GEMINI_LOCATION}" \
    "${extra_flags[@]}"

  # Resource-level invoker binding works even in sandboxes without projectIamAdmin
  gcloud run services add-iam-policy-binding "${EXTRACTOR_SERVICE}" \
    --project="${GCP_PROJECT_ID}" \
    --region="${GCP_REGION}" \
    --member="serviceAccount:${CORE_SA}" \
    --role="roles/run.invoker" \
    --quiet >/dev/null
}

deploy_core() {
  local image="${IMAGE_BASE}/${CORE_SERVICE}:${GIT_SHA}"
  build_and_push "${CORE_SERVICE}" "infra/Dockerfile.core"

  local extractor_url
  extractor_url="$(gcloud run services describe "${EXTRACTOR_SERVICE}" \
    --project="${GCP_PROJECT_ID}" --region="${GCP_REGION}" \
    --format='value(status.url)' 2>/dev/null || echo '')"

  local extra_flags=()
  local secret_spec
  secret_spec="$(secret_flag_if_ready)"
  if [[ -n "${secret_spec}" ]]; then
    extra_flags+=(--set-secrets="${secret_spec}")
  fi
  if [[ -n "${REVISION_TAG}" ]]; then
    extra_flags+=(--tag="${REVISION_TAG}" --no-traffic)
  fi

  gcloud run deploy "${CORE_SERVICE}" \
    --project="${GCP_PROJECT_ID}" \
    --region="${GCP_REGION}" \
    --image="${image}" \
    --service-account="${CORE_SA}" \
    --allow-unauthenticated \
    --cpu=1 \
    --memory=2Gi \
    --concurrency=80 \
    --timeout=300 \
    --min-instances=1 \
    --max-instances=10 \
    --set-env-vars="GCP_PROJECT_ID=${GCP_PROJECT_ID},GCP_REGION=${GCP_REGION},GCS_ASSETS_BUCKET=${GCS_ASSETS_BUCKET},CLOUD_TASKS_QUEUE=${CLOUD_TASKS_QUEUE},EXTRACTOR_URL=${extractor_url},EXTRACTOR_SA=${EXTRACTOR_SA},GEMINI_LOCATION=${GEMINI_LOCATION},QONTEXT_AUTH_REQUIRED=${QONTEXT_AUTH_REQUIRED:-false}" \
    "${extra_flags[@]}"
}

case "${TARGET}" in
  extractor) deploy_extractor ;;
  core) deploy_core ;;
  all)
    deploy_extractor
    deploy_core
    ;;
  *)
    echo "Usage: $0 [core|extractor|all] [--via-cloud-build] [--tag pr-12]" >&2
    exit 1
    ;;
esac
