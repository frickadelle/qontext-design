#!/usr/bin/env bash
set -euo pipefail

# Create a self-contained pre-teardown backup archive (directory + ZIP) of the
# Qontext Design GCP environment:
#   - Firestore native export (`firestore/`, ready for `gcloud firestore import`)
#   - Firestore portable JSON (`firestore-json/`, usable offline without GCP)
#   - GCS binary brand assets (`assets/`, excluding `_exports/` & `_cloudbuild_source/`)
#   - GCP infrastructure metadata (`gcp-config/`, secret NAMES only — zero values)
#   - Clean Git repository archive (`repo/`, zero `.env` or `node_modules`)
#   - Self-contained restore guide (`README.md`) and `MANIFEST.txt`
#
# Usage:
#   ./infra/export-state.sh
#   ./infra/export-state.sh --out-dir /path/to/exports
#   ./infra/export-state.sh --no-zip

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
if [[ -f "${SCRIPT_DIR}/config.env" ]]; then
  # shellcheck disable=SC1091
  source "${SCRIPT_DIR}/config.env"
fi

OUT_BASE="${ROOT_DIR}/exports"
CREATE_ZIP=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --out-dir)
      if [[ $# -lt 2 ]]; then
        echo "Error: --out-dir requires a path argument" >&2
        exit 1
      fi
      OUT_BASE="$2"
      shift 2
      ;;
    --no-zip)
      CREATE_ZIP=0
      shift
      ;;
    -h|--help)
      sed -n '4,17p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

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
GCP_REGION="${GCP_REGION:-europe-west3}"
GCLOUD_CONFIG="${GCLOUD_CONFIG:-berlinhack}"
GCS_ASSETS_BUCKET="${GCS_ASSETS_BUCKET:-${GCP_PROJECT_ID}-design-assets}"
CORE_SERVICE="${CORE_SERVICE:-qontext-core}"
EXTRACTOR_SERVICE="${EXTRACTOR_SERVICE:-qontext-extractor}"

export CLOUDSDK_ACTIVE_CONFIG_NAME="${GCLOUD_CONFIG}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARCHIVE_NAME="${GCP_PROJECT_ID}-${STAMP}"
OUT_DIR="${OUT_BASE}/${ARCHIVE_NAME}"
mkdir -p "${OUT_DIR}/firestore" "${OUT_DIR}/firestore-json" "${OUT_DIR}/assets" "${OUT_DIR}/gcp-config" "${OUT_DIR}/repo"

echo "==> 1/6 Exporting Firestore (default) to gs://${GCS_ASSETS_BUCKET}/_exports/${STAMP}"
gcloud firestore export "gs://${GCS_ASSETS_BUCKET}/_exports/${STAMP}" \
  --database="(default)" \
  --project="${GCP_PROJECT_ID}"

echo "==> 2/6 Downloading Firestore native export and GCS brand assets"
gcloud storage rsync -r "gs://${GCS_ASSETS_BUCKET}/_exports/${STAMP}" "${OUT_DIR}/firestore" \
  --project="${GCP_PROJECT_ID}"
gcloud storage rsync -r --exclude='^(_exports|_cloudbuild_source)/.*' "gs://${GCS_ASSETS_BUCKET}" "${OUT_DIR}/assets" \
  --project="${GCP_PROJECT_ID}"

echo "==> 3/6 Exporting portable Firestore JSON (brands, sources, reviews, assets)"
ACCESS_TOKEN="$(gcloud auth print-access-token)"
if command -v bun >/dev/null 2>&1; then
  GCP_PROJECT_ID="${GCP_PROJECT_ID}" GCP_ACCESS_TOKEN="${ACCESS_TOKEN}" \
    bun "${SCRIPT_DIR}/export-firestore-json.mjs" "${OUT_DIR}/firestore-json"
else
  GCP_PROJECT_ID="${GCP_PROJECT_ID}" GCP_ACCESS_TOKEN="${ACCESS_TOKEN}" \
    node "${SCRIPT_DIR}/export-firestore-json.mjs" "${OUT_DIR}/firestore-json"
fi
unset ACCESS_TOKEN

echo "==> 4/6 Snapshotting GCP infrastructure metadata (no secret values)"
gcloud run services describe "${CORE_SERVICE}" \
  --region="${GCP_REGION}" --project="${GCP_PROJECT_ID}" --format=json \
  > "${OUT_DIR}/gcp-config/cloud-run-${CORE_SERVICE}.json" 2>/dev/null || true
