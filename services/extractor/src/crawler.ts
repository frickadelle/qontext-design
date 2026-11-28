import { chromium, type Browser, type BrowserContext } from "playwright-core";
import type { ExtractAuthSession, ExtractedBrandData, ExtractedPageSummary, ExtractRequest } from "@qontext/schema";
import { aggregateExtractions } from "./aggregate";
import { parseSitemapUrls, selectRepresentativeSubpages, type CandidateLink, type PageArchetype } from "./archetypes";
import {
  deriveControlConstraints,
  enrichBrandDataWithDembrandt,
  runDembrandtOnBrowser,
} from "./dembrandtBridge";
import { evaluatePageDom, type RawPageExtraction } from "./domExtract";
<<<<<<< HEAD
import { canonicalizeExtractedLogos } from "./logoFilter";
=======
import {
  applyGeminiLogoDecision,
  parseDataUriForVision,
  pickLogoCandidatesForVision,
  selectLogosWithGemini,
  type LogoCandidatePreview,
} from "./logoSelector";
>>>>>>> 609f20a (feat(extractor,web): remove F13 logo vectorization and verify logos with Gemini Vision)
import { ensureStandaloneSvg, svgToDataUri } from "./logoSvg";
import { analyzeRgbaPixels, applyVisualCoverage, type VisualCoverageReport } from "./pixelCoverage";
import { assertPublicHost, normalizeAndValidateUrl } from "./urlSafety";

const MAX_ASSET_BYTES = 450_000;
const PAGE_TIMEOUT_MS = 14_000;
const TRACKER_BLOCK_PATTERN =
  /(googletagmanager|google-analytics|doubleclick|facebook\.net|hotjar|segment\.io|intercom|sentry\.io|clarity\.ms|cookielaw|onetrust|usercentrics|cookiebot|consentmanager|didomi|borlabs|klaro|cookiefirst|sourcepoint)/i;

const COOKIE_ACCEPT_PATTERN =
  /alle cookies erlauben|alle akzeptieren|alles akzeptieren|akzeptieren|zustimmen|accept all|allow all/i;

async function dismissCookieBanner(page: import("playwright-core").Page): Promise<void> {
  try {
    const btn = page.getByRole("button", { name: COOKIE_ACCEPT_PATTERN }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click({ timeout: 1500 }).catch(() => undefined);
      await page.waitForTimeout(450);
    }
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(
        "#CybotCookiebotDialog, #CybotCookiebotDialogBodyUnderlay, #usercentrics-root, [id*='cookie-banner' i], [class*='cookie-banner' i], [id*='consent-modal' i]"
      )) {
        el.remove();
      }
    });
  } catch {
    // Non-fatal: continue extraction even if no consent dialog exists.
  }
}

async function fetchSafeAsset(rawUrl: string): Promise<{ dataUri?: string; svgMarkup?: string }> {
  try {
    const parsed = normalizeAndValidateUrl(rawUrl);
    await assertPublicHost(parsed);
    const res = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": "QontextBrandExtractor/1.0" },
    });
    if (!res.ok) return {};
    const contentType = (res.headers.get("content-type") || "").split(";")[0]?.trim().toLowerCase();
    if (!contentType.startsWith("image/")) return {};
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_ASSET_BYTES) return {};
    if (contentType === "image/svg+xml" || /\.svg(\?|$)/i.test(parsed.pathname)) {
      const text = Buffer.from(buf).toString("utf8");
      if (/<svg\b/i.test(text)) {
        const safeSvg = ensureStandaloneSvg(text);
        return { svgMarkup: safeSvg, dataUri: svgToDataUri(safeSvg) };
      }
    }
    const base64 = Buffer.from(buf).toString("base64");
    return { dataUri: `data:${contentType};base64,${base64}` };
  } catch {
    return {};
  }
}

async function fetchSafeDataUri(rawUrl: string): Promise<string | undefined> {
  const asset = await fetchSafeAsset(rawUrl);
  return asset.dataUri;
}

async function captureViewportCoverage(page: import("playwright-core").Page): Promise<VisualCoverageReport | null> {
  try {
    const buf = await page.screenshot({ type: "jpeg", quality: 70, fullPage: false });
    const dataUrl = `data:image/jpeg;base64,${buf.toString("base64")}`;
    const rgba = await page.evaluate(async (src: string) => {
      const img = new Image();
      img.src = src;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("img decode failed"));
      });
      const w = 160;
      const h = 100;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return [];
      ctx.drawImage(img, 0, 0, w, h);
      return Array.from(ctx.getImageData(0, 0, w, h).data);
    }, dataUrl);
    if (!Array.isArray(rgba) || rgba.length < 4) return null;
    return analyzeRgbaPixels(rgba);
  } catch {
    return null;
  }
}

