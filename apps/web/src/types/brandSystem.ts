export type OnboardingTrack =
  | 'existing-brand'
  | 'scattered-assets'
  | 'intent-starter';

export type AssetCategory =
  | 'token'
  | 'component'
  | 'imagery'
  | 'voice-rule'
  | 'layout'
  | 'motion';

export interface BrandTreeNode {
  id: string;
  /** Company-native label (e.g. "Customer-Facing Portal", "Brand Film & TV Commercials") */
  label: string;
  /** Hierarchical path used for context scoping & RAG prefix filtering (e.g. "/customer-facing-portal/checkout") */
  path: string;
  kind: 'root' | 'domain' | 'surface';
  /** Repo, app, or channel hint (e.g. "Repo: finn-web-portal", "Channel: TV / CTV") */
  contextHint?: string;
  children?: BrandTreeNode[];
}

export interface OnboardingDiscovery {
  /** Touchpoints / repos / channels selected or entered upfront to shape the Brand Context Tree */
  touchpoints: string[];
  /** Surfaces not yet covered in existing guidelines (e.g. Internal Tooling) */
  missingSurfaces: string;
}

export interface UploadedOnboardingAsset {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'binary' | 'text';
  base64Data?: string;
  /** Retained for large (10–50 MB) files uploaded via Gemini Resumable Files API */
  rawFile?: File;
  previewUrl?: string;
  textContent?: string;
}

export interface BrandColorToken {
  name: string;
  role: string;
  hex: string;
  usage: string;
}

export interface BrandTypographyToken {
  role: string;
  family: string;
  weight: string;
  size: string;
  lineHeight: string;
  sample: string;
}

export interface BrandSpacingToken {
  token: string;
  value: string;
  usage: string;
}

export interface BrandReadinessGap {
  id: string;
  title: string;
  severity: 'high' | 'medium' | 'low';
  targetPath: string;
  suggestion: string;
  resolved?: boolean;
}

export interface BrandVoiceAxis {
  id: 'formality' | 'warmth' | 'seriousness' | 'directness' | string;
  left: string;
  right: string;
  /** 1 (left pole) to 5 (right pole) */
  value: number;
}

export interface BrandVoiceExample {
  context: string;
  say: string;
  avoid: string;
}

export interface BrandChannelVoice {
  /** Short channel-specific tone direction (e.g. "Concise, founder-led, data-backed") */
  tone: string;
  /** Concrete wording & phrasing cues for this channel */
  wording: string[];
  /** Channel-specific anti-patterns to avoid */
  avoid?: string[];
}

export interface BrandVoiceSignals {
  /** Pronoun stance, e.g. "Du (informal)" | "Sie (formal)" | "You-focused" */
  pronoun?: string;
  /** Heading capitalization, e.g. "Sentence case" | "Title Case" */
  headingCase?: string;
  /** Action verbs used on buttons and primary CTAs */
  ctaVerbs?: string[];
  /** Words, punctuation, or visual habits to avoid */
  avoid?: string[];
  /** Bipolar 1–5 voice spectrum ratings (e.g. Formal ↔ Casual) */
  axes?: BrandVoiceAxis[];
  /** Concise on-brand vs off-brand copy pairs */
  examples?: BrandVoiceExample[];
  /** Channel-specific tone & wording adaptations (web, linkedin, instagram, email, slides, tv, internal-app) */
  channelVoice?: Record<string, BrandChannelVoice>;
}

export type BrandToneStatus = 'extracting' | 'ready' | 'failed';
export type BrandToneSource = 'llm' | 'heuristic' | 'manual';

export interface BrandMasterLayer {
  brandName: string;
  tagline: string;
  completenessScore: number;
  intent: {
    targetAudience: string;
    brandValues: string[];
    toneKeywords: string[];
    voiceRules: string[];
    signals?: BrandVoiceSignals;
    /** Lifecycle of asynchronous LLM tone-of-voice extraction (omitted means ready). */
    toneStatus?: BrandToneStatus;
    toneSource?: BrandToneSource;
  };
  colors: BrandColorToken[];
  typography: BrandTypographyToken[];
  spacing: BrandSpacingToken[];
  gaps: BrandReadinessGap[];
}

export interface SubLayerOverride {
  property: string;
  masterValue: string;
  layerValue: string;
  reason: string;
}

export interface BrandConstraints {
  controlHeight?: { min: number; max: number };
  controlRadius?: { min: number; max: number };
}

export interface BrandLogoVerification {
  verifiedBy: 'gemini-vision' | 'heuristic';
  model?: string;
  confidence?: number;
  reason?: string;
  rejectedCount?: number;
}

