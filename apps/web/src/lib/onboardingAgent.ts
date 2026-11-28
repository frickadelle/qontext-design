import { getGeminiApiKey } from './gemini';
import type {
  BrandSystemProfile,
  BrandTreeNode,
  OnboardingDiscovery,
  OnboardingTrack,
  TaggedBrandAsset,
  UploadedOnboardingAsset,
} from '../types/brandSystem';
export {
  flattenTreeNodes,
  isAssetInContextScope,
  searchBrandRag,
  serializeBrandToMarkdown,
  serializeBrandToVertexRagJsonl,
  type RagQueryFilters,
  type RagRankedAsset,
} from './onboardingRag';

const MODEL_ID = 'gemini-3.8-flash';
const MAX_INLINE_BYTES = 10 * 1024 * 1024;
const MAX_FILES_API_BYTES = 50 * 1024 * 1024;

const TEXT_EXTENSIONS = new Set([
  'md', 'markdown', 'txt', 'svg', 'css', 'scss', 'json', 'html', 'htm', 'xml', 'ts', 'tsx', 'js', 'jsx', 'yml', 'yaml',
]);

export async function readFileAsOnboardingAsset(file: File): Promise<UploadedOnboardingAsset> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isText =
    TEXT_EXTENSIONS.has(ext) ||
    file.type.startsWith('text/') ||
    file.type === 'image/svg+xml' ||
    file.type === 'application/json';

  if (isText) {
    const textContent = (await file.text()).slice(0, 120_000);
    return {
      id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      mimeType: file.type || (ext === 'svg' ? 'image/svg+xml' : 'text/plain'),
      sizeBytes: file.size,
      kind: 'text',
      textContent,
    };
  }

  if (file.size > MAX_FILES_API_BYTES) {
    throw new Error(
      `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB (exceeds Gemini's 50 MB PDF Files API limit). Compress or upload extracted text + key spreads.`
    );
  }

  const mimeType = file.type || (ext === 'pdf' ? 'application/pdf' : 'application/octet-stream');

  if (file.size > MAX_INLINE_BYTES) {
    return {
      id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      mimeType,
      sizeBytes: file.size,
      kind: 'binary',
      rawFile: file,
    };
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });

  const commaIdx = dataUrl.indexOf(',');
  const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

  return {
    id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    mimeType,
    sizeBytes: file.size,
    kind: 'binary',
    base64Data,
    previewUrl: mimeType.startsWith('image/') ? dataUrl : undefined,
  };
}

const SCHEMA_GUIDE = `Return ONLY valid JSON (no markdown fences) matching this exact TypeScript interface:
{
  "brandName": "string",
  "tagline": "string",
  "completenessScore": 0-100,
  "contextTree": [{
    "id": "node-root",
    "label": "<BrandName> (Master Brand DNA)",
    "path": "/",
    "kind": "root",
    "contextHint": "Global defaults inherited everywhere",
    "children": [{
      "id": "node-...",
      "label": "Company-native domain/surface name (e.g. Customer-Facing Portal, Internal Tooling, Social Media, Brand Film & TV)",
      "path": "/slug-name",
      "kind": "domain",
      "contextHint": "Repo or channel hint (e.g. Repo: finn-web-portal, Channel: TV / CTV)",
      "children": [{
        "id": "node-...",
        "label": "Specific sub-surface (e.g. Landing & Checkout, Instagram 1:1 / 9:16 / 16:9, TV Spot Look & Feel)",
        "path": "/slug-name/sub-slug",
        "kind": "surface",
        "contextHint": "Concise scope hint"
      }]
    }]
  }],
  "intent": {
    "targetAudience": "string",
    "brandValues": ["string"],
    "toneKeywords": ["string"],
    "voiceRules": ["Concrete styling/copy rules e.g. exclamation mark policy, Du/Sie, CTA length"]
  },
  "colors": [{ "name": "string", "role": "string", "hex": "#RRGGBB", "usage": "string" }],
  "typography": [{ "role": "string", "family": "string", "weight": "string", "size": "string", "lineHeight": "string", "sample": "string" }],
  "spacing": [{ "token": "--space-...", "value": "string", "usage": "string" }],
  "gaps": [{ "id": "gap-...", "title": "string", "severity": "high|medium|low", "targetPath": "/path-in-tree", "suggestion": "string" }],
  "subLayers": [{
    "id": "sub-...",
    "name": "string",
    "treePath": "/matching-path-in-contextTree",
    "contextHint": "Repo / app / channel hint",
    "goal": "string",
    "formats": ["e.g. Square 1:1", "Vertical 9:16", "16:9 Broadcast"],
    "inheritedFromMaster": ["string"],
    "overrides": [{ "property": "string", "masterValue": "string", "layerValue": "string", "reason": "string" }],
    "rules": ["string"]
  }],
  "assets": [{
    "id": "asset-...",
    "title": "string",
    "category": "token|component|imagery|voice-rule|layout|motion",
    "treePath": "/matching-path-in-contextTree (use '/' for global rules inherited everywhere)",
    "contextLabel": "Company-native label for this branch (e.g. Customer-Facing Portal · Checkout)",
    "format": "optional format string",
    "tags": ["lowercase retrieval tags"],
    "description": "Rich semantic RAG description so any agent working in this repo/channel retrieves the exact guidance",
    "specCode": "Optional framework-agnostic HTML/CSS snippet that any LLM translates to React/etc.",
    "detectedPattern": "What recurring pattern across uploaded files produced this asset",
    "sourceFile": "filename or source",
    "swatches": ["#RRGGBB"]
  }]
}`;

