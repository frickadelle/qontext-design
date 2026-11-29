export interface ExtractAuthSession {
  bearerToken?: string;
  cookieHeader?: string;
  basicAuth?: string;
}

export interface ExtractRequest {
  url: string;
  maxPages?: number;
  maxDepth?: number;
  includeImageDataUris?: boolean;
  includeDesignMd?: boolean;
  includeDtcg?: boolean;
  includeDarkMode?: boolean;
  /** Optional ephemeral auth headers sent ONLY to the target origin (never persisted or logged). */
  auth?: ExtractAuthSession;
}

export interface FigmaExtractRequest {
  fileUrlOrKey: string;
  brandName?: string;
  includeSvgAssets?: boolean;
}

export interface SocialExtractRequest {
  platform: "instagram";
  handle?: string;
  brandName?: string;
  limit?: number;
}

export interface ControlRange {
  min: number;
  max: number;
}

export interface ExtractedConstraints {
  controlHeight?: ControlRange;
  controlRadius?: ControlRange;
}

export interface WcagSummary {
  totalPairs: number;
  passingAA: number;
  failingAA: number;
}

export type LogoSurface = "dark" | "light" | "unknown";

export interface LogoVerificationSummary {
  verifiedBy: "gemini-vision" | "heuristic";
  model?: string;
  confidence?: number;
  reason?: string;
  rejectedCount?: number;
}

export interface ExtractedLogo {
  id: string;
  kind: "svg" | "image" | "favicon";
  surface: LogoSurface;
  placement: "header" | "footer" | "meta";
  sourceUrl: string;
  pageUrl: string;
  svgMarkup?: string;
  imageUrl?: string;
  dataUri?: string;
  width: number;
  height: number;
  alt?: string;
  backgroundHex?: string;
}

export interface ExtractedColor {
  hex: string;
  role: "background" | "foreground" | "primary" | "secondary" | "accent" | "surface" | "border";
  occurrences: number;
  areaWeight: number;
  sampleUsage: string;
  coveragePct?: number;
}

export interface ExtractedIconSample {
  id: string;
  name: string;
  svgMarkup: string;
  style: "filled" | "outlined" | "mixed";
  colorHex?: string;
  width: number;
  height: number;
}

export interface ExtractedFavicon {
  id: string;
  url: string;
  rel: string;
  sizes?: string;
  mimeType?: string;
  dataUri?: string;
  svgMarkup?: string;
}

export interface IconStyleSummary {
  style: "filled" | "outlined" | "mixed";
  dominantColorHex?: string;
  count: number;
  /** Detected reusable icon library name (e.g. "Google Material Symbols", "Lucide", "Font Awesome"). */
  library?: string;
  /** Installable npm/CDN package identifier for recycling icons from the same library. */
  libraryPackage?: string;
  /** Reference catalog URL for the detected icon library. */
  libraryUrl?: string;
  /** True when icons come from a standard, reusable icon library rather than one-off custom SVGs. */
  recyclable?: boolean;
}

export interface VisualCoverageSummary {
  lightPct: number;
  darkPct: number;
  dominantBrandHex?: string;
  dominantBrandPct?: number;
}

export interface ExtractedTypography {
  role: "display" | "heading" | "body" | "button" | "mono";
  family: string;
  weight: string;
  size: string;
  lineHeight: string;
  letterSpacing: string;
  sample: string;
}

export type ButtonRole =
  | "primary-cta"
  | "secondary"
  | "outlined"
  | "ghost"
  | "nav-action"
  | "text-action"
  | "icon-circle";

export type ButtonPlacement = "hero" | "header" | "nav" | "submenu" | "form" | "main" | "footer";

export type ButtonSize = "sm" | "md" | "lg";

