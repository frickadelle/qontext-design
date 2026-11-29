/**
 * Generates a sanitized, drop-in `tokens.css` stylesheet for any BrandSystemProfile:
 * - Allowlisted `@import` rules for public webfont CDNs (Google Fonts, Bunny, Fontshare, Typekit)
 * - `@font-face` declarations for user-uploaded GCS font binaries (.woff2/.woff/.ttf/.otf)
 * - `:root` CSS custom properties for brand palette, typography, and spacing/radii.
 */
import type { BrandFontAsset, BrandSystemProfile } from "../../apps/web/src/types/brandSystem";

export const ALLOWED_FONT_STYLESHEET_HOSTS = new Set([
  "fonts.googleapis.com",
  "fonts.bunny.net",
  "api.fontshare.com",
  "use.typekit.net",
  "rsms.me",
]);

/** Verified free/OSS Google Fonts families so self-hosted next/font sites still render their real font via tokens.css. */
const OSS_GOOGLE_FONTS: Record<string, string> = {
  inter: "Inter",
  intervariable: "Inter",
  "inter variable": "Inter",
  "inter tight": "Inter Tight",
  geist: "Geist",
  "geist sans": "Geist",
  "geist mono": "Geist Mono",
  "plus jakarta sans": "Plus Jakarta Sans",
  "space grotesk": "Space Grotesk",
  "dm sans": "DM Sans",
  montserrat: "Montserrat",
  lato: "Lato",
  roboto: "Roboto",
  poppins: "Poppins",
  fraunces: "Fraunces",
  "ibm plex sans": "IBM Plex Sans",
  "ibm plex mono": "IBM Plex Mono",
  manrope: "Manrope",
  outfit: "Outfit",
  "work sans": "Work Sans",
  worksans: "Work Sans",
  "source sans 3": "Source Sans 3",
  "source sans pro": "Source Sans 3",
  "source code pro": "Source Code Pro",
  sourcecodepro: "Source Code Pro",
  "open sans": "Open Sans",
  nunito: "Nunito",
  "playfair display": "Playfair Display",
  merriweather: "Merriweather",
  oswald: "Oswald",
  raleway: "Raleway",
  rubik: "Rubik",
  barlow: "Barlow",
  sora: "Sora",
  figtree: "Figtree",
  "bricolage grotesque": "Bricolage Grotesque",
  "jetbrains mono": "JetBrains Mono",
  "instrument sans": "Instrument Sans",
  adamina: "Adamina",
  syne: "Syne",
  archivo: "Archivo",
  lora: "Lora",
  "pt sans": "PT Sans",
  "fira sans": "Fira Sans",
  "fira code": "Fira Code",
  "noto sans": "Noto Sans",
};