export interface BrandLogoAsset {
  surface: 'dark' | 'light' | 'unknown';
  svgMarkup?: string;
  imageUrl?: string;
  dataUri?: string;
  sourceUrl?: string;
}

export interface BrandFaviconAsset {
  id: string;
  url: string;
  rel: string;
  sizes?: string;
  mimeType?: string;
  dataUri?: string;
  svgMarkup?: string;
}

export interface BrandIconAsset {
  id: string;
  name: string;
  svgMarkup: string;
  style: 'filled' | 'outlined' | 'mixed';
  colorHex?: string;
  width: number;
  height: number;
}

export interface BrandIconStyleSummary {
  style: 'filled' | 'outlined' | 'mixed';
  dominantColorHex?: string;
  count: number;
  library?: string;
  libraryPackage?: string;
  libraryUrl?: string;
  recyclable?: boolean;
}

export interface BrandQuestion {
  id: string;
  field: 'dark_logo' | 'light_logo' | 'internal_tooling_theme' | 'primary_accent' | 'brand_images';
  question: string;
  reason: string;
  options: { label: string; value: string }[];
  resolvedValue?: string;
}

export interface BrandImageAsset {
  id: string;
  url: string;
  dataUri?: string;
  /** Cloud Storage URI (`gs://<bucket>/brands/<id>/raw/<sha256>.<ext>`) so Firestore stays under 1 MiB. */
  gcsUri?: string;
  /** Original crawled URL, kept for provenance after the image is copied into the asset store. */
  sourceUrl?: string;
  sha256?: string;
  sourceId?: string;
  kind: 'hero' | 'product' | 'background' | 'editorial';
  alt: string;
  width?: number;
  height?: number;
  /** Vision-classified role, so generators can ask for "a lifestyle shot" or "a product shot". */
  role?: BrandPhotoRole;
  /** What is in the photo, e.g. "SUV parked on a forest road". */
  subject?: string;
  description?: string;
  /** Canonical design-system placement tags (e.g. Hero, Product, Editorial, Icon, Favicon, UI, Button, Off-brand). */
  tags?: string[];
  /** Optional user-created custom tags added manually in the Asset Library. */
  customTags?: string[];
  /** Suitability score (1–10) as a visual reference for image/video generation. */
  referenceScore?: number;
  /** Whether this photo is selected as a Golden Reference for its visual style cluster. */
  goldenCandidate?: boolean;
  /** Assigned visual style cluster id (e.g. "editorial-lifestyle", "b2b-fleet"). */
  clusterId?: string;
  /** Existing photo id if this asset is a near-duplicate or same-shoot variant. */
  duplicateOrSimilarTo?: string;
  /** Recurring brand objects/products visible in the image (e.g. "BMW iX", "FINN license plate"). */
  anchorObjects?: string[];
  /** Higgsfield-style reverse-engineered generative prompt to recreate this image's visual aesthetic in any image/video model. */
  referencePrompt?: string;
  /** Camera angle, focal length, lens optics, and medium/sensor aesthetic (e.g. "35mm low-angle commercial daylight"). */
  cameraAndOptics?: string;
  lighting?: string;
  colorMood?: string;
  composition?: string;
  peopleAndPose?: string;
  setting?: string;
  useFor?: string[];
  caution?: string;
  /** Human or automated exclusion from style/generation references. */
  excluded?: boolean;
  /** Explicit curated reference role overriding automated classification (`style` = lighting/mood, `product` = exact object geometry). */
  refRole?: 'style' | 'product';
}

export interface BrandVideoDirectives {
  cameraMotion: string;
  pacing: string;
  transitions: string;
  avoid: string;
}

/** A cohesive visual sub-world (e.g. Editorial Lifestyle vs. Studio Cutout) with curated Golden References. */
export interface BrandPhotoCluster {
  id: string;
  name: string;
  summary: string;
  audience?: 'global' | 'external' | 'internal' | 'content';
  channels?: string[];
  goldenReferenceIds: string[];
  /** Exact product/object anchor references (pick max 1 per generation to avoid blended geometry). */
  productReferenceIds?: string[];
  /** Lighting, color grading, framing, and environment references (pick 2–3 per generation). */
  styleReferenceIds?: string[];
  /** Concrete hex palette swatches defining this cluster's photographic color grading. */
  signaturePalette?: string[];
  /** Camera lens, film/sensor optics, and surface realism specification. */
  mediumAndOptics?: string;
  /** Concrete brand-specific anti-CGI / anti-slop guardrails for generation. */
  antiSlopDonts?: string[];
  lighting: string;
  color: string;
  composition: string;
  people: string;
  settings: string;
  mood: string;
  avoid: string[];
  nanoBananaPrompt: string;
  videoDirectives?: BrandVideoDirectives;
}