export interface ExtractedButton {
  variant: "primary" | "secondary" | "ghost";
  role?: ButtonRole;
  placement?: ButtonPlacement;
  size?: ButtonSize;
  label: string;
  backgroundHex: string;
  textHex: string;
  borderHex?: string;
  borderRadius: string;
  padding: string;
  fontSize: string;
  fontWeight: string;
  heightPx?: number;
  widthPx?: number;
  hasIcon?: boolean;
  iconOnly?: boolean;
  underlined?: boolean;
  boxShadow?: string;
  count: number;
}

export interface ComponentRadii {
  button?: string;
  input?: string;
  card?: string;
  badge?: string;
  circle?: string;
}

export interface ExtractedComponentSpec {
  kind: "input" | "tab" | "badge";
  heightPx?: number;
  borderRadius?: string;
  backgroundHex?: string;
  textHex?: string;
  borderHex?: string;
  padding?: string;
  fontSize?: string;
  fontWeight?: string;
  count: number;
}

export interface ExtractedPatternComponent {
  id: string;
  name: string;
  description?: string;
  category: "navigation" | "hero" | "card" | "form" | "layout" | "feedback" | "media" | "other";
  variants: string[];
  sourceUrl?: string;
  width?: number;
  height?: number;
}

export interface ExtractedImage {
  id: string;
  url: string;
  dataUri?: string;
  pageUrl: string;
  kind: "hero" | "product" | "background" | "editorial";
  alt: string;
  width: number;
  height: number;
  aboveFold: boolean;
}

export interface ExtractedPageSummary {
  url: string;
  archetype: "landing" | "pricing" | "catalog" | "auth" | "docs" | "company" | "other";
  title: string;
  status: "ok" | "error";
  durationMs: number;
  colorCount: number;
  logoCount: number;
  imageCount: number;
  error?: string;
}

export interface OnboardingQuestion {
  id: string;
  field: "dark_logo" | "light_logo" | "internal_tooling_theme" | "primary_accent" | "brand_images";
  question: string;
  reason: string;
  options: { label: string; value: string }[];
}

export interface BotProtectionInfo {
  detected: boolean;
  provider: "cloudflare" | "akamai" | "vercel" | "bot-protection";
  title?: string;
  url: string;
  reason: string;
}

export interface ExtractedBrandData {
  url: string;
  domain: string;
  brandName: string;
  tagline: string;
  extractedAt: string;
  durationMs: number;
  pagesCrawled: ExtractedPageSummary[];
  logos: {
    onDark?: ExtractedLogo;
    onLight?: ExtractedLogo;
    mark?: ExtractedLogo;
    all: ExtractedLogo[];
    verification?: LogoVerificationSummary;
  };
  colors: ExtractedColor[];
  typography: ExtractedTypography[];
  buttons: ExtractedButton[];
  spacing: {
    baseUnitPx: number;
    borderRadii: string[];
  };
  images: ExtractedImage[];
  favicons?: ExtractedFavicon[];
  confidence: number;
  questions: OnboardingQuestion[];
  extractorEngine?: "dembrandt+playwright" | "playwright" | "figma" | "tokens-json" | "instagram-graph";
  designMd?: string;
  dtcgTokens?: Record<string, unknown>;
  constraints?: ExtractedConstraints;
  frameworks?: string[];
  wcag?: WcagSummary;
  darkModeColors?: ExtractedColor[];
  icons?: ExtractedIconSample[];
  iconStyle?: IconStyleSummary;
  visualCoverage?: VisualCoverageSummary;
  componentRadii?: ComponentRadii;
  components?: ExtractedComponentSpec[];
  patternComponents?: ExtractedPatternComponent[];
  cssVariables?: Record<string, string>;
  /** Public HTTPS webfont stylesheet URLs (Google Fonts, Bunny, Fontshare, Typekit) captured on crawl. */
  fontStylesheetUrls?: string[];
  /** Set when the target website served a bot-protection or WAF challenge page to the cloud crawler. */
  blockedByBotProtection?: BotProtectionInfo;
}