async function uploadToGeminiFilesApi(file: File, mimeType: string, apiKey: string): Promise<string> {
  const startRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(file.size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ file: { display_name: file.name } }),
    }
  );
  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!startRes.ok || !uploadUrl) {
    throw new Error(`Gemini Files API start failed (${startRes.status})`);
  }
  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(file.size),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: file,
  });
  if (!uploadRes.ok) {
    throw new Error(`Gemini Files API upload failed (${uploadRes.status})`);
  }
  const json = (await uploadRes.json()) as { file?: { uri?: string } };
  if (!json.file?.uri) {
    throw new Error('Gemini Files API did not return a file URI.');
  }
  return json.file.uri;
}

async function buildPartsFromUploads(
  uploads: UploadedOnboardingAsset[],
  apiKey: string
): Promise<Record<string, unknown>[]> {
  const parts: Record<string, unknown>[] = [];
  for (const item of uploads) {
    if (item.kind === 'binary' && item.rawFile) {
      const fileUri = await uploadToGeminiFilesApi(item.rawFile, item.mimeType, apiKey);
      parts.push({ text: `Attached large file via Gemini Files API: ${item.name} (${item.mimeType})` });
      parts.push({ fileData: { mimeType: item.mimeType, fileUri } });
    } else if (item.kind === 'binary' && item.base64Data) {
      parts.push({ text: `Attached visual asset: ${item.name} (${item.mimeType})` });
      parts.push({ inlineData: { mimeType: item.mimeType, data: item.base64Data } });
    } else if (item.kind === 'text' && item.textContent) {
      parts.push({
        text: `Attached file "${item.name}" (${item.mimeType}):\n---\n${item.textContent}\n---`,
      });
    }
  }
  return parts;
}

async function callGeminiStructured(
  systemInstruction: string,
  userParts: Record<string, unknown>[]
): Promise<Record<string, unknown>> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error('NO_API_KEY');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_ID}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: userParts }],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 16384,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 1024 },
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')?.trim() ?? '';
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

function buildFallbackTree(brandName: string, subLayers: BrandSystemProfile['subLayers']): BrandTreeNode[] {
  return [
    {
      id: 'node-root',
      label: `${brandName} (Master Brand DNA)`,
      path: '/',
      kind: 'root',
      contextHint: 'Global defaults inherited everywhere',
      children: subLayers.map((layer, idx) => ({
        id: `node-sub-${idx}`,
        label: layer.name,
        path: layer.treePath || `/${layer.id}`,
        kind: 'domain',
        contextHint: layer.contextHint,
      })),
    },
  ];
}

function normalizeProfile(
  raw: Record<string, unknown>,
  track: OnboardingTrack,
  sourceSummary: string
): BrandSystemProfile {
  const brandName = String(raw.brandName || 'Untitled Brand');
  const intent = (raw.intent as Record<string, unknown> | undefined) ?? {};
  const subLayers = Array.isArray(raw.subLayers)
    ? (raw.subLayers as BrandSystemProfile['subLayers'])
    : [];
  const contextTree =
    Array.isArray(raw.contextTree) && raw.contextTree.length > 0
      ? (raw.contextTree as BrandTreeNode[])
      : buildFallbackTree(brandName, subLayers);

  return {
    id: `brand-${Date.now()}`,
    updatedAt: `Extracted via ${MODEL_ID} · just now`,
    track,
    sourceSummary,
    contextTree,
    master: {
      brandName,
      tagline: String(raw.tagline || 'Adaptive Brand Context Tree synthesized by Qontext Onboarding Agent.'),
      completenessScore: Math.min(100, Math.max(10, Number(raw.completenessScore) || 74)),
      intent: {
        targetAudience: String(intent.targetAudience || 'Not specified yet'),
        brandValues: Array.isArray(intent.brandValues) ? intent.brandValues.map(String) : [],
        toneKeywords: Array.isArray(intent.toneKeywords) ? intent.toneKeywords.map(String) : [],
        voiceRules: Array.isArray(intent.voiceRules) ? intent.voiceRules.map(String) : [],
      },
      colors: Array.isArray(raw.colors) ? (raw.colors as BrandSystemProfile['master']['colors']) : [],
      typography: Array.isArray(raw.typography) ? (raw.typography as BrandSystemProfile['master']['typography']) : [],
      spacing: Array.isArray(raw.spacing) ? (raw.spacing as BrandSystemProfile['master']['spacing']) : [],
      gaps: Array.isArray(raw.gaps) ? (raw.gaps as BrandSystemProfile['master']['gaps']) : [],
    },
    subLayers,
    assets: Array.isArray(raw.assets) ? (raw.assets as TaggedBrandAsset[]) : [],
  };
}