export type BrandSourceKind = 'image' | 'pdf' | 'svg' | 'zip' | 'url' | 'note' | 'font' | 'figma' | 'html' | 'office';
export type BrandSourceStatus = 'queued' | 'processing' | 'ready' | 'deduped' | 'failed' | 'error';

export interface BrandFontAsset {
  id: string;
  family: string;
  weight: string;
  style: 'normal' | 'italic';
  format: 'woff2' | 'woff' | 'ttf' | 'otf';
  mediaUrl: string;
  gcsUri?: string;
}

export interface BrandSourceRecord {
  id: string;
  brandId: string;
  name: string;
  kind: BrandSourceKind;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
  gcsUri?: string;
  mediaUrl?: string;
  sourceUrl?: string;
  status: BrandSourceStatus;
  extractedImageCount?: number;
  note?: string;
  error?: string;
  createdAt: string;
}

export type BrandPhotoRole = 'product' | 'lifestyle' | 'people' | 'environment' | 'texture' | 'ui' | 'other';

/** Shared look across a brand's photos; feeds image generators (e.g. Nano Banana) as a style reference. */
export interface BrandPhotoStyle {
  summary: string;
  lighting: string;
  color: string;
  composition: string;
  people: string;
  settings: string;
  mood: string;
  avoid: string[];
  /** Ready-to-prepend prompt prefix for image generation. */
  generationPrompt: string;
  recurringSimilarities?: { pattern: string; evidence: string }[];
  anchorSubjects?: string[];
  videoDirectives?: BrandVideoDirectives;
}

export interface BrandReviewItem {
  id: string;
  brandId: string;
  treePath: string;
  kind: 'escalation' | 'proposal';
  title: string;
  summary: string;
  sourceAgent: string;
  status: 'pending' | 'approved' | 'rejected';
  file?: string;
  violations?: string[];
  proposedRule?: string;
  previewHtml?: string;
  score?: number;
  createdAt: string;
}

export interface BrandSubLayer {
  id: string;
  name: string;
  /** Path inside contextTree where this sub-layer attaches */
  treePath: string;
  /** Repo, app, or channel hint (e.g. "Repo: finn-web-portal", "Channel: TV Spots") */
  contextHint: string;
  goal: string;
  formats?: string[];
  inheritedFromMaster: string[];
  overrides: SubLayerOverride[];
  rules: string[];
  constraints?: BrandConstraints;
}

export interface TaggedBrandAsset {
  id: string;
  title: string;
  category: AssetCategory;
  /** Path inside contextTree ("/" for global inherited rules, or branch path like "/brand-film-tv/look-and-feel") */
  treePath: string;
  /** Human-readable label using the company's own wording */
  contextLabel: string;
  format?: string;
  tags: string[];
  description: string;
  specCode?: string;
  detectedPattern?: string;
  sourceFile?: string;
  swatches?: string[];
}

export interface BrandSystemProfile {
  id: string;
  updatedAt: string;
  track: OnboardingTrack;
  sourceSummary: string;
  sourceUrl?: string;
  /** Dynamic company-adapted Brand Context Tree generated from discovery answers + uploaded docs */
  contextTree: BrandTreeNode[];
  master: BrandMasterLayer;
  subLayers: BrandSubLayer[];
  assets: TaggedBrandAsset[];
  logos?: {
    onDark?: BrandLogoAsset;
    onLight?: BrandLogoAsset;
    mark?: BrandLogoAsset;
    verification?: BrandLogoVerification;
  };
  images?: BrandImageAsset[];
  favicons?: BrandFaviconAsset[];
  icons?: BrandIconAsset[];
  iconStyle?: BrandIconStyleSummary;
  /** Background 5-level deep crawl status after fast initial onboarding scrape. */
  deepCrawlStatus?: 'crawling' | 'ready' | 'failed';
  photoStyle?: BrandPhotoStyle;
  photoClusters?: BrandPhotoCluster[];
  /** Concise visual art-direction guidelines distilled from ingested notes and markdown files. */
  visualGuidelines?: string[];
  /** Allowlisted public HTTPS font stylesheet URLs (Google Fonts, Bunny, Fontshare, Typekit). */
  fontStylesheetUrls?: string[];
  /** User-uploaded font binaries stored in GCS and served via /api/brands/:id/media/:assetId. */
  fontAssets?: BrandFontAsset[];
  questions?: BrandQuestion[];
  constraints?: BrandConstraints;
  designMd?: string;
  dtcgTokens?: Record<string, unknown>;
}