async function captureHeaderStripBase64(page: import("playwright-core").Page): Promise<string | undefined> {
  try {
    const buf = await page.screenshot({
      type: "jpeg",
      quality: 60,
      clip: { x: 0, y: 0, width: 1440, height: 180 },
    });
    return buf.toString("base64");
  } catch {
    return undefined;
  }
}

async function renderLogoPreviewsInBrowser(
  browser: Browser,
  candidates: ExtractedBrandData["logos"]["all"]
): Promise<LogoCandidatePreview[]> {
  if (candidates.length === 0) return [];
  const context = await browser.newContext({ viewport: { width: 320, height: 160 } });
  try {
    const page = await context.newPage();
    const inputs = candidates.map((logo) => ({
      id: logo.id,
      src: logo.dataUri || (logo.svgMarkup ? svgToDataUri(logo.svgMarkup) : ""),
      bgHex:
        logo.backgroundHex ||
        (logo.surface === "dark" ? "#18181B" : logo.surface === "light" ? "#F4F4F5" : "#9CA3AF"),
    }));
    const rendered = await page.evaluate(async (items: { id: string; src: string; bgHex: string }[]) => {
      const results: Record<string, string> = {};
      await Promise.all(
        items.map(async (item) => {
          if (!item.src) return;
          try {
            const img = new Image();
            img.src = item.src;
            await new Promise<void>((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error("timeout")), 2000);
              img.onload = () => {
                clearTimeout(timer);
                resolve();
              };
              img.onerror = () => {
                clearTimeout(timer);
                reject(new Error("decode error"));
              };
            });
            const w = 256;
            const h = 112;
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;
            ctx.fillStyle = item.bgHex;
            ctx.fillRect(0, 0, w, h);
            const natW = img.naturalWidth || img.width || 120;
            const natH = img.naturalHeight || img.height || 40;
            const pad = 14;
            const scale = Math.min((w - pad * 2) / natW, (h - pad * 2) / natH);
            const drawW = Math.max(1, Math.round(natW * scale));
            const drawH = Math.max(1, Math.round(natH * scale));
            ctx.drawImage(img, Math.round((w - drawW) / 2), Math.round((h - drawH) / 2), drawW, drawH);
            const png = canvas.toDataURL("image/png");
            const comma = png.indexOf(",");
            if (comma >= 0) results[item.id] = png.slice(comma + 1);
          } catch {
            // Fall back to direct dataUri below if raster.
          }
        })
      );
      return results;
    }, inputs);

    return candidates.map((logo) => {
      const renderedPng = rendered[logo.id];
      if (renderedPng) {
        return { logo, previewBase64: renderedPng, previewMimeType: "image/png" as const };
      }
      const direct = parseDataUriForVision(logo.dataUri);
      return direct
        ? { logo, previewBase64: direct.base64, previewMimeType: direct.mimeType }
        : { logo };
    });
  } catch {
    return candidates.map((logo) => {
      const direct = parseDataUriForVision(logo.dataUri);
      return direct
        ? { logo, previewBase64: direct.base64, previewMimeType: direct.mimeType }
        : { logo };
    });
  } finally {
    await context.close().catch(() => undefined);
  }
}

function buildOriginAuthHeaders(auth?: ExtractAuthSession): Record<string, string> | null {
  if (!auth) return null;
  const out: Record<string, string> = {};
  if (auth.bearerToken?.trim()) {
    out.Authorization = auth.bearerToken.trim().startsWith("Bearer ")
      ? auth.bearerToken.trim()
      : `Bearer ${auth.bearerToken.trim()}`;
  } else if (auth.basicAuth?.trim()) {
    out.Authorization = auth.basicAuth.trim().startsWith("Basic ")
      ? auth.basicAuth.trim()
      : `Basic ${auth.basicAuth.trim()}`;
  }
  if (auth.cookieHeader?.trim()) {
    out.Cookie = auth.cookieHeader.trim();
  }
  return Object.keys(out).length > 0 ? out : null;
}

