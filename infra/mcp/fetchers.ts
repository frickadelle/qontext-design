/**
 * Focused, deterministic MCP fetchers for brand tokens, components, voice, and assets.
 */
import type { BrandSubLayer, BrandSystemProfile } from "../../apps/web/src/types/brandSystem";
import { renderBrandTokensCss } from "../brands/tokensCss";

function findSubLayer(profile: BrandSystemProfile, treePath?: string): BrandSubLayer | null {
  const clean = (treePath || "").trim();
  if (!clean || clean === "/") return null;
  return (
    profile.subLayers.find((s) => s.treePath === clean || clean.startsWith(`${s.treePath}/`)) ?? null
  );
}

export function buildLogoUrls(profile: BrandSystemProfile, origin?: string) {
  const base = (origin || "").replace(/\/+$/, "");
  const slug = encodeURIComponent(profile.id);
  return {
    ...(profile.logos?.onDark
      ? { onDark: profile.logos.onDark.imageUrl || `${base}/api/brands/${slug}/logos/dark.svg` }
      : {}),
    ...(profile.logos?.onLight
      ? { onLight: profile.logos.onLight.imageUrl || `${base}/api/brands/${slug}/logos/light.svg` }
      : {}),
    ...(profile.logos?.mark
      ? { mark: profile.logos.mark.imageUrl || `${base}/api/brands/${slug}/logos/mark.svg` }
      : {}),
  };
}

export function fetchBrandTokens(
  profile: BrandSystemProfile,
  args: Record<string, unknown>,
  origin?: string
) {
  const format = typeof args.format === "string" ? args.format : "css+json";
  const treePath = typeof args.treePath === "string" ? args.treePath : "/";
  const sub = findSubLayer(profile, treePath);
  const tokensCss = renderBrandTokensCss(profile, origin);
  const base = (origin || "").replace(/\/+$/, "");
  const slug = encodeURIComponent(profile.id);

  if (format === "css") {
    return {
      brandId: profile.id,
      treePath,
      tokensCssUrl: `${base}/api/brands/${slug}/tokens.css`,
      tokensCss,
    };
  }
  if (format === "dtcg") {
    return {
      brandId: profile.id,
      treePath,
      dtcgTokens: profile.dtcgTokens ?? null,
    };
  }
  return {
    brandId: profile.id,
    brandName: profile.master.brandName,
    treePath,
    tokensCssUrl: `${base}/api/brands/${slug}/tokens.css`,
    colors: profile.master.colors,
    typography: profile.master.typography,
    spacing: profile.master.spacing,
    constraints: sub?.constraints ?? profile.constraints ?? null,
    fontStylesheetUrls: profile.fontStylesheetUrls ?? [],
    fontAssets: (profile.fontAssets ?? []).map((f) => ({
      family: f.family,
      weight: f.weight,
      style: f.style,
      format: f.format,
      mediaUrl: f.mediaUrl,
    })),
    ...(sub ? { activeScope: { name: sub.name, treePath: sub.treePath, overrides: sub.overrides } } : {}),
    ...(format === "css+json" ? { tokensCss } : {}),
  };
}

export function fetchBrandComponents(profile: BrandSystemProfile, args: Record<string, unknown>) {
  const kind = typeof args.kind === "string" ? args.kind : "all";
  const treePath = typeof args.treePath === "string" ? args.treePath : "/";
  const includeSvgMarkup = args.includeSvgMarkup === true;
  const sub = findSubLayer(profile, treePath);

  const scopedAssets = (profile.assets ?? []).filter(
    (a) => a.treePath === "/" || a.treePath === treePath || treePath.startsWith(`${a.treePath}/`)
  );
  const buttons = scopedAssets.filter(
    (a) =>
      a.category === "component" &&
      (a.tags.some((t) => /button|cta|pill/i.test(t)) || /button|cta/i.test(a.title))
  );
  const patterns = scopedAssets.filter(
    (a) => a.category === "component" && !buttons.some((b) => b.id === a.id)
  );
  const motion = scopedAssets.filter((a) => a.category === "motion");
  const icons = (profile.icons ?? []).slice(0, 16).map((ic) => ({
    id: ic.id,
    name: ic.name,
    style: ic.style,
    colorHex: ic.colorHex,
    width: ic.width,
    height: ic.height,
    ...(includeSvgMarkup ? { svgMarkup: ic.svgMarkup } : {}),
  }));

  return {
    brandId: profile.id,
    treePath,
    constraints: sub?.constraints ?? profile.constraints ?? null,
    ...(sub ? { surfaceOverrides: sub.overrides, surfaceRules: sub.rules } : {}),
    ...(kind === "all" || kind === "button" ? { buttons } : {}),
    ...(kind === "all" || kind === "pattern" ? { patterns } : {}),
    ...(kind === "all" || kind === "motion" ? { motion } : {}),
    ...(kind === "all" || kind === "icon" ? { iconStyle: profile.iconStyle ?? null, icons } : {}),
  };
}

