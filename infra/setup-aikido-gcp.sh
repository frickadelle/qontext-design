#!/usr/bin/env bash
set -euo pipefail

# Grant Aikido Cloud Security Posture Management (CSPM) read-only access to a GCP project.
# Parameterized by GCP_PROJECT_ID so it works on both hackathon and production GCP projects.
#
# Usage:
#   ./infra/setup-aikido-gcp.sh <aikido-service-account-email>
#   GCP_PROJECT_ID=qontext-prod ./infra/setup-aikido-gcp.sh aikido-scanner@aikido-prod.iam.gserviceaccount.com

export CLOUDSDK_ACTIVE_CONFIG_NAME="${CLOUDSDK_ACTIVE_CONFIG_NAME:-berlinhack}"

PROJECT_ID="${GCP_PROJECT_ID:-berlinhack26ber-4372}"
AIKIDO_SA="${1:-${AIKIDO_GCP_SA:-}}"

if [[ -z "${AIKIDO_SA}" ]]; then
  echo "Usage: $0 <aikido-service-account-email>" >&2
  echo "Get the Aikido read-only service account email from https://app.aikido.dev -> Clouds -> Connect Google Cloud." >&2
  exit 1
fi

if [[ "${AIKIDO_SA}" != *@*.iam.gserviceaccount.com ]]; then
  echo "Error: expected a GCP service account email ending in .iam.gserviceaccount.com, got: ${AIKIDO_SA}" >&2
  exit 1
fi

echo "==> Enabling read-only GCP APIs for Aikido CSPM on ${PROJECT_ID}..."
gcloud services enable \
  cloudasset.googleapis.com \
  cloudresourcemanager.googleapis.com \
  iam.googleapis.com \
  run.googleapis.com \
  storage.googleapis.com \
  --project="${PROJECT_ID}" \
  --quiet

echo "==> Binding least-privilege read-only roles to ${AIKIDO_SA} on ${PROJECT_ID}..."
for role in roles/viewer roles/iam.securityReviewer roles/cloudasset.viewer; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${AIKIDO_SA}" \
    --role="${role}" \
    --condition=None \
    --quiet >/dev/null
  echo "    bound ${role}"
done

echo "==> Done. Return to https://app.aikido.dev -> Clouds -> Google Cloud and complete verification for ${PROJECT_ID}."