async function crawlSinglePage(
  context: BrowserContext,
  targetUrl: string,
  archetype: PageArchetype,
  captureCoverage = false,
  allowedAuthOrigin?: string,
  originAuthHeaders?: Record<string, string> | null
): Promise<{
  raw: RawPageExtraction | null;
  summary: ExtractedPageSummary;
  coverage?: VisualCoverageReport | null;
  headerScreenshotBase64?: string;
}> {
  const startedAt = Date.now();
  const page = await context.newPage();
  try {
    await page.route("**/*", (route) => {
      const reqUrl = route.request().url();
      const rType = route.request().resourceType();
      if (rType === "media" || TRACKER_BLOCK_PATTERN.test(reqUrl)) {
        return route.abort();
      }
      if (originAuthHeaders && allowedAuthOrigin) {
        try {
          if (new URL(reqUrl).origin === allowedAuthOrigin) {
            return route.continue({ headers: { ...route.request().headers(), ...originAuthHeaders } });
          }
        } catch {
          // ignore malformed sub-request URL
        }
      }
      return route.continue();
    });

    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: PAGE_TIMEOUT_MS });
    // Brief settle for hydrated SPAs & web fonts, then clear any EU cookie modal before measuring
    await page.waitForTimeout(700);
    await dismissCookieBanner(page);

    const raw = await page.evaluate(evaluatePageDom);
    const [coverage, headerScreenshotBase64] = captureCoverage
      ? await Promise.all([captureViewportCoverage(page), captureHeaderStripBase64(page)])
      : [null, undefined];
    return {
      raw,
      coverage,
      headerScreenshotBase64,
      summary: {
        url: raw.url || targetUrl,
        archetype,
        title: raw.title,
        status: "ok",
        durationMs: Date.now() - startedAt,
        colorCount: raw.colors.length,
        logoCount: raw.logos.length,
        imageCount: raw.images.length,
      },
    };
  } catch (err) {
    return {
      raw: null,
      coverage: null,
      summary: {
        url: targetUrl,
        archetype,
        title: "",
        status: "error",
        durationMs: Date.now() - startedAt,
        colorCount: 0,
        logoCount: 0,
        imageCount: 0,
        error: err instanceof Error ? err.message.slice(0, 160) : "Navigation failed",
      },
    };
  } finally {
    await page.close().catch(() => undefined);
  }
}

async function fetchSitemapCandidates(rootUrl: URL): Promise<CandidateLink[]> {
  try {
    const sitemapUrl = normalizeAndValidateUrl(`${rootUrl.origin}/sitemap.xml`);
    await assertPublicHost(sitemapUrl);
    const res = await fetch(sitemapUrl.toString(), {
      signal: AbortSignal.timeout(3500),
      headers: { "User-Agent": "QontextBrandExtractor/1.0" },
    });
    if (!res.ok) return [];
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("xml") && !contentType.includes("text/plain")) return [];
    const xml = await res.text();
    return parseSitemapUrls(xml, rootUrl);
  } catch {
    return [];
  }
}

