import { chromium, type Browser, type BrowserContext } from "playwright-core";
import type { BotProtectionInfo, ExtractAuthSession, ExtractedBrandData, ExtractedPageSummary, ExtractRequest } from "@qontext/schema";
import { aggregateExtractions } from "./aggregate";
import {
  normalizeDedupeKey,
  parseSitemapUrls,
  selectRepresentativeSubpages,
  type CandidateLink,
  type PageArchetype,
} from "./archetypes";
import {
  deriveControlConstraints,
  enrichBrandDataWithDembrandt,
  runDembrandtOnBrowser,
} from "./dembrandtBridge";
import { evaluatePageDom, type RawPageExtraction } from "./domExtract";
import {
  BROWSER_ACCEPT_LANGUAGE,
  BROWSER_USER_AGENT,
  buildRegionalComFallbackUrl,
  detectBotProtectionInfo,
  detectCloudflareChallenge,
  extractFastHttpHtmlFallback,
  isBlockedOrInterstitialPage,
  parseHtmlFallback,
} from "./httpFallback";
import { canonicalizeExtractedLogos } from "./logoFilter";
import {
  applyGeminiLogoDecision,
  parseDataUriForVision,
  pickLogoCandidatesForVision,
  selectLogosWithGemini,
  type LogoCandidatePreview,
} from "./logoSelector";
import { ensureStandaloneSvg, svgToDataUri } from "./logoSvg";
import { analyzeRgbaPixels, applyVisualCoverage, type VisualCoverageReport } from "./pixelCoverage";
import { assertPublicHost, normalizeAndValidateUrl, resolveReachableRootUrl } from "./urlSafety";

export { extractFastHttpHtmlFallback, parseHtmlFallback };

