import type { ButtonPlacement } from "@qontext/schema";
import type { CandidateLink } from "./archetypes";

export interface RawColorSample {
  cssColor: string;
  usage: "background" | "text" | "border" | "button-bg";
  area: number;
}

export interface RawLogoSample {
  kind: "svg" | "image" | "favicon";
  placement: "header" | "footer" | "meta";
  svgMarkup?: string;
  imageUrl?: string;
  alt?: string;
  width: number;
  height: number;
  bgCss: string;
  score: number;
}

export interface RawTypographySample {
  role: "display" | "heading" | "body" | "button" | "mono";
  family: string;
  weight: string;
  size: string;
  lineHeight: string;
  letterSpacing: string;
  sample: string;
}

export interface RawButtonSample {
  label: string;
  bgCss: string;
  textCss: string;
  borderCss: string;
  borderRadius: string;
  padding: string;
  fontSize: string;
  fontWeight: string;
  placement?: ButtonPlacement;
  heightPx?: number;
  widthPx?: number;
  hasIcon?: boolean;
  iconOnly?: boolean;
  underlined?: boolean;
  boxShadow?: string;
}

export interface RawComponentSample {
  kind: "input" | "tab" | "badge";
  heightPx?: number;
  borderRadius?: string;
  bgCss?: string;
  textCss?: string;
  borderCss?: string;
  padding?: string;
  fontSize?: string;
  fontWeight?: string;
}

export interface RawImageSample {
  url: string;
  kind: "hero" | "product" | "background" | "editorial";
  alt: string;
  width: number;
  height: number;
  area: number;
  aboveFold: boolean;
}

export interface RawIconSample {
  name: string;
  svgMarkup: string;
  style: "filled" | "outlined" | "mixed";
  colorCss: string;
  width: number;
  height: number;
  className?: string;
}

export interface RawFaviconSample {
  url: string;
  rel: string;
  sizes?: string;
  mimeType?: string;
}

export interface RawPageExtraction {
  url: string;
  title: string;
  siteName?: string;
  description: string;
  links: CandidateLink[];
  colors: RawColorSample[];
  logos: RawLogoSample[];
  typography: RawTypographySample[];
  buttons: RawButtonSample[];
  radii: string[];
  images: RawImageSample[];
  favicons?: RawFaviconSample[];
  icons?: RawIconSample[];
  iconLibraryHints?: string[];
  components?: RawComponentSample[];
  cardRadii?: string[];
  cssVariables?: Record<string, string>;
  fontStylesheetUrls?: string[];
}

/**
 * Self-contained browser evaluation function passed to Playwright's `page.evaluate`.
 * Uses zero external imports so it serializes cleanly into Chromium.
 */