export function fetchBrandVoice(profile: BrandSystemProfile, args: Record<string, unknown>) {
  const treePath = typeof args.treePath === "string" ? args.treePath : "/";
  const channel = typeof args.channel === "string" ? args.channel : undefined;
  const sub = findSubLayer(profile, treePath);
  const { intent, brandName, tagline } = profile.master;
  const sig = intent.signals;

  const channelVoiceAll = sig?.channelVoice ?? {};
  const activeChannelVoice =
    channel && channel !== "all" ? channelVoiceAll[channel.toLowerCase()] ?? null : null;

  return {
    brandId: profile.id,
    brandName,
    tagline,
    treePath,
    ...(channel ? { channel } : {}),
    targetAudience: intent.targetAudience,
    brandValues: intent.brandValues,
    toneKeywords: intent.toneKeywords,
    pronoun: sig?.pronoun ?? null,
    headingCase: sig?.headingCase ?? null,
    ctaVerbs: sig?.ctaVerbs ?? [],
    avoid: sig?.avoid ?? [],
    axes: sig?.axes ?? [],
    examples: sig?.examples ?? [],
    voiceRules: intent.voiceRules,
    ...(activeChannelVoice ? { channelGuidance: activeChannelVoice } : {}),
    ...(Object.keys(channelVoiceAll).length > 0 ? { channelVoice: channelVoiceAll } : {}),
    ...(sub ? { activeScope: { name: sub.name, treePath: sub.treePath, goal: sub.goal, rules: sub.rules } } : {}),
  };
}

export function fetchBrandAssets(
  profile: BrandSystemProfile,
  args: Record<string, unknown>,
  origin?: string
) {
  const rawTypes = Array.isArray(args.types) ? args.types.map(String) : ["logos", "favicons", "fonts"];
  const want = new Set(rawTypes);
  const includeSvg = args.includeSvgMarkup === true;
  const urls = buildLogoUrls(profile, origin);

  const logoEntry = (variant: "onDark" | "onLight" | "mark", placementRule: string) => {
    const asset = profile.logos?.[variant];
    if (!asset) return null;
    return {
      surface: asset.surface,
      url: urls[variant],
      placementRule,
      ...(includeSvg && asset.svgMarkup ? { svgMarkup: asset.svgMarkup } : {}),
    };
  };

  return {
    brandId: profile.id,
    ...(want.has("logos")
      ? {
          logos: {
            onDark: logoEntry("onDark", "Place directly on dark or saturated brand surfaces; never inside a white box."),
            onLight: logoEntry("onLight", "Place on light/white surfaces with clear contrast."),
            mark: logoEntry("mark", "Compact brand mark for avatars, badges, or tight chrome."),
          },
        }
      : {}),
    ...(want.has("favicons")
      ? {
          favicons: (profile.favicons ?? []).map((f) => ({
            id: f.id,
            url: f.url,
            rel: f.rel,
            sizes: f.sizes,
            mimeType: f.mimeType,
          })),
        }
      : {}),
    ...(want.has("fonts")
      ? {
          fonts: {
            tokensCssUrl: `${(origin || "").replace(/\/+$/, "")}/api/brands/${encodeURIComponent(profile.id)}/tokens.css`,
            stylesheets: profile.fontStylesheetUrls ?? [],
            selfHosted: profile.fontAssets ?? [],
          },
        }
      : {}),
    ...(want.has("icons")
      ? {
          iconStyle: profile.iconStyle ?? null,
          icons: (profile.icons ?? []).slice(0, 16).map((ic) => ({
            id: ic.id,
            name: ic.name,
            style: ic.style,
            colorHex: ic.colorHex,
            width: ic.width,
            height: ic.height,
            ...(includeSvg ? { svgMarkup: ic.svgMarkup } : {}),
          })),
        }
      : {}),
  };
}