gcloud run services describe "${EXTRACTOR_SERVICE}" \
  --region="${GCP_REGION}" --project="${GCP_PROJECT_ID}" --format=json \
  > "${OUT_DIR}/gcp-config/cloud-run-${EXTRACTOR_SERVICE}.json" 2>/dev/null || true
gcloud builds triggers list \
  --region="${GCP_REGION}" --project="${GCP_PROJECT_ID}" --format=json \
  > "${OUT_DIR}/gcp-config/cloudbuild-triggers.json" 2>/dev/null || true
gcloud firestore indexes composite list \
  --database="(default)" --project="${GCP_PROJECT_ID}" --format=json \
  > "${OUT_DIR}/gcp-config/firestore-indexes.json" 2>/dev/null || true
gcloud secrets list \
  --project="${GCP_PROJECT_ID}" --format="table(name,createTime)" \
  > "${OUT_DIR}/gcp-config/secrets-inventory.txt" 2>/dev/null || true

echo "==> 5/6 Archiving clean Git repository snapshot and documentation"
GIT_SHA="$(git -C "${ROOT_DIR}" rev-parse --short HEAD 2>/dev/null || echo unknown)"
GIT_BRANCH="$(git -C "${ROOT_DIR}" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
git -C "${ROOT_DIR}" archive --format=tar.gz -o "${OUT_DIR}/repo/qontext-design-${GIT_SHA}.tar.gz" HEAD
if [[ -f "${ROOT_DIR}/docs/handover-and-restore.md" ]]; then
  cp "${ROOT_DIR}/docs/handover-and-restore.md" "${OUT_DIR}/README.md"
fi

ASSET_COUNT="$(find "${OUT_DIR}/assets" -type f | wc -l | tr -d ' ')"
FIRESTORE_FILES="$(find "${OUT_DIR}/firestore" -type f | wc -l | tr -d ' ')"
cat > "${OUT_DIR}/MANIFEST.txt" <<EOF
Qontext Design — GCP Teardown Archive
=====================================
Exported at (UTC): ${STAMP}
Source GCP project: ${GCP_PROJECT_ID}
Source GCP region: ${GCP_REGION}
Source GCS bucket: gs://${GCS_ASSETS_BUCKET}
Git commit: ${GIT_SHA} (${GIT_BRANCH})
Asset files: ${ASSET_COUNT}
Firestore export files: ${FIRESTORE_FILES}
Secrets included: NONE (only secret names in gcp-config/secrets-inventory.txt)

Contents:
  README.md                   Full restore & offline local-run guide
  MANIFEST.txt                This archive manifest
  firestore/                  Native Firestore export (for gcloud firestore import)
  firestore-json/             Portable JSON + per-brand DESIGN.md (usable without GCP)
  assets/                     Uploaded brand images, SVGs, fonts, PDFs, generated media
  gcp-config/                 Cloud Run specs, Cloud Build triggers, indexes, secret names
  repo/                       Clean git archive (zero .env or node_modules)
EOF

ZIP_PATH="${OUT_BASE}/${ARCHIVE_NAME}.zip"
if [[ "${CREATE_ZIP}" -eq 1 ]]; then
  echo "==> 6/6 Packaging ZIP archive: ${ZIP_PATH}"
  (cd "${OUT_BASE}" && zip -rq "${ARCHIVE_NAME}.zip" "${ARCHIVE_NAME}")
  ZIP_SIZE="$(du -sh "${ZIP_PATH}" | awk '{print $1}')"
  echo "==> Archive complete: ${ZIP_PATH} (${ZIP_SIZE})"
else
  echo "==> 6/6 Skipping ZIP (--no-zip). Directory ready: ${OUT_DIR}"
fi

echo ""
echo "Next steps (see ${OUT_DIR}/README.md for full instructions):"
echo "  1. Provision new GCP project:  GCP_PROJECT_ID=NEW_PROJECT GITHUB_REPO=org/repo ./infra/bootstrap.sh"
echo "  2. Restore GCS assets:         gcloud storage rsync -r '${OUT_DIR}/assets' 'gs://NEW_PROJECT-design-assets'"
echo "  3. Restore Firestore:          gcloud storage rsync -r '${OUT_DIR}/firestore' 'gs://NEW_PROJECT-design-assets/_import'"
echo "                                 gcloud firestore import 'gs://NEW_PROJECT-design-assets/_import' --project=NEW_PROJECT"