/** Derives a Google Fonts CSS2 stylesheet URL for detected free OSS fonts not already covered by uploaded assets or explicit sheets. */
export function inferOpenSourceFontStylesheetUrl(profile: BrandSystemProfile): string | null {
  const uploadedFamilies = new Set((profile.fontAssets ?? []).map((f) => f.family.toLowerCase()));
  const existingSheets = (profile.fontStylesheetUrls ?? []).join(" ").toLowerCase();
  const matched: string[] = [];
  const seen = new Set<string>();
  for (const t of profile.master.typography ?? []) {
    const raw = (t.family || "").split(",")[0]?.replace(/["']/g, "").trim().toLowerCase() || "";
    const normalized = raw
      .replace(/\b(?:latin|variable|vf|wghtonly|bolditalic|bold|italic|regular|medium|semibold|light|extralight|black|heavy|webfont|data|woff2?)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    const canonical = OSS_GOOGLE_FONTS[raw] ?? OSS_GOOGLE_FONTS[normalized] ?? OSS_GOOGLE_FONTS[normalized.replace(/\s+/g, "")];
    if (!canonical) continue;
    const key = canonical.toLowerCase();
    if (seen.has(key) || uploadedFamilies.has(key)) continue;
    if (existingSheets.includes(encodeURIComponent(canonical).toLowerCase()) || existingSheets.includes(canonical.replace(/\s+/g, "+").toLowerCase())) {
      continue;
    }
    seen.add(key);
    matched.push(canonical);
    if (matched.length >= 3) break;
  }
  if (matched.length === 0) return null;
  const query = matched
    .map((fam) => `family=${fam.replace(/\s+/g, "+")}:wght@400;500;600;700`)
    .join("&");
  return `https://fonts.googleapis.com/css2?${query}&display=swap`;
}

/** Validates that a font stylesheet URL is strictly HTTPS on an allowlisted webfont host. */
export function isAllowedFontStylesheetUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_FONT_STYLESHEET_HOSTS.has(host)) return false;
    // Block CSS string escape / breakout characters
    if (/["'\\\r\n<>()]/.test(parsed.toString())) return false;
    return true;
  } catch {
    return false;
  }
}

/** Extracts allowlisted public HTTPS webfont stylesheet links from raw webpage HTML. */
export function extractPublicFontStylesheets(html: string, baseUrl: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    try {
      const resolved = new URL(href.replace(/&amp;/gi, "&"), baseUrl).toString();
      if (!isAllowedFontStylesheetUrl(resolved) || seen.has(resolved)) continue;
      seen.add(resolved);
      found.push(resolved);
      if (found.length >= 6) break;
    } catch {
      // Ignore malformed link hrefs.
    }
  }
  return found;
}

function sanitizeCssString(raw: string): string {
  return raw.replace(/["'\\\r\n;{}<>]/g, "").trim().slice(0, 80);
}

function sanitizeCssValue(raw: string): string {
  return raw.replace(/[\r\n;{}<>]/g, "").trim().slice(0, 120);
}

function cssVarSlug(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "token";
}

function cssFormatFor(fmt: BrandFontAsset["format"]): string {
  if (fmt === "woff2") return "woff2";
  if (fmt === "woff") return "woff";
  if (fmt === "ttf") return "truetype";
  return "opentype";
}

function resolveFontSrcUrl(mediaUrl: string, origin?: string): string {
  const cleanOrigin = (origin || "").replace(/\/+$/, "");
  const mediaMatch = mediaUrl.match(/(\/api\/brands\/[^/]+\/media\/[^/?#]+)$/);
  if (mediaMatch && cleanOrigin) return `${cleanOrigin}${mediaMatch[1]}`;
  return mediaUrl;
}

/** Infers `{ family, weight, style }` metadata from an uploaded font filename. */
export function inferFontMetaFromFilename(fileName: string): {
  family: string;
  weight: string;
  style: "normal" | "italic";
} {
  const base = (fileName.split("/").pop() || "BrandFont").replace(/\.[a-z0-9]+$/i, "");
  const lower = base.toLowerCase();
  const style: "normal" | "italic" = /italic|oblique/i.test(lower) ? "italic" : "normal";
  let weight = "400";
  if (/thin|hairline/i.test(lower)) weight = "100";
  else if (/extralight|ultralight/i.test(lower)) weight = "200";
  else if (/light/i.test(lower)) weight = "300";
  else if (/medium/i.test(lower)) weight = "500";
  else if (/semibold|demibold/i.test(lower)) weight = "600";
  else if (/extrabold|ultrabold/i.test(lower)) weight = "800";
  else if (/black|heavy/i.test(lower)) weight = "900";
  else if (/bold/i.test(lower)) weight = "700";

  const family =
    base
      .replace(/[-_]*(?:thin|hairline|extralight|ultralight|light|regular|book|normal|medium|semibold|demibold|extrabold|ultrabold|bold|black|heavy|italic|oblique|variable|vf)(?=[-_A-Z]|$)/gi, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "BrandFont";

  return { family: sanitizeCssString(family) || "BrandFont", weight, style };
}

/** Renders a complete, safe `tokens.css` stylesheet for a BrandSystemProfile. */
export function renderBrandTokensCss(
  profile: BrandSystemProfile,
  opts: { origin?: string } = {}
): string {
  const lines: string[] = [
    `/* ${sanitizeCssString(profile.master.brandName || profile.id)} — Brand Tokens & Fonts (Qontext Design) */`,
  ];

  // 1. Allowlisted external font stylesheets (+ auto-resolved Google Fonts for self-hosted OSS families)
  const sheets = (profile.fontStylesheetUrls ?? []).filter(isAllowedFontStylesheetUrl).slice(0, 6);
  const inferredOssSheet = inferOpenSourceFontStylesheetUrl(profile);
  if (inferredOssSheet && !sheets.includes(inferredOssSheet)) {
    sheets.push(inferredOssSheet);
  }
  for (const href of sheets) {
    lines.push(`@import url("${href}");`);
  }
  if (sheets.length > 0) lines.push("");

  // 2. Uploaded self-hosted GCS font binaries
  for (const font of profile.fontAssets ?? []) {
    const family = sanitizeCssString(font.family);
    const src = sanitizeCssValue(resolveFontSrcUrl(font.mediaUrl, opts.origin));
    if (!family || !src) continue;
    lines.push(
      `@font-face {`,
      `  font-family: "${family}";`,
      `  src: url("${src}") format("${cssFormatFor(font.format)}");`,
      `  font-weight: ${sanitizeCssValue(font.weight || "400")};`,
      `  font-style: ${font.style === "italic" ? "italic" : "normal"};`,
      `  font-display: swap;`,
      `}`,
      ``
    );
  }

  // 3. :root custom properties for colors, typography, and spacing
  const headingFont =
    profile.fontAssets?.[0]?.family || profile.master.typography[0]?.family || "";
  const bodyFont =
    profile.master.typography.find((t) => t.role.toLowerCase().includes("body"))?.family ||
    headingFont;
  const primaryColor =
    profile.master.colors.find((c) => c.role.toLowerCase() === "primary")?.hex ||
    profile.master.colors[0]?.hex;
  const bgColor = profile.master.colors.find((c) => c.role.toLowerCase() === "background")?.hex;
  const fgColor = profile.master.colors.find((c) => c.role.toLowerCase() === "foreground")?.hex;
  const radiusToken = profile.master.spacing.find((s) => /radius/i.test(s.token))?.value;

  lines.push(`:root {`);
  if (primaryColor) lines.push(`  --brand-primary: ${sanitizeCssValue(primaryColor)};`);
  if (bgColor) lines.push(`  --brand-bg: ${sanitizeCssValue(bgColor)};`);
  if (fgColor) lines.push(`  --brand-fg: ${sanitizeCssValue(fgColor)};`);
  const seenColorVars = new Set(["primary", "bg", "fg"]);
  for (const c of profile.master.colors) {
    const key = cssVarSlug(c.name || c.role);
    if (seenColorVars.has(key)) continue;
    seenColorVars.add(key);
    lines.push(`  --brand-${key}: ${sanitizeCssValue(c.hex)};`);
  }
  if (headingFont) {
    lines.push(`  --brand-font-heading: "${sanitizeCssString(headingFont)}", system-ui, sans-serif;`);
  }
  if (bodyFont) {
    lines.push(`  --brand-font-body: "${sanitizeCssString(bodyFont)}", system-ui, sans-serif;`);
  }
  if (radiusToken) {
    lines.push(`  --brand-radius: ${sanitizeCssValue(radiusToken)};`);
  }
  for (const s of profile.master.spacing) {
    const key = cssVarSlug(s.token);
    if (key === "radius") continue;
    lines.push(`  --brand-${key}: ${sanitizeCssValue(s.value)};`);
  }
  lines.push(`}`, ``);

  return lines.join("\n");
}