export async function runOnboardingExtraction(params: {
  track: OnboardingTrack;
  brandName: string;
  urls: string;
  intentNotes: string;
  discovery: OnboardingDiscovery;
  uploads: UploadedOnboardingAsset[];
}): Promise<BrandSystemProfile> {
  const systemPrompt = `You are Qontext Design's Onboarding Agent.
Transform uploaded brand PDFs, images, SVGs, CSS/MD files, URLs, and upfront Discovery answers into a COMPANY-ADAPTIVE Brand Context Tree ready for Vertex AI RAG & MCP delivery.

CRITICAL ARCHITECTURE RULES:
1. Do NOT use a rigid "technical vs non-technical" split as the tree root. Instead, generate a dynamic \`contextTree\` reflecting WHERE someone works in this specific company — using the company's own wording extracted from the Discovery answers & design docs (e.g., Customer-Facing Portal / Frontend Repo, Internal Tooling like Sally/BAAM, Social Media / Instagram, Brand Film & TV Commercials, Sales Decks, Docs/CLI).
2. Extract the Master Layer (Root \`/\`): Design Intent (target group, values, tone, copy/styling rules like exclamation-mark policies), exact Hex colors, fonts, spacing/radius.
3. Attach Sub-Layers to exact \`treePath\` nodes inheriting Master DNA and overriding only context-specific differences (e.g. 28px buttons in Internal Tooling vs 48px checkout CTAs; TV commercial color grading & pacing).
4. Cluster recurring patterns across uploaded files into \`detectedPattern\` and flag missing surfaces or contradictions in \`gaps\`.
5. Attach every asset to its exact \`treePath\` (or \`/\` for global voice/styling rules) with rich RAG \`description\`, retrieval \`tags\`, and optional HTML/CSS \`specCode\`.
6. Keep output crisp and well-bounded: max 8 core colors, max 5 typography roles, max 5 subLayers, max 8–10 highest-signal tagged assets (concise descriptions, compact HTML specCode).
${SCHEMA_GUIDE}`;

  const textSummary = [
    `Onboarding track: ${params.track}`,
    params.brandName.trim() ? `Brand name: ${params.brandName.trim()}` : '',
    params.discovery.touchpoints.length > 0
      ? `Company touchpoints / repos / channels (from upfront Discovery):\n- ${params.discovery.touchpoints.join('\n- ')}`
      : '',
    params.discovery.missingSurfaces.trim()
      ? `Missing surfaces to derive / flag: ${params.discovery.missingSurfaces.trim()}`
      : '',
    params.urls.trim() ? `Reference URLs: ${params.urls.trim()}` : '',
    params.intentNotes.trim() ? `Additional design intent & rules:\n${params.intentNotes.trim()}` : '',
    params.uploads.length > 0
      ? `Uploaded files (${params.uploads.length}): ${params.uploads.map((u) => u.name).join(', ')}`
      : 'No files attached — build the Brand Context Tree from the Discovery answers, URLs, and intent brief, flagging missing visual assets as gaps.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error('NO_API_KEY');

  const uploadParts = await buildPartsFromUploads(params.uploads, apiKey);
  const raw = await callGeminiStructured(systemPrompt, [
    { text: textSummary },
    ...uploadParts,
  ]);

  const sourceSummary =
    [
      ...params.uploads.map((u) => u.name),
      ...(params.urls.trim() ? [params.urls.trim()] : []),
      ...(params.discovery.touchpoints.length ? [`${params.discovery.touchpoints.length} touchpoints`] : []),
    ].join(' · ') || 'Discovery Brief';

  return normalizeProfile(raw, params.track, sourceSummary);
}

export async function refineBrandProfileWithGemini(
  current: BrandSystemProfile,
  instruction: string
): Promise<BrandSystemProfile> {
  const systemPrompt = `You are Qontext Design's Onboarding Agent updating an existing company-adaptive BrandSystemProfile.
Apply the user's instruction faithfully: add/rename nodes in \`contextTree\` using the company's own wording, resolve gaps, add sub-layers or tagged assets on matching \`treePath\` nodes, and preserve untouched data.
${SCHEMA_GUIDE}`;

  const raw = await callGeminiStructured(systemPrompt, [
    {
      text: `Current BrandSystemProfile JSON:\n${JSON.stringify(
        {
          ...current.master,
          contextTree: current.contextTree,
          subLayers: current.subLayers,
          assets: current.assets,
        },
        null,
        2
      )}\n\nInstruction to apply:\n${instruction}`,
    },
  ]);

  return normalizeProfile(raw, current.track, current.sourceSummary);
}
