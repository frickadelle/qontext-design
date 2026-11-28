#!/usr/bin/env bash
set -euo pipefail

# Export Firestore database and GCS design assets locally before the temporary
# hackathon GCP project is deleted the next day.
#
# Usage:
#   ./infra/export-state.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
if [[ -f "${SCRIPT_DIR}/config.env" ]]; then
  # shellcheck disable=SC1091
  source "${SCRIPT_DIR}/config.env"
fi

# Work around Homebrew gcloud + Python 3.14+ ssl.PROTOCOL_TLSv1 crash in `gcloud storage`
if [[ -z "${CLOUDSDK_PYTHON:-}" ]]; then
  for py in /opt/homebrew/opt/python@3.12/bin/python3.12 /opt/homebrew/opt/python@3.11/bin/python3.11; do
    if [[ -x "${py}" ]]; then
      export CLOUDSDK_PYTHON="${py}"
      break
    fi
  done
fi

GCP_PROJECT_ID="${GCP_PROJECT_ID:-berlinhack26ber-4372}"
GCLOUD_CONFIG="${GCLOUD_CONFIG:-berlinhack}"
GCS_ASSETS_BUCKET="${GCS_ASSETS_BUCKET:-${GCP_PROJECT_ID}-design-assets}"

export CLOUDSDK_ACTIVE_CONFIG_NAME="${GCLOUD_CONFIG}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_DIR="${ROOT_DIR}/exports/${GCP_PROJECT_ID}-${STAMP}"
mkdir -p "${OUT_DIR}/firestore" "${OUT_DIR}/assets"

echo "==> Exporting Firestore (default) to gs://${GCS_ASSETS_BUCKET}/_exports/${STAMP}"
gcloud firestore export "gs://${GCS_ASSETS_BUCKET}/_exports/${STAMP}" \
  --database="(default)" \
  --project="${GCP_PROJECT_ID}"

echo "==> Downloading Firestore export and all GCS design assets to ${OUT_DIR}"
gcloud storage rsync -r "gs://${GCS_ASSETS_BUCKET}/_exports/${STAMP}" "${OUT_DIR}/firestore" \
  --project="${GCP_PROJECT_ID}"
gcloud storage rsync -r --exclude='^_exports/.*' "gs://${GCS_ASSETS_BUCKET}" "${OUT_DIR}/assets" \
  --project="${GCP_PROJECT_ID}"

echo "==> Backup complete: ${OUT_DIR}"
echo "To restore into Qontext's Monday project:"
echo "  gcloud storage rsync -r '${OUT_DIR}/assets' 'gs://NEW_PROJECT-design-assets'"
echo "  gcloud storage rsync -r '${OUT_DIR}/firestore' 'gs://NEW_PROJECT-design-assets/_import'"
echo "  gcloud firestore import 'gs://NEW_PROJECT-design-assets/_import' --project=NEW_PROJECT"