export function evaluatePageDom(): RawPageExtraction {
  const vw = window.innerWidth || 1440;
  const vh = window.innerHeight || 900;

  function isVisible(el: Element): boolean {
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }

  function getComposedParent(el: Element | null): Element | null {
    if (!el) return null;
    if (el.parentElement) return el.parentElement;
    const root = typeof el.getRootNode === "function" ? el.getRootNode() : null;
    if (root && typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot) {
      return root.host;
    }
    return null;
  }

  function closestComposed(el: Element | null, selector: string): Element | null {
    let cur: Element | null = el;
    while (cur) {
      if (typeof cur.matches === "function" && cur.matches(selector)) return cur;
      cur = getComposedParent(cur);
    }
    return null;
  }

  function queryAllDeep(root: Document | ShadowRoot | Element, selector: string, maxDepth = 4): Element[] {
    const out: Element[] = [];
    const seen = new Set<Element>();
    const visit = (node: Document | ShadowRoot | Element, depth: number) => {
      for (const match of node.querySelectorAll(selector)) {
        if (!seen.has(match)) {
          seen.add(match);
          out.push(match);
        }
      }
      if (depth >= maxDepth) return;
      for (const el of node.querySelectorAll("*")) {
        if (el.shadowRoot) {
          visit(el.shadowRoot, depth + 1);
        }
      }
    };
    visit(root, 0);
    return out;
  }

  function findOpaqueBg(el: Element | null): string {
    let cur: Element | null = el;
    while (cur && cur !== document.documentElement) {
      const bg = getComputedStyle(cur).backgroundColor;
      if (bg && bg !== "transparent" && !bg.endsWith(", 0)") && !bg.endsWith("/ 0)")) {
        return bg;
      }
      cur = getComposedParent(cur);
    }
    return getComputedStyle(document.body).backgroundColor || "rgb(255, 255, 255)";
  }

  // 1. Links for Layer-2 archetype triage
  const links: CandidateLink[] = [];
  const seenHref = new Set<string>();
  for (const a of document.querySelectorAll("a[href]")) {
    const href = (a as HTMLAnchorElement).href;
    if (!href || seenHref.has(href)) continue;
    seenHref.add(href);
    const text = (a.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80);
    links.push({ href, text });
    if (links.length >= 200) break;
  }

  // 2. Logos (Header, Nav, Footer, Top-of-page Home-Links, Meta Favicon)
  const logos: RawLogoSample[] = [];
  const seenLogoKeys = new Set<string>();
  const hostLabels = location.hostname
    .replace(/^www\./i, "")
    .split(".")
    .map((p) => p.replace(/[^a-z0-9]+/gi, "").toLowerCase())
    .filter((p) => p.length >= 3 && !/^(com|net|org|edu|gov|io|de|uk|co|app|dev)$/.test(p));
  const siteStem = hostLabels[hostLabels.length - 1] || hostLabels[0] || "";
  const siteStems = Array.from(new Set(hostLabels));

  function isHomeAnchor(anchor: HTMLAnchorElement | null): boolean {
    if (!anchor) return false;
    try {
      const u = new URL(anchor.href, location.href);
      if (u.origin !== location.origin) return false;
      const curPath = location.pathname.replace(/\/+$/, "");
      const targetPath = u.pathname.replace(/\/+$/, "");
      return (
        targetPath === "" ||
        targetPath === "/home" ||
        targetPath === curPath ||
        /^\/[a-z]{2}([-_][a-z]{2})?(?:\/(?:home|homepage|start|index)(?:\.html)?)?$/i.test(targetPath)
      );
    } catch {
      return false;
    }
  }

  function isLikelyThirdPartyBrandAlt(altRaw: string): boolean {
    if (!altRaw || !siteStem) return false;
    const cleaned = altRaw
      .replace(/\b(logos?|logotypes?|wordmarks?|icons?|brands?|marks?|auto\s*abo|home|homepage|startseite)\b/gi, " ")
      .replace(/[^a-z0-9]+/gi, "")
      .toLowerCase();
    if (cleaned.length < 2) return false;
    if (cleaned.includes(siteStem) || siteStem.includes(cleaned)) return false;
    // Alt explicitly mentions "logo" / "brand" / car maker for another brand (e.g. "BMW Auto Abo Logo")
    return /\b(logo|brand|mark)\b/i.test(altRaw);
  }

  function isGenericUiIcon(el: Element, rect: DOMRect, inHomeLink: boolean, attrBlob: string): boolean {
    const hasOwnBrandSignal =
      siteStems.some((stem) => attrBlob.includes(stem)) ||
      /(?:^|[^a-z])(logo|wordmark|brandmark|logotype|crest)(?:[^a-z]|$)/i.test(attrBlob) ||
      /logo\.(?:svg|png|webp|jpe?g)\b/i.test(attrBlob);
    if (hasOwnBrandSignal) return false;
    const longEdge = Math.max(rect.width, rect.height);
    const shortEdge = Math.max(1, Math.min(rect.width, rect.height));
    const aspect = longEdge / shortEdge;
    if (el.tagName.toLowerCase() === "svg") {
      const vb = (el.getAttribute("viewBox") || "").trim();
      const shapeCount = el.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, text").length;
      if (shapeCount === 0 && !el.querySelector("use, image")) return true;
      if (/^0\s+0\s+(16|18|20|24)\s+(16|18|20|24)$/.test(vb) && longEdge <= 28) {
        return true;
      }
      // Even inside a home link, reject tiny square 1-2 path navigation icons (e.g. back-to-home arrow)
      if (longEdge <= 28 && aspect <= 1.35 && shapeCount <= 2) {
        return true;
      }
    }
    if (inHomeLink) return false;
    if (longEdge < 32) return true;
    return false;
  }

  function cloneStandaloneSvg(el: Element, rect: DOMRect): string | null {
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    if (!clone.getAttribute("viewBox")) {
      clone.setAttribute("viewBox", `0 0 ${Math.round(rect.width)} ${Math.round(rect.height)}`);
    }
    clone.setAttribute("width", String(Math.round(rect.width)));
    clone.setAttribute("height", String(Math.round(rect.height)));

    // Resolve computed paint on shapes BEFORE removing classes so CSS classes and var(--...) survive standalone rendering
    const origColor = getComputedStyle(el).color;
    if (origColor) {
      clone.setAttribute("style", `color:${origColor}`);
    }
    const origNodes = el.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, g");
    const cloneNodes = clone.querySelectorAll("path, rect, circle, ellipse, polygon, polyline, g");
    for (let i = 0; i < origNodes.length && i < cloneNodes.length; i++) {
      const origNode = origNodes[i];
      const cloneNode = cloneNodes[i];
      if (!origNode || !cloneNode) continue;
      const inDefs = Boolean(origNode.closest("defs, clipPath, mask"));
      if (inDefs) continue;
      const cs = getComputedStyle(origNode);
      const rawFill = cloneNode.getAttribute("fill") || "";
      if (rawFill.includes("var(") || (!rawFill && cs.fill && cs.fill !== "none" && !cs.fill.startsWith("url("))) {
        if (cs.fill && cs.fill !== "none" && !cs.fill.startsWith("url(")) {
          cloneNode.setAttribute("fill", cs.fill);
        }
      }
      const rawStroke = cloneNode.getAttribute("stroke") || "";
      if (rawStroke.includes("var(") && cs.stroke && cs.stroke !== "none") {
        cloneNode.setAttribute("stroke", cs.stroke);
      }
      cloneNode.removeAttribute("class");
    }

    // Inline external <use href="#..."> symbols into local <defs>
    const uses = clone.querySelectorAll("use");
    if (uses.length > 0) {
      let defs = clone.querySelector("defs");
      for (const useEl of uses) {
        const ref = useEl.getAttribute("href") || useEl.getAttribute("xlink:href") || "";
        if (!ref.startsWith("#")) continue;
        const refId = ref.slice(1);
        if (!refId || clone.querySelector(`#${CSS.escape(refId)}`)) continue;
        const target = document.getElementById(refId);
        if (!target) continue;
        if (!defs) {
          defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
          clone.insertBefore(defs, clone.firstChild);
        }
        defs.appendChild(target.cloneNode(true));
      }
    }

    clone.removeAttribute("class");
    const markup = clone.outerHTML;
    return markup.length <= 45_000 ? markup : null;
  }

  const NON_BRAND_LOGO_RE =
    /(?:^|[^a-z0-9])(?:tuv|tuev|tüv|vda|vak|emas|xing|visa|flags?|payback|dhl|dpd|hermes|gls|amex|sepa|sofort|giropay|compliance|gdpr|hipaa|soc[-_]?2)(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])(?:iso[-_]|din[-_]|cert(?:if|ified|s|[-_]|$)|awards?(?:[^a-z]|$)|partners?(?:[^a-z]|$)|social(?:[-_]|[^a-z]|icon|media|link))|app[-_]?store|store[-_]?badges?|play[-_]?store|download[-_]?on|security[-_]?badge|zertifikat|siegel|trustpilot|trusted[-_\s]?shops?|kununu|ecovadis|klima|3p[-_]?score|facebook|instagram|linkedin|youtube|twitter|tiktok|pinterest|whatsapp|cookie|mastercard|paypal|apple[-_]?pay|google[-_]?play/gi;

  function isNonBrandLogoBlob(blob: string): boolean {
    if (!blob) return false;
    const re = new RegExp(NON_BRAND_LOGO_RE.source, "gi");
    for (const m of blob.matchAll(re)) {
      const token = m[0].replace(/[^a-z0-9ü]+/gi, "").toLowerCase();
      if (!token) continue;
      const isOwnBrand = siteStems.some((stem) => stem === token || (stem.length >= 4 && token.includes(stem)));
      if (!isOwnBrand) return true;
    }
    return false;
  }

  function scoreLogoElement(el: Element, placement: "header" | "footer", isFirstInRegion: boolean, rect: DOMRect): number {
    const anchor = closestComposed(el, "a") as HTMLAnchorElement | null;
    const inHomeLink = isHomeAnchor(anchor);
    const parentEl = getComposedParent(el);
    const listContainer = closestComposed(el, "ul, ol");
    const rootNode = typeof el.getRootNode === "function" ? el.getRootNode() : null;
    const shadowHost =
      rootNode && typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot
        ? rootNode.host
        : null;
    const altText =
      el.getAttribute("alt") ||
      el.getAttribute("aria-label") ||
      shadowHost?.getAttribute("aria-label") ||
      anchor?.getAttribute("aria-label") ||
      "";
    const imgSrc = el.tagName.toLowerCase() === "img" ? ((el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src || "") : "";
    let imgPath = imgSrc;
    if (imgSrc) {
      try {
        const parsedImg = new URL(imgSrc, location.href);
        imgPath = `${parsedImg.pathname}${parsedImg.search}`;
      } catch {
        imgPath = imgSrc;
      }
    }
    const attrBlob = [
      altText,
      el.getAttribute("title"),
      el.getAttribute("class"),
      el.getAttribute("id"),
      el.getAttribute("data-testid"),
      el.getAttribute("data-slot"),
      parentEl?.getAttribute("class"),
      parentEl?.getAttribute("id"),
      listContainer?.getAttribute("class"),
      shadowHost?.tagName,
      shadowHost?.getAttribute("class"),
      shadowHost?.getAttribute("id"),
      anchor?.getAttribute("class"),
      anchor?.getAttribute("data-testid"),
      imgPath,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    // Hard-reject social, certification, award, partner, payment, and flag assets
    if (isNonBrandLogoBlob(attrBlob)) return -100;
    if (!inHomeLink && isLikelyThirdPartyBrandAlt(altText)) return -100;
    if (isGenericUiIcon(el, rect, inHomeLink, attrBlob)) return -100;

    const matchesSiteStem = siteStems.some((stem) => attrBlob.includes(stem));

    // Strict footer rule: accept ONLY if inside a home link OR matching siteStems;
    // reject multi-item footer logo/badge lists unless explicitly matching the brand stem.
    if (placement === "footer") {
      if (listContainer) {
        const listClass = (listContainer.getAttribute("class") || "").toLowerCase();
        const listMediaCount = listContainer.querySelectorAll("img, svg").length;
        const isMultiLogoList =
          listMediaCount >= 3 || /(?:logo[-_]?list|partner|cert|social|award|badge|trust)/i.test(listClass);
        if (isMultiLogoList && !matchesSiteStem) return -100;
      }
      if (!inHomeLink && !matchesSiteStem) return -100;
    }

    const isSvgSource = el.tagName.toLowerCase() === "svg" || /\.svg(?:[?#]|$)/i.test(imgSrc);
    let s = placement === "header" ? 35 : 15;
    if (inHomeLink) s += 45;
    if (isFirstInRegion && placement === "header" && (inHomeLink || rect.width >= 40)) s += 20;
    if (matchesSiteStem) s += 30;
    if (/(?:^|[^a-z])(logo|brand|wordmark|logotype|crest|home)(?:[^a-z]|$)/i.test(attrBlob)) s += 20;
    if (/(?:^|[/_-])logo(?:[._-][^/]*)?\.(?:svg|png|webp|jpe?g)(?:\?|$)/i.test(attrBlob)) s += 25;
    if (isSvgSource) s += 15;
    return s;
  }

  // Structured JSON-LD Organization.logo / Publisher.logo (high-trust canonical candidate)
  const orgTypeRe =
    /^(organization|corporation|localbusiness|brand|onlinebusiness|store|airline|automotivebusiness|newsmediaorganization|ngo|educationalorganization|governmentorganization|performinggroup|sportsorganization)$/i;
  const hasOrgType = (t: unknown): boolean =>
    typeof t === "string"
      ? orgTypeRe.test(t.trim())
      : Array.isArray(t) && t.some((x) => typeof x === "string" && orgTypeRe.test(x.trim()));
  const collectJsonLdLogoUrls = (field: unknown): Array<{ url: string; width: number; height: number; caption?: string }> => {
    if (!field) return [];
    if (typeof field === "string") {
      try {
        const u = new URL(field.trim(), location.href);
        if (u.protocol === "http:" || u.protocol === "https:") return [{ url: u.toString(), width: 160, height: 48 }];
      } catch {
        return [];
      }
      return [];
    }
    if (Array.isArray(field)) return field.flatMap(collectJsonLdLogoUrls);
    if (typeof field === "object") {
      const o = field as Record<string, unknown>;
      const rawUrl =
        typeof o.url === "string"
          ? o.url
          : typeof o.contentUrl === "string"
            ? o.contentUrl
            : typeof o["@id"] === "string" && /\.(?:svg|png|jpe?g|webp)(?:[?#]|$)/i.test(o["@id"])
              ? o["@id"]
              : "";
      if (!rawUrl) return [];
      try {
        const u = new URL(rawUrl.trim(), location.href);
        if (u.protocol !== "http:" && u.protocol !== "https:") return [];
        const w = Number(o.width);
        const h = Number(o.height);
        return [
          {
            url: u.toString(),
            width: Number.isFinite(w) && w >= 16 && w <= 600 ? Math.round(w) : 160,
            height: Number.isFinite(h) && h >= 12 && h <= 300 ? Math.round(h) : 48,
            caption: typeof o.caption === "string" ? o.caption : undefined,
          },
        ];
      } catch {
        return [];
      }
    }
    return [];
  };
  const visitJsonLd = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 6) return;
    if (Array.isArray(node)) {
      for (const item of node) visitJsonLd(item, depth + 1);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (Array.isArray(obj["@graph"])) visitJsonLd(obj["@graph"], depth + 1);
    const pushLdLogo = (logoField: unknown, orgName: string) => {
      const entries = collectJsonLdLogoUrls(logoField).sort(
        (a, b) => Number(/\.svg(?:[?#]|$)/i.test(b.url)) - Number(/\.svg(?:[?#]|$)/i.test(a.url))
      );
      for (const entry of entries) {
        const alt = (entry.caption || orgName || siteStem || "").trim();
        let entryPath = entry.url;
        try {
          const parsedEntry = new URL(entry.url);
          entryPath = `${parsedEntry.pathname}${parsedEntry.search}`;
        } catch {
          entryPath = entry.url;
        }
        const blob = `${entryPath} ${alt}`.toLowerCase();
        if (isNonBrandLogoBlob(blob) || isLikelyThirdPartyBrandAlt(alt)) continue;
        const key = `img:header:${entry.url}:jsonld`;
        if (seenLogoKeys.has(key)) continue;
        seenLogoKeys.add(key);
        let ldScore = 95;
        if (/\.svg(?:[?#]|$)/i.test(entry.url)) ldScore += 15;
        try {
          if (new URL(entry.url).origin === location.origin || siteStems.some((s) => blob.includes(s))) {
            ldScore += 15;
          }
        } catch {
          // ignore
        }
        logos.push({
          kind: "image",
          placement: "header",
          imageUrl: entry.url,
          alt,
          width: entry.width,
          height: entry.height,
          bgCss: "transparent",
          score: ldScore,
        });
      }
    };
    const orgName = typeof obj.name === "string" ? obj.name : "";
    if (obj.logo && hasOrgType(obj["@type"])) pushLdLogo(obj.logo, orgName);
    if (obj.publisher && typeof obj.publisher === "object") {
      const pub = obj.publisher as Record<string, unknown>;
      if (pub.logo) pushLdLogo(pub.logo, typeof pub.name === "string" ? pub.name : orgName);
      visitJsonLd(pub, depth + 1);
    }
  };
  for (const script of document.querySelectorAll("script[type='application/ld+json']")) {
    const rawJson = script.textContent || "";
    if (!rawJson.trim()) continue;
    try {
      visitJsonLd(JSON.parse(rawJson), 0);
    } catch {
      // Ignore malformed JSON-LD script blocks
    }
  }

  const regions: { root: Element; placement: "header" | "footer" }[] = [];
  for (const h of queryAllDeep(document, "header, nav, [role='banner']")) {
    regions.push({ root: h, placement: "header" });
  }
  for (const f of queryAllDeep(document, "footer, [role='contentinfo']")) {
    regions.push({ root: f, placement: "footer" });
  }
  // Fallback for sites without semantic <header>/<nav>: top-of-page home links & header containers
  for (const a of queryAllDeep(document, "a[href]")) {
    if (!isHomeAnchor(a as HTMLAnchorElement)) continue;
    const r = a.getBoundingClientRect();
    if (r.top < 220 && r.width > 12 && r.height > 12 && !closestComposed(a, "header, nav, [role='banner']")) {
      regions.push({ root: a, placement: "header" });
    }
  }
  if (regions.filter((r) => r.placement === "header").length === 0) {
    for (const el of document.querySelectorAll("[class*='header' i], [id*='header' i], [data-testid*='header' i]")) {
      const r = el.getBoundingClientRect();
      if (r.top < 160 && r.height > 24 && r.height <= 220 && r.width >= vw * 0.5) {
        regions.push({ root: el, placement: "header" });
        if (regions.length >= 4) break;
      }
    }
  }

  for (const { root, placement } of regions) {
    let regionIdx = 0;
    for (const el of queryAllDeep(root, "svg, img")) {
      if (!isVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 16 || rect.height < 12 || rect.width > 420 || rect.height > 180) continue;
      const isFirst = regionIdx === 0;
      regionIdx++;
      const score = scoreLogoElement(el, placement, isFirst, rect);
      const minScore = placement === "header" && rect.width >= 32 && rect.height >= 14 ? 30 : 45;
      if (score < minScore) continue;

      const bgCss = findOpaqueBg(getComposedParent(el));
      if (el.tagName.toLowerCase() === "svg") {
        const markup = cloneStandaloneSvg(el, rect);
        if (!markup) continue;
        const key = `svg:${placement}:${markup.slice(0, 120)}:${bgCss}`;
        if (seenLogoKeys.has(key)) continue;
        seenLogoKeys.add(key);
        logos.push({
          kind: "svg",
          placement,
          svgMarkup: markup,
          alt: el.getAttribute("aria-label") || el.closest("a")?.getAttribute("aria-label") || "",
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          bgCss,
          score,
        });
      } else {
        const img = el as HTMLImageElement;
        const src = img.currentSrc || img.src;
        if (!src || src.startsWith("data:image/gif")) continue;
        const key = `img:${placement}:${src}:${bgCss}`;
        if (seenLogoKeys.has(key)) continue;
        seenLogoKeys.add(key);
        logos.push({
          kind: "image",
          placement,
          imageUrl: src,
          alt: img.alt || "",
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          bgCss,
          score,
        });
      }
    }

    // CSS background-image logos inside header regions (e.g. <a class="logo" style="background-image:url(...)">)
    if (placement === "header") {
      for (const el of queryAllDeep(root, "a, span, div")) {
        if (!isVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 28 || rect.height < 14 || rect.width > 360 || rect.height > 120) continue;
        const bgImg = getComputedStyle(el).backgroundImage;
        if (!bgImg || !bgImg.includes("url(")) continue;
        const m = bgImg.match(/url\(["']?(https?:\/\/[^"')]+)["']?\)/i);
        if (!m?.[1]) continue;
        const src = m[1];
        const isSvgUrl = /\.svg(?:[?#]|$)/i.test(src);
        const anchor = (el.tagName === "A" ? el : closestComposed(el, "a")) as HTMLAnchorElement | null;
        const inHomeLink = isHomeAnchor(anchor);
        const blob = `${src} ${el.getAttribute("class") || ""} ${el.getAttribute("aria-label") || ""} ${anchor?.getAttribute("aria-label") || ""}`.toLowerCase();
        if (isNonBrandLogoBlob(blob)) continue;
        const hasSignal =
          inHomeLink ||
          siteStems.some((s) => blob.includes(s)) ||
          /(?:^|[^a-z])logo(?:[^a-z]|$)/i.test(blob);
        if (!hasSignal || (!isSvgUrl && !/\.(?:png|webp)(?:[?#]|$)/i.test(src))) continue;
        const bgCss = findOpaqueBg(getComposedParent(el));
        const key = `img:header:${src}:${bgCss}`;
        if (seenLogoKeys.has(key)) continue;
        seenLogoKeys.add(key);
        logos.push({
          kind: "image",
          placement: "header",
          imageUrl: src,
          alt: el.getAttribute("aria-label") || anchor?.getAttribute("aria-label") || "",
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          bgCss,
          score: (inHomeLink ? 95 : 70) + (isSvgUrl ? 20 : 0),
        });
      }
    }
  }

  // Favicons & app icons (collect ALL icon/touch/mask/tile links + favicon fallback for logo mark)
  const favicons: RawFaviconSample[] = [];
  const seenFaviconUrl = new Set<string>();
  const addFavicon = (rawHref: string | null | undefined, rel: string, sizes?: string, mimeType?: string) => {
    const trimmed = (rawHref || "").trim();
    if (!trimmed || trimmed.startsWith("data:image/gif")) return;
    let resolved = trimmed;
    if (!trimmed.startsWith("data:")) {
      try {
        const u = new URL(trimmed, location.href);
        if (u.protocol !== "http:" && u.protocol !== "https:") return;
        resolved = u.toString();
      } catch {
        return;
      }
    }
    if (seenFaviconUrl.has(resolved) || favicons.length >= 12) return;
    seenFaviconUrl.add(resolved);
    favicons.push({
      url: resolved,
      rel: rel || "icon",
      ...(sizes ? { sizes } : {}),
      ...(mimeType ? { mimeType } : {}),
    });
  };

  for (const link of document.querySelectorAll(
    "link[rel~='icon'][href], link[rel='apple-touch-icon'][href], link[rel='apple-touch-icon-precomposed'][href], link[rel='mask-icon'][href]"
  )) {
    const el = link as HTMLLinkElement;
    addFavicon(
      el.getAttribute("href"),
      (el.getAttribute("rel") || "icon").trim().toLowerCase(),
      (el.getAttribute("sizes") || "").trim() || undefined,
      (el.getAttribute("type") || "").trim() || undefined
    );
  }
  const tileMeta = document.querySelector("meta[name='msapplication-TileImage']")?.getAttribute("content");
  if (tileMeta) addFavicon(tileMeta, "msapplication-tile", "144x144");
  if (favicons.length === 0) {
    addFavicon("/favicon.ico", "icon");
  }

  const iconEl =
    document.querySelector("link[rel='icon'][type='image/svg+xml']") ||
    document.querySelector("link[rel='apple-touch-icon']") ||
    document.querySelector("link[rel~='icon']");
  if (iconEl) {
    const href = (iconEl as HTMLLinkElement).href;
    if (href) {
      logos.push({
        kind: "favicon",
        placement: "meta",
        imageUrl: href,
        alt: "Site icon",
        width: 32,
        height: 32,
        bgCss: "rgb(255, 255, 255)",
        score: 15,
      });
    }
  }

  // 3. Computed Colors (weighted by visible area)
  const colors: RawColorSample[] = [];
  const bodyBg = getComputedStyle(document.body).backgroundColor;
  const bodyFg = getComputedStyle(document.body).color;
  if (bodyBg) colors.push({ cssColor: bodyBg, usage: "background", area: vw * vh });
  if (bodyFg) colors.push({ cssColor: bodyFg, usage: "text", area: vw * vh * 0.4 });

  const colorNodes = document.querySelectorAll("header, nav, main, section, footer, article, button, a, h1, h2, h3, p, input");
  let sampled = 0;
  for (const el of colorNodes) {
    if (sampled >= 260) break;
    if (!isVisible(el)) continue;
    sampled++;
    const rect = el.getBoundingClientRect();
    const area = Math.min(rect.width * rect.height, vw * vh);
    const st = getComputedStyle(el);
    const cls = typeof el.className === "string" ? el.className : "";
    const isBtn =
      el.tagName === "BUTTON" ||
      el.getAttribute("role") === "button" ||
      (el.tagName === "A" && /(?:^|[\s_-])(?:btn|button|cta)(?:$|[\s_-])/i.test(cls));
    if (st.backgroundColor && st.backgroundColor !== "transparent" && !st.backgroundColor.endsWith(", 0)")) {
      colors.push({ cssColor: st.backgroundColor, usage: isBtn ? "button-bg" : "background", area });
    }
    if (st.color) {
      colors.push({ cssColor: st.color, usage: "text", area: Math.min(area, 20000) });
    }
    if (st.borderTopWidth !== "0px" && st.borderTopColor && !st.borderTopColor.endsWith(", 0)")) {
      colors.push({ cssColor: st.borderTopColor, usage: "border", area: rect.width * 2 });
    }
  }

  // 4. Typography (skip icon fonts & hashed webfont placeholders)
  const ICON_OR_HASH_FONT_RE =
    /(?:^|[\s._-])(?:icons?|icomoon|fontawesome|font\s*awesome|material\s*(?:icons?|symbols)|glyphicons|bootstrap-icons|lucide|feather|remixicon|tabler|heroicons?|phosphor|slick|swiper|dashicons|geistnumbers)(?:$|[\s._-])|^[0-9a-f]{8,}(?:$|[._\s-])/i;
  const pickUsableFontFamily = (rawFamily: string): string | null => {
    for (const part of rawFamily.split(",")) {
      const cleaned = part.replace(/["']/g, "").trim();
      if (!cleaned) continue;
      if (ICON_OR_HASH_FONT_RE.test(cleaned)) continue;
      return cleaned;
    }
    return null;
  };
  const typography: RawTypographySample[] = [];
  const typoSelectors: { role: RawTypographySample["role"]; sel: string }[] = [
    { role: "display", sel: "h1" },
    { role: "heading", sel: "h2, h3" },
    { role: "body", sel: "main p, article p, p" },
    { role: "button", sel: "button, a[role='button'], a[class*='btn' i]" },
    { role: "mono", sel: "code, pre" },
  ];
  for (const { role, sel } of typoSelectors) {
    const el = [...document.querySelectorAll(sel)].find((n) => {
      if (!isVisible(n)) return false;
      const txt = (n.textContent || "").trim();
      if (txt.length <= 1) return false;
      const st = getComputedStyle(n);
      if (parseFloat(st.fontSize) < 10) return false;
      return Boolean(pickUsableFontFamily(st.fontFamily));
    });
    if (!el) continue;
    const st = getComputedStyle(el);
    const usableFamily = pickUsableFontFamily(st.fontFamily);
    if (!usableFamily) continue;
    typography.push({
      role,
      family: usableFamily,
      weight: st.fontWeight,
      size: st.fontSize,
      lineHeight: st.lineHeight,
      letterSpacing: st.letterSpacing,
      sample: (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60),
    });
  }

  // 5. Buttons & Radii (with DOM placement, geometry, icon-only & underline signals)
  const buttons: RawButtonSample[] = [];
  const radii: string[] = [];
  function detectButtonPlacement(el: Element, rect: DOMRect): ButtonPlacement {
    if (closestComposed(el, "[role='menu'], [role='menubar'], [class*='submenu' i], [class*='dropdown' i]")) {
      return "submenu";
    }
    if (closestComposed(el, "header, [role='banner']")) return "header";
    if (closestComposed(el, "nav, [role='navigation']")) return "nav";
    if (closestComposed(el, "footer, [role='contentinfo']")) return "footer";
    if (closestComposed(el, "form")) return "form";
    if (rect.top < vh * 0.85 && closestComposed(el, "[class*='hero' i], section, main")) {
      return "hero";
    }
    return "main";
  }

  const COOKIE_BUTTON_LABEL_RE =
    /^(?:accept|accept all|allow all|reject all|decline|deny|alle akzeptieren|alles akzeptieren|alle ablehnen|nur notwendige|cookie|cookies|consent|datenschutz|einstellungen speichern|save preferences|manage cookies)$/i;

  for (const el of document.querySelectorAll("button, a[role='button'], a[class*='btn' i], a[class*='button' i]")) {
    if (buttons.length >= 36) break;
    if (!isVisible(el)) continue;
    if (
      closestComposed(
        el,
        "#onetrust-banner-sdk, #CybotCookiebotDialog, #usercentrics-root, [id*='cookie' i], [class*='cookie-banner' i], [id*='consent' i], [class*='consent-banner' i], [id*='didomi' i]"
      )
    ) {
      continue;
    }
    const rect = el.getBoundingClientRect();
    const textLabel = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (textLabel && COOKIE_BUTTON_LABEL_RE.test(textLabel)) continue;
    const hasIcon = Boolean(el.querySelector("svg"));
    const iconOnly = !textLabel && hasIcon;
    const label = textLabel || (iconOnly ? (el.getAttribute("aria-label") || "icon-button").slice(0, 40) : "");
    if (!label) continue;
    const st = getComputedStyle(el);
    if (st.borderRadius && st.borderRadius !== "0px") radii.push(st.borderRadius);
    buttons.push({
      label,
      bgCss: st.backgroundColor,
      textCss: st.color,
      borderCss: st.borderTopWidth !== "0px" ? st.borderTopColor : "",
      borderRadius: st.borderRadius,
      padding: `${st.paddingTop} ${st.paddingRight}`,
      fontSize: st.fontSize,
      fontWeight: st.fontWeight,
      placement: detectButtonPlacement(el, rect),
      heightPx: Math.round(rect.height),
      widthPx: Math.round(rect.width),
      hasIcon,
      iconOnly,
      underlined: (st.textDecorationLine || st.textDecoration || "").includes("underline"),
      boxShadow: st.boxShadow && st.boxShadow !== "none" ? st.boxShadow.slice(0, 120) : undefined,
    });
  }

  // 6. Brand Images & Backgrounds (full-page: <img>, <picture><source srcset>, lazy attrs, video posters, CSS backgrounds, OG cards)
  const images: RawImageSample[] = [];
  const seenImg = new Set<string>();
  const skipImgPattern =
    /(?:^|[^a-z])(?:logo|favicon|sprite|pixel|spacer|tracking|cookie|trustpilot|visa|mastercard|paypal|flag|avatar|gravatar)(?:[^a-z]|$)/i;

  function pickHighestSrcsetUrl(rawSrcset: string | null | undefined): string {
    if (!rawSrcset) return "";
    let bestUrl = "";
    let bestWeight = -1;
    for (const part of rawSrcset.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const tokens = trimmed.split(/\s+/);
      const url = tokens[0] || "";
      if (!url || url.startsWith("data:")) continue;
      const desc = tokens[1] || "";
      let weight = 1;
      if (/^\d+w$/i.test(desc)) weight = parseInt(desc, 10);
      else if (/^\d+(?:\.\d+)?x$/i.test(desc)) weight = Math.round(parseFloat(desc) * 1000);
      if (weight > bestWeight) {
        bestWeight = weight;
        bestUrl = url;
      }
    }
    return bestUrl;
  }

  function resolveImgUrl(raw: string): string {
    const trimmed = (raw || "").trim();
    if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return "";
    try {
      const u = new URL(trimmed, location.href);
      if (u.protocol !== "http:" && u.protocol !== "https:") return "";
      return u.toString();
    } catch {
      return "";
    }
  }

  for (const img of document.querySelectorAll("img")) {
    const picture = img.closest("picture");
    let pictureSrc = "";
    if (picture) {
      for (const source of picture.querySelectorAll("source[srcset], source[data-srcset]")) {
        const candidate = pickHighestSrcsetUrl(source.getAttribute("srcset") || source.getAttribute("data-srcset"));
        if (candidate) {
          pictureSrc = candidate;
          break;
        }
      }
    }
    const srcsetBest = pickHighestSrcsetUrl(img.getAttribute("srcset") || img.getAttribute("data-srcset"));
    const rawSrc =
      pictureSrc ||
      srcsetBest ||
      img.currentSrc ||
      img.src ||
      img.getAttribute("data-src") ||
      img.getAttribute("data-lazy-src") ||
      img.getAttribute("data-original") ||
      "";
    const src = resolveImgUrl(rawSrc);
    if (!src || seenImg.has(src)) continue;
    if (/\.svg(?:[?#]|$)/i.test(src)) continue;

    const style = getComputedStyle(img);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const rect = img.getBoundingClientRect();
    const attrW = Number(img.getAttribute("width") || 0);
    const attrH = Number(img.getAttribute("height") || 0);
    const natW = img.naturalWidth || attrW || rect.width;
    const natH = img.naturalHeight || attrH || rect.height;
    const effW = Math.max(natW, rect.width);
    const effH = Math.max(natH, rect.height);
    if (effW < 160 || effH < 90) continue;

    const metaBlob = `${img.alt || ""} ${img.className || ""} ${src}`;
    if (skipImgPattern.test(metaBlob)) continue;
    seenImg.add(src);
    const aboveFold = rect.width > 0 && rect.height > 0 && rect.top >= -120 && rect.top < vh * 1.1;
    const kind: RawImageSample["kind"] =
      aboveFold && Math.max(rect.width, effW) >= vw * 0.45
        ? "hero"
        : effW >= 240 && effH >= 150
          ? "product"
          : "editorial";
    images.push({
      url: src,
      kind,
      alt: (img.alt || "").trim().slice(0, 120),
      width: Math.round(effW),
      height: Math.round(effH),
      area: Math.round((rect.width > 0 ? rect.width : effW) * (rect.height > 0 ? rect.height : effH)),
      aboveFold,
    });
  }

  // Video hero posters
  for (const vid of document.querySelectorAll("video[poster]")) {
    const rawPoster = vid.getAttribute("poster") || "";
    const src = resolveImgUrl(rawPoster);
    if (!src || seenImg.has(src) || skipImgPattern.test(src)) continue;
    const rect = vid.getBoundingClientRect();
    const w = Math.max(rect.width, 640);
    const h = Math.max(rect.height, 360);
    if (rect.width > 0 && (rect.width < 220 || rect.height < 120)) continue;
    seenImg.add(src);
    images.push({
      url: src,
      kind: "hero",
      alt: "Hero video poster",
      width: Math.round(w),
      height: Math.round(h),
      area: Math.round(w * h),
      aboveFold: rect.top < vh,
    });
  }

  // CSS background images in hero/sections/cards/banners
  for (const el of document.querySelectorAll(
    "section, header, main div, article, figure, [class*='hero' i], [class*='banner' i], [class*='stage' i], [class*='card' i], [class*='media' i], [style*='background-image']"
  )) {
    if (!isVisible(el)) continue;
    const bgImg = getComputedStyle(el).backgroundImage;
    if (!bgImg || !bgImg.includes("url(")) continue;
    const match = bgImg.match(/url\(["']?(https?:\/\/[^"')]+)["']?\)/i);
    if (!match) continue;
    const src = match[1];
    if (seenImg.has(src) || skipImgPattern.test(src) || /\.svg(?:[?#]|$)/i.test(src)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 220 || rect.height < 120) continue;
    seenImg.add(src);
    images.push({
      url: src,
      kind: "background",
      alt: (el.getAttribute("aria-label") || "Section background image").slice(0, 120),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      area: Math.round(rect.width * rect.height),
      aboveFold: rect.top < vh,
    });
  }

  // Always capture og:image / twitter:image social share cards
  for (const sel of [
    "meta[property='og:image']",
    "meta[property='og:image:secure_url']",
    "meta[name='twitter:image']",
    "meta[name='twitter:image:src']",
  ]) {
    const content = document.querySelector(sel)?.getAttribute("content") || "";
    const resolved = resolveImgUrl(content);
    if (!resolved || seenImg.has(resolved) || skipImgPattern.test(resolved) || /\.svg(?:[?#]|$)/i.test(resolved)) continue;
    seenImg.add(resolved);
    images.push({
      url: resolved,
      kind: "editorial",
      alt: "Open Graph social image",
      width: 1200,
      height: 630,
      area: 1200 * 630,
      aboveFold: true,
    });
  }

  // 7. UI Icons (header, nav, buttons, links, main, footer) — sample standalone SVGs with resolved fills/strokes
  const icons: RawIconSample[] = [];
  const seenIconKey = new Set<string>();
  for (const svg of document.querySelectorAll("header svg, nav svg, button svg, a svg, main svg, footer svg, [role='button'] svg")) {
    if (icons.length >= 36) break;
    if (!isVisible(svg)) continue;
    const rect = svg.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 12 || rect.width > 64 || rect.height > 64) continue;
    // Skip very wide aspect ratios (likely wordmark logos, not square-ish UI icons)
    if (rect.width / rect.height > 1.8 || rect.height / rect.width > 1.8) continue;

    const markup = cloneStandaloneSvg(svg, rect);
    if (!markup || markup.length < 40 || markup.length > 8000) continue;
    const key = markup.slice(0, 160);
    if (seenIconKey.has(key)) continue;
    seenIconKey.add(key);

    const computedColor = getComputedStyle(svg).color || "";
    const shapes = [...svg.querySelectorAll("path, circle, rect, polygon, line, polyline")];
    let filledCount = 0;
    let strokedCount = 0;
    let detectedColor = computedColor;
    for (const sh of shapes) {
      const st = getComputedStyle(sh);
      const fill = st.fill;
      const stroke = st.stroke;
      if (fill && fill !== "none" && !fill.endsWith(", 0)")) {
        filledCount++;
        if (fill.startsWith("rgb")) detectedColor = fill;
      }
      if (stroke && stroke !== "none" && !stroke.endsWith(", 0)") && parseFloat(st.strokeWidth || "0") > 0) {
        strokedCount++;
        if (stroke.startsWith("rgb") && !filledCount) detectedColor = stroke;
      }
    }
    const style: RawIconSample["style"] =
      filledCount > 0 && strokedCount === 0
        ? "filled"
        : strokedCount > 0 && filledCount === 0
          ? "outlined"
          : filledCount >= strokedCount
            ? "filled"
            : "mixed";
    const name =
      svg.getAttribute("aria-label") ||
      svg.querySelector("title")?.textContent?.trim().slice(0, 32) ||
      svg.closest("a, button")?.getAttribute("aria-label") ||
      (svg.closest("a, button")?.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28) ||
      `icon-${icons.length + 1}`;
    const rawClass = typeof svg.className === "string" ? svg.className : svg.getAttribute("class") || "";
    icons.push({
      name,
      svgMarkup: markup,
      style,
      colorCss: detectedColor,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      ...(rawClass.trim() ? { className: rawClass.trim().slice(0, 120) } : {}),
    });
  }

  // 7b. Detect reusable icon library signals (stylesheets, icon fonts, and DOM class signatures)
  const iconLibraryHints: string[] = [];
  const addIconHint = (id: string) => {
    if (!iconLibraryHints.includes(id)) iconLibraryHints.push(id);
  };
  for (const link of Array.from(document.querySelectorAll("link[rel~='stylesheet'][href]"))) {
    const href = (link.getAttribute("href") || "").toLowerCase();
    if (href.includes("material+symbols") || href.includes("material-symbols")) addIconHint("google-material-symbols");
    else if (href.includes("material+icons") || href.includes("fonts.googleapis.com/icon")) addIconHint("google-material-icons");
    else if (href.includes("fontawesome") || href.includes("font-awesome")) addIconHint("fontawesome");
    else if (href.includes("bootstrap-icons")) addIconHint("bootstrap-icons");
    else if (href.includes("remixicon")) addIconHint("remixicon");
    else if (href.includes("tabler-icons")) addIconHint("tabler");
    else if (href.includes("phosphor")) addIconHint("phosphor");
    else if (href.includes("lucide")) addIconHint("lucide");
    else if (href.includes("feather")) addIconHint("feather");
    else if (href.includes("iconify")) addIconHint("iconify");
  }
  const domIconSelectors: Array<[string, string]> = [
    ["google-material-symbols", ".material-symbols-outlined, .material-symbols-rounded, .material-symbols-sharp"],
    ["google-material-icons", ".material-icons, .material-icons-outlined, .material-icons-round, .material-icons-sharp"],
    ["lucide", "svg.lucide, svg[class*='lucide-']"],
    ["fontawesome", "svg.svg-inline--fa, i.fa-solid, i.fa-regular, i.fa-brands, i.fas, i.far, i.fab"],
    ["tabler", "svg.icon-tabler, i.ti"],
    ["phosphor", "i.ph, i.ph-bold, i.ph-fill, i.ph-duotone"],
    ["bootstrap-icons", "i.bi, svg.bi"],
    ["remixicon", "i[class*='ri-']"],
    ["feather", "svg.feather"],
    ["heroicons", "svg[data-slot='icon'], svg.heroicon"],
    ["iconify", ".iconify, iconify-icon"],
  ];
  for (const [libId, sel] of domIconSelectors) {
    try {
      if (document.querySelector(sel)) addIconHint(libId);
    } catch {
      // ignore selector error
    }
  }

  // 8. Additional UI Components (inputs, tabs, badges), card radii & :root CSS tokens
  const components: RawComponentSample[] = [];
  const compSpecs: Array<{ kind: RawComponentSample["kind"]; selector: string }> = [
    { kind: "input", selector: "input:not([type='hidden']):not([type='checkbox']):not([type='radio']):not([type='submit']), select, textarea" },
    { kind: "tab", selector: "[role='tab']" },
    { kind: "badge", selector: "[class*='badge' i], [class*='tag' i], [class*='chip' i], [class*='pill' i]" },
  ];
  for (const { kind, selector } of compSpecs) {
    let count = 0;
    for (const el of document.querySelectorAll(selector)) {
      if (count >= 12) break;
      if (!isVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (kind === "badge" && (rect.height > 44 || rect.width > 260)) continue;
      const st = getComputedStyle(el);
      count++;
      components.push({
        kind,
        heightPx: Math.round(rect.height),
        borderRadius: st.borderRadius,
        bgCss: st.backgroundColor,
        textCss: st.color,
        borderCss: st.borderTopWidth !== "0px" ? st.borderTopColor : "",
        padding: `${st.paddingTop} ${st.paddingRight}`,
        fontSize: st.fontSize,
        fontWeight: st.fontWeight,
      });
    }
  }

  const cardRadii: string[] = [];
  for (const el of document.querySelectorAll("article, [class*='card' i]")) {
    if (cardRadii.length >= 12) break;
    if (!isVisible(el)) continue;
    const r = getComputedStyle(el).borderRadius;
    if (r && r !== "0px") cardRadii.push(r);
  }

  const cssVariables: Record<string, string> = {};
  const varPattern = /(color|bg|surface|text|brand|primary|accent|radius|font|space|shadow|border)/i;
  for (const sheet of Array.from(document.styleSheets)) {
    if (Object.keys(cssVariables).length >= 40) break;
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (Object.keys(cssVariables).length >= 40) break;
      const styleRule = rule as CSSStyleRule;
      if (!styleRule.selectorText || !/(:root|html|body)\b/.test(styleRule.selectorText)) continue;
      for (const prop of Array.from(styleRule.style || [])) {
        if (Object.keys(cssVariables).length >= 40) break;
        if (!prop.startsWith("--") || !varPattern.test(prop)) continue;
        const val = styleRule.style.getPropertyValue(prop).trim();
        if (val && val.length <= 80 && !(prop in cssVariables)) {
          cssVariables[prop] = val;
        }
      }
    }
  }

  const metaDesc =
    document.querySelector("meta[name='description']")?.getAttribute("content") ||
    document.querySelector("meta[property='og:description']")?.getAttribute("content") ||
    "";

  let siteName =
    document.querySelector("meta[property='og:site_name']")?.getAttribute("content")?.trim() ||
    document.querySelector("meta[name='application-name']")?.getAttribute("content")?.trim() ||
    "";
  if (!siteName) {
    for (const script of document.querySelectorAll("script[type='application/ld+json']")) {
      try {
        const parsed = JSON.parse(script.textContent || "");
        const stack = Array.isArray(parsed) ? [...parsed] : [parsed];
        while (stack.length > 0 && !siteName) {
          const item = stack.shift();
          if (!item || typeof item !== "object") continue;
          const rec = item as Record<string, unknown>;
          if (Array.isArray(rec["@graph"])) stack.push(...rec["@graph"]);
          const t = Array.isArray(rec["@type"]) ? rec["@type"].join(" ") : String(rec["@type"] || "");
          if (/organization|corporation|brand|website|localbusiness|store|airline/i.test(t) && typeof rec.name === "string" && rec.name.trim().length >= 2 && rec.name.trim().length <= 40) {
            siteName = rec.name.trim();
            break;
          }
        }
      } catch {
        // ignore invalid JSON-LD
      }
      if (siteName) break;
    }
  }

  const allowedFontHosts = new Set([
    "fonts.googleapis.com",
    "fonts.bunny.net",
    "api.fontshare.com",
    "use.typekit.net",
    "rsms.me",
  ]);
  const fontStylesheetUrls: string[] = [];
  for (const link of Array.from(document.querySelectorAll("link[rel~='stylesheet'][href]"))) {
    const href = link.getAttribute("href") || "";
    try {
      const u = new URL(href, location.href);
      if (u.protocol === "https:" && allowedFontHosts.has(u.hostname.toLowerCase())) {
        const s = u.toString();
        if (!fontStylesheetUrls.includes(s) && fontStylesheetUrls.length < 6) fontStylesheetUrls.push(s);
      }
    } catch {
      // Ignore invalid link URLs.
    }
  }

  return {
    url: location.href,
    title: document.title || "",
    ...(siteName ? { siteName } : {}),
    description: metaDesc.trim().slice(0, 220),
    links,
    colors,
    logos,
    typography,
    buttons,
    radii,
    images,
    favicons,
    icons,
    ...(iconLibraryHints.length > 0 ? { iconLibraryHints } : {}),
    components,
    cardRadii,
    cssVariables,
    fontStylesheetUrls,
  };
}
