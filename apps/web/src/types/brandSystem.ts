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

export interface BrandMasterLayer {
  brandName: string;
  tagline: string;
  completenessScore: number;
  intent: {
    targetAudience: string;
    brandValues: string[];
    toneKeywords: string[];
    voiceRules: string[];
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
  /** Dynamic company-adapted Brand Context Tree generated from discovery answers + uploaded docs */
  contextTree: BrandTreeNode[];
  master: BrandMasterLayer;
  subLayers: BrandSubLayer[];
  assets: TaggedBrandAsset[];
}