const MAX_ASSET_BYTES = 450_000;
const PAGE_TIMEOUT_MS = 35_000;
const SUBPAGE_TIMEOUT_MS = 20_000;
const CRAWL_BUDGET_MS = 60_000;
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
      signal: AbortSignal.timeout(4_500),
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Accept: "image/svg+xml,image/avif,image/webp,image/*,*/*;q=0.8",
        "Accept-Language": BROWSER_ACCEPT_LANGUAGE,
      },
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
    const buf = await page.screenshot({ type: "jpeg", quality: 70, fullPage: false, timeout: 4_000 });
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
      timeout: 4_000,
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
  originAuthHeaders?: Record<string, string> | null,
  timeoutMs = PAGE_TIMEOUT_MS
): Promise<{
  raw: RawPageExtraction | null;
  summary: ExtractedPageSummary;
  coverage?: VisualCoverageReport | null;
  headerScreenshotBase64?: string;
  challenge?: BotProtectionInfo | null;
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

    const response = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    const challenge = detectCloudflareChallenge(response?.headers(), page.url(), targetUrl);
    if (challenge) {
      return {
        raw: null,
        challenge,
        summary: {
          url: targetUrl,
          archetype,
          title: "",
          status: "error",
          durationMs: Date.now() - startedAt,
          colorCount: 0,
          logoCount: 0,
          imageCount: 0,
          error: challenge.reason,
        },
      };
    }
    // Brief settle for hydrated SPAs & web fonts (bounded 1.2s wait for document.fonts.ready)
    await page
      .evaluate(
        () =>
          Promise.race([
            document.fonts?.ready ?? Promise.resolve(),
            new Promise((resolve) => setTimeout(resolve, 1200)),
          ])
      )
      .catch(() => undefined);
    await page.waitForTimeout(archetype === "landing" ? 500 : 350);
    await dismissCookieBanner(page);

    // Sweep scroll positions so lazy-loaded images, carousels, and below-the-fold media hydrate before DOM extraction
    await page
      .evaluate(async (isLanding: boolean) => {
        // Step one viewport at a time: IntersectionObserver lazy-loaders only fire for sections
        // that actually enter the viewport, so coarse jumps skip mid-page media on long pages.
        const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
        const step = Math.max(400, Math.round(window.innerHeight * 0.85));
        const maxSteps = isLanding ? 14 : 8;
        let y = 0;
        for (let i = 0; i < maxSteps; i++) {
          const docHeight = Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0);
          if (y >= docHeight - window.innerHeight) break;
          y += step;
          window.scrollTo(0, y);
          await sleep(isLanding ? 140 : 110);
        }
        // Give images that started loading during the sweep a bounded chance to finish.
        const pending = Array.from(document.images).filter((img) => !img.complete && img.currentSrc);
        await Promise.race([
          Promise.all(pending.map((img) => img.decode().catch(() => undefined))),
          sleep(isLanding ? 1500 : 900),
        ]);
        window.scrollTo(0, 0);
        await sleep(120);
      }, archetype === "landing")
      .catch(() => undefined);

    const raw = await page.evaluate(evaluatePageDom);
    const [coverage, headerScreenshotBase64] =
      captureCoverage && !isBlockedOrInterstitialPage(raw)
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
      headers: { "User-Agent": BROWSER_USER_AGENT },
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
  maxDepth = 5,
  auth?: ExtractAuthSession
): Promise<{
  rawPages: RawPageExtraction[];
  summaries: ExtractedPageSummary[];
  visualCoverage: VisualCoverageReport | null;
  headerScreenshotBase64?: string;
  blockedByBotProtection?: BotProtectionInfo | null;
}> {
  const crawlStartedAt = Date.now();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent: BROWSER_USER_AGENT,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
  });
  const originAuthHeaders = buildOriginAuthHeaders(auth);

  try {
    // Layer 1: Landing page (+ rendered viewport pixel coverage) + optional sitemap.xml discovery in parallel
    const [landingRes, sitemapLinks] = await Promise.all([
      crawlSinglePage(context, rootUrl.toString(), "landing", true, rootUrl.origin, originAuthHeaders, PAGE_TIMEOUT_MS),
      maxPages > 1 && maxDepth > 1 ? fetchSitemapCandidates(rootUrl) : Promise.resolve([]),
    ]);
    const rawPages: RawPageExtraction[] = [];
    const summaries: ExtractedPageSummary[] = [landingRes.summary];
    if (landingRes.raw) rawPages.push(landingRes.raw);

    // Layers 2..maxDepth: Smart Multi-Layer Archetype BFS (batched 2 at a time, capped by CRAWL_BUDGET_MS)
    if (landingRes.raw && maxPages > 1 && maxDepth > 1) {
      const visitedKeys = new Set<string>([normalizeDedupeKey(rootUrl)]);
      try {
        if (landingRes.raw.url) visitedKeys.add(normalizeDedupeKey(new URL(landingRes.raw.url)));
      } catch {
        // ignore malformed final URL
      }

      let frontierLinks: CandidateLink[] = [...landingRes.raw.links, ...sitemapLinks];
      let crawledSubpages = 0;
      const totalSubpageBudget = maxPages - 1;

      for (let layer = 2; layer <= maxDepth && crawledSubpages < totalSubpageBudget; layer++) {
        const remainingMs = CRAWL_BUDGET_MS - (Date.now() - crawlStartedAt);
        if (remainingMs < 2_500) break;

        const remainingSlots = totalSubpageBudget - crawledSubpages;
        const remainingLayers = maxDepth - layer + 1;
        const layerLimit = Math.max(1, Math.ceil(remainingSlots / remainingLayers));
        const subpages = selectRepresentativeSubpages(rootUrl, frontierLinks, layerLimit, {
          maxPathDepth: Math.max(5, maxDepth),
          excludeKeys: visitedKeys,
        });
        if (subpages.length === 0) break;

        const nextFrontierLinks: CandidateLink[] = [];
        for (let i = 0; i < subpages.length; i += 2) {
          const batchRemainingMs = CRAWL_BUDGET_MS - (Date.now() - crawlStartedAt);
          if (batchRemainingMs < 2_500) break;
          const batchTimeoutMs = Math.min(SUBPAGE_TIMEOUT_MS, batchRemainingMs);
          const batch = subpages.slice(i, i + 2);
          for (const sp of batch) {
            try {
              visitedKeys.add(normalizeDedupeKey(new URL(sp.url)));
            } catch {
              // ignore
            }
          }
          const results = await Promise.all(
            batch.map((sp) =>
              crawlSinglePage(context, sp.url, sp.archetype, false, rootUrl.origin, originAuthHeaders, batchTimeoutMs)
            )
          );
          for (const r of results) {
            summaries.push(r.summary);
            crawledSubpages++;
            if (r.raw) {
              rawPages.push(r.raw);
              nextFrontierLinks.push(...r.raw.links);
              try {
                if (r.raw.url) visitedKeys.add(normalizeDedupeKey(new URL(r.raw.url)));
              } catch {
                // ignore
              }
            }
          }
        }
        frontierLinks = nextFrontierLinks;
      }
    }

    return {
      rawPages,
      summaries,
      visualCoverage: landingRes.coverage ?? null,
      headerScreenshotBase64: landingRes.headerScreenshotBase64,
      blockedByBotProtection: landingRes.challenge ?? null,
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
  const rootUrl = await resolveReachableRootUrl(normalizeAndValidateUrl(req.url));

  const maxPages = Math.max(1, Math.min(12, Math.trunc(req.maxPages ?? 8)));
  const maxDepth = Math.max(1, Math.min(5, Math.trunc(req.maxDepth ?? 5)));
  const includeImageDataUris = req.includeImageDataUris !== false;

  const browser: Browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    // Run Smart Multi-Layer Archetype Crawl (default 5 levels) FIRST so heavy containers never OOM from
    // competing simultaneous Chromium navigations, then optionally enrich with dembrandt
    // when budget permits.
    const {
      rawPages: crawledPages,
      summaries,
      visualCoverage,
      headerScreenshotBase64,
      blockedByBotProtection: earlyChallenge,
    } = await crawlSitePages(browser, rootUrl, maxPages, maxDepth, req.auth);

    // Cloudflare challenge on the landing page: return right away so the UI shows manual onboarding.
    // shortcut: skips the sibling .com and HTTP fallbacks, which hit the same challenge for datacenter IPs.
    if (earlyChallenge) {
      const empty = aggregateExtractions(rootUrl, [], summaries, Date.now() - startedAt);
      return {
        ...empty,
        extractorEngine: "playwright",
        constraints: deriveControlConstraints(null, empty.buttons, empty.spacing.borderRadii),
        blockedByBotProtection: earlyChallenge,
        logos: { ...empty.logos, verification: empty.logos.verification ?? { verifiedBy: "heuristic" } },
      };
    }

    // Drop WAF/challenge/interstitial/empty-shell pages so they never pollute brand tokens or name
    let rawPages = crawledPages.filter((p) => !isBlockedOrInterstitialPage(p));
    let usableCoverage = rawPages.length > 0 ? visualCoverage : null;
    let effectiveHeaderScreenshot = rawPages.length > 0 ? headerScreenshotBase64 : undefined;
    let effectiveRootUrl = rootUrl;

    // If a regional domain (e.g. mercedes-benz.de) returned only a WAF/403 stub, retry the sibling .com brand site.
    if (rawPages.length === 0 && !req.auth) {
      const siblingCom = buildRegionalComFallbackUrl(rootUrl);
      if (siblingCom) {
        try {
          await assertPublicHost(siblingCom);
          const comCrawl = await crawlSitePages(browser, siblingCom, 1);
          const validComPages = comCrawl.rawPages.filter((p) => !isBlockedOrInterstitialPage(p));
          if (validComPages.length > 0) {
            rawPages = validComPages;
            summaries.push(...comCrawl.summaries);
            usableCoverage = comCrawl.visualCoverage;
            effectiveHeaderScreenshot = comCrawl.headerScreenshotBase64;
            effectiveRootUrl = siblingCom;
          }
        } catch {
          // Sibling .com unreachable or blocked; continue to HTTP fallback.
        }
      }
    }

    let baseAggregated = aggregateExtractions(effectiveRootUrl, rawPages, summaries, Date.now() - startedAt);

    // Only invoke optional dembrandt enrichment when explicitly requesting dark mode or when
    // our Playwright crawl missed core colors/logos/typography (avoids 15-40s Chromium hangs
    // on sites where Playwright + pixelCoverage already produced a complete extraction).
    const needsDembrandt =
      !req.auth &&
      rawPages.length > 0 &&
      (Boolean(req.includeDarkMode) ||
        baseAggregated.colors.length < 2 ||
        (!baseAggregated.logos.onLight && !baseAggregated.logos.onDark) ||
        baseAggregated.typography.length === 0);
    const remainingDembrandtBudget = 24_000 - (Date.now() - startedAt);
    const dembrandtOut =
      needsDembrandt && remainingDembrandtBudget >= 8_500
        ? await runDembrandtOnBrowser(browser, rootUrl.toString(), {
            includeDarkMode: Boolean(req.includeDarkMode),
            timeoutMs: Math.min(9_000, remainingDembrandtBudget - 2_000),
          }).catch(() => null)
        : null;

    // Fast SSR HTTP HTML fallback when Playwright fails, hits a WAF/interstitial, or misses header/JSON-LD brand logos
    const missingBrandLogo =
      baseAggregated.logos.all.length === 0 || (!baseAggregated.logos.onDark && !baseAggregated.logos.onLight);
    if (rawPages.length === 0 || missingBrandLogo) {
      const fallbackStartedAt = Date.now();
      let fallbackPage = await extractFastHttpHtmlFallback(effectiveRootUrl);
      if ((!fallbackPage || isBlockedOrInterstitialPage(fallbackPage)) && rawPages.length === 0) {
        const siblingCom = buildRegionalComFallbackUrl(effectiveRootUrl);
        if (siblingCom) {
          fallbackPage = await extractFastHttpHtmlFallback(siblingCom);
          if (fallbackPage && !isBlockedOrInterstitialPage(fallbackPage)) {
            effectiveRootUrl = siblingCom;
          }
        }
      }
      if (fallbackPage && !isBlockedOrInterstitialPage(fallbackPage)) {
        if (rawPages.length === 0) {
          rawPages.push(fallbackPage);
          summaries.push({
            url: fallbackPage.url,
            archetype: "landing",
            title: fallbackPage.title,
            status: "ok",
            durationMs: Date.now() - fallbackStartedAt,
            colorCount: fallbackPage.colors.length,
            logoCount: fallbackPage.logos.length,
            imageCount: fallbackPage.images.length,
          });
        } else if (fallbackPage.logos.length > 0) {
          rawPages[0] = {
            ...rawPages[0],
            title: rawPages[0].title || fallbackPage.title,
            siteName: rawPages[0].siteName || fallbackPage.siteName,
            description: rawPages[0].description || fallbackPage.description,
            logos: [...rawPages[0].logos, ...fallbackPage.logos],
            images: rawPages[0].images.length === 0 ? fallbackPage.images : rawPages[0].images,
          };
        }
        baseAggregated = aggregateExtractions(effectiveRootUrl, rawPages, summaries, Date.now() - startedAt);
      }
    }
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
    const aggregated = applyVisualCoverage(enriched, usableCoverage);

    // Inline safe data URIs (and real SVG markup for <img src="*.svg">) for logos, favicons & top 10 brand images
    // (remaining images up to 48 keep their clean HTTPS URLs so Firestore stays well under 1 MiB)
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
        ...(aggregated.favicons ?? []).slice(0, 8).map(async (fav) => {
          if (!fav.url || fav.url.startsWith("data:")) return;
          const fetched = await fetchSafeAsset(fav.url);
          if (fetched.svgMarkup) fav.svgMarkup = fetched.svgMarkup;
          if (fetched.dataUri) fav.dataUri = fetched.dataUri;
        }),
        ...aggregated.images.slice(0, 10).map(async (img) => {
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
          headerScreenshotBase64: effectiveHeaderScreenshot,
        },
        { apiKey: geminiKey }
      );
      if (selected) {
        return applyGeminiLogoDecision(canonical, selected.decision, selected.model);
      }
    }

    const blockedByBotProtection =
      rawPages.length === 0 ? detectBotProtectionInfo(crawledPages, rootUrl.toString()) : null;

    return {
      ...canonical,
      ...(blockedByBotProtection ? { blockedByBotProtection } : {}),
      logos: {
        ...canonical.logos,
        verification: canonical.logos.verification ?? { verifiedBy: "heuristic" },
      },
    };
  } finally {
    await Promise.all(browser.contexts().map((ctx) => ctx.close().catch(() => undefined))).catch(() => undefined);
    await Promise.race([
      browser.close().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2_500)),
    ]);
  }
}
