#!/usr/bin/env node
/**
 * Zero-dependency Firestore REST v1 exporter for portable offline JSON backups.
 *
 * Exports non-secret domain collections (`brands`, `brand_sources`, `brand_reviews`,
 * `brand_assets`) into plain JSON files plus per-brand `.json` and `.DESIGN.md`
 * files so the data remains usable after the hackathon GCP project is torn down.
 *
 * Auth collections (`auth_users`, `auth_api_keys`, `auth_sessions`, `auth_oauth_*`)
 * are intentionally excluded from portable JSON exports; they remain in the
 * GCP-native `firestore/` backup for GCP-to-GCP restores.
 *
 * Usage:
 *   GCP_PROJECT_ID=berlinhack26ber-4372 GCP_ACCESS_TOKEN=... \
 *     node infra/export-firestore-json.mjs <output-dir>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const COLLECTIONS = ["brands", "brand_sources", "brand_reviews", "brand_assets"];

function decodeFirestoreValue(val) {
  if (!val || typeof val !== "object") return null;
  if ("stringValue" in val) return val.stringValue;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("timestampValue" in val) return val.timestampValue;
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    return (val.arrayValue.values ?? []).map(decodeFirestoreValue);
  }
  if ("mapValue" in val) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return val;
}

function decodeDocument(doc) {
  const id = String(doc.name ?? "").split("/").pop() ?? "";
  const decoded = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    decoded[k] = decodeFirestoreValue(v);
  }
  // BrandStore / SourceStore persist full objects inside a stringified `json` field.
  if (typeof decoded.json === "string") {
    try {
      return { _id: id, ...JSON.parse(decoded.json) };
    } catch {
      // Fall through to decoded fields if json is malformed.
    }
  }
  return { _id: id, ...decoded };
}

async function fetchCollection(projectId, token, collection) {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${encodeURIComponent(collection)}`;
  const docs = [];
  let pageToken = "";

  while (true) {
    const url = new URL(baseUrl);
    url.searchParams.set("pageSize", "300");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });

    if (res.status === 404) break;
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Firestore list failed for ${collection}: HTTP ${res.status} ${text.slice(0, 200)}`);
    }

    const body = await res.json();
    for (const doc of body.documents ?? []) {
      docs.push(decodeDocument(doc));
    }

    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }

  return docs;
}

function safeFileSlug(raw) {
  return String(raw || "unknown")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "unknown";
}

async function main() {
  const outDir = process.argv[2];
  const projectId = (process.env.GCP_PROJECT_ID ?? "").trim();
  const token = (process.env.GCP_ACCESS_TOKEN ?? "").trim();

  if (!outDir || !projectId || !token) {
    console.error("Usage: GCP_PROJECT_ID=... GCP_ACCESS_TOKEN=... node infra/export-firestore-json.mjs <out-dir>");
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });
  const summary = {
    projectId,
    exportedAt: new Date().toISOString(),
    collections: {},
    excludedCollections: ["auth_users", "auth_api_keys", "auth_sessions", "auth_oauth_clients"],
  };

  for (const collection of COLLECTIONS) {
    const docs = await fetchCollection(projectId, token, collection);
    summary.collections[collection] = docs.length;
    writeFileSync(join(outDir, `${collection}.json`), `${JSON.stringify(docs, null, 2)}\n`, "utf8");

    if (collection === "brands" && docs.length > 0) {
      const brandsDir = join(outDir, "brands");
      mkdirSync(brandsDir, { recursive: true });
      for (const brand of docs) {
        const slug = safeFileSlug(brand.id ?? brand._id);
        writeFileSync(join(brandsDir, `${slug}.json`), `${JSON.stringify(brand, null, 2)}\n`, "utf8");
        if (typeof brand.designMd === "string" && brand.designMd.trim()) {
          writeFileSync(join(brandsDir, `${slug}.DESIGN.md`), `${brand.designMd.trimEnd()}\n`, "utf8");
        }
      }
    }
  }

  writeFileSync(join(outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.log(
    `Exported portable JSON: ${Object.entries(summary.collections)
      .map(([k, v]) => `${k}=${v}`)
      .join(", ")}`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