async function crawlSitePages(
  browser: Browser,
  rootUrl: URL,
  maxPages: number,
  auth?: ExtractAuthSession
): Promise<{
  rawPages: RawPageExtraction[];
  summaries: ExtractedPageSummary[];
  visualCoverage: VisualCoverageReport | null;
  headerScreenshotBase64?: string;
}> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
  });
  const originAuthHeaders = buildOriginAuthHeaders(auth);

  try {
    // Layer 1: Landing page (+ rendered viewport pixel coverage) + optional sitemap.xml discovery in parallel
    const [landingRes, sitemapLinks] = await Promise.all([
      crawlSinglePage(context, rootUrl.toString(), "landing", true, rootUrl.origin, originAuthHeaders),
      maxPages > 1 ? fetchSitemapCandidates(rootUrl) : Promise.resolve([]),
    ]);
    const rawPages: RawPageExtraction[] = [];
    const summaries: ExtractedPageSummary[] = [landingRes.summary];
    if (landingRes.raw) rawPages.push(landingRes.raw);

    // Layer 2: Smart Archetype Subpages (batched 2 at a time to stay well inside 2 GiB RAM)
    if (landingRes.raw && maxPages > 1) {
      const mergedLinks = [...landingRes.raw.links, ...sitemapLinks];
      const subpages = selectRepresentativeSubpages(rootUrl, mergedLinks, maxPages - 1);
      for (let i = 0; i < subpages.length; i += 2) {
        const batch = subpages.slice(i, i + 2);
        const results = await Promise.all(
          batch.map((sp) => crawlSinglePage(context, sp.url, sp.archetype, false, rootUrl.origin, originAuthHeaders))
        );
        for (const r of results) {
          summaries.push(r.summary);
          if (r.raw) rawPages.push(r.raw);
        }
      }
    }

    return {
      rawPages,
      summaries,
      visualCoverage: landingRes.coverage ?? null,
      headerScreenshotBase64: landingRes.headerScreenshotBase64,
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

export async function runBrandExtraction(
  req: ExtractRequest,
  opts: { geminiApiKey?: string } = {}
): Promise<ExtractedBrandData> {
  const startedAt = Date.now();
  const rootUrl = normalizeAndValidateUrl(req.url);
  await assertPublicHost(rootUrl);

  const maxPages = Math.max(1, Math.min(8, Math.trunc(req.maxPages ?? 5)));
  const includeImageDataUris = req.includeImageDataUris !== false;

  const browser: Browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    // Run Smart 2-Layer Archetype Crawl and dembrandt (MIT) in parallel on separate
    // BrowserContexts of the same Chromium process (~2x faster than sequential).
    const [{ rawPages, summaries, visualCoverage, headerScreenshotBase64 }, dembrandtOut] = await Promise.all([
      crawlSitePages(browser, rootUrl, maxPages, req.auth),
      req.auth
        ? Promise.resolve(null)
        : runDembrandtOnBrowser(browser, rootUrl.toString(), {
            includeDarkMode: Boolean(req.includeDarkMode),
            timeoutMs: PAGE_TIMEOUT_MS,
          }),
    ]);

    const baseAggregated = aggregateExtractions(rootUrl, rawPages, summaries, Date.now() - startedAt);
    const enriched = dembrandtOut
      ? enrichBrandDataWithDembrandt(baseAggregated, dembrandtOut.primary, {
          includeDesignMd: req.includeDesignMd !== false,
          includeDtcg: req.includeDtcg !== false,
          darkModeResult: dembrandtOut.darkMode,
        })
      : {
          ...baseAggregated,
          extractorEngine: "playwright" as const,
          constraints: deriveControlConstraints(null, baseAggregated.buttons, baseAggregated.spacing.borderRadii),
        };
    const aggregated = applyVisualCoverage(enriched, visualCoverage);

    // Inline safe data URIs (and real SVG markup for <img src="*.svg">) for logos & top 8 brand images
    if (includeImageDataUris) {
      const logoTargets = Array.from(
        new Set(
          [
            aggregated.logos.onDark,
            aggregated.logos.onLight,
            aggregated.logos.mark,
            ...aggregated.logos.all.slice(0, 8),
          ].filter((l): l is NonNullable<typeof l> => Boolean(l && l.imageUrl && (!l.dataUri || (!l.svgMarkup && /\.svg(\?|$)/i.test(l.imageUrl)))))
        )
      );
      await Promise.all([
        ...logoTargets.map(async (logo) => {
          if (!logo.imageUrl) return;
          const fetched = await fetchSafeAsset(logo.imageUrl);
          if (fetched.svgMarkup) {
            logo.svgMarkup = fetched.svgMarkup;
            logo.kind = "svg";
          }
          if (fetched.dataUri) logo.dataUri = fetched.dataUri;
        }),
        ...aggregated.images.slice(0, 8).map(async (img) => {
          img.dataUri = await fetchSafeDataUri(img.url);
        }),
      ]);
    }

    const canonical = canonicalizeExtractedLogos(aggregated);

    // Use Gemini Vision (when configured) to verify which fetched header/page candidate
    // is the true company logo and reject third-party badges (e.g. TÜV, Trustpilot, partners).
    const geminiKey = (opts.geminiApiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
    const visionCandidates = pickLogoCandidatesForVision(canonical.logos);
    if (geminiKey && visionCandidates.length > 0) {
      const previews = await renderLogoPreviewsInBrowser(browser, visionCandidates);
      const selected = await selectLogosWithGemini(
        {
          brandName: canonical.brandName,
          domain: canonical.domain,
          pageTitle: rawPages[0]?.title,
          candidates: previews,
          headerScreenshotBase64,
        },
        { apiKey: geminiKey }
      );
      if (selected) {
        return applyGeminiLogoDecision(canonical, selected.decision, selected.model);
      }
    }

    return {
      ...canonical,
      logos: {
        ...canonical.logos,
        verification: canonical.logos.verification ?? { verifiedBy: "heuristic" },
      },
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}
