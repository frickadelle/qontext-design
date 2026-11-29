import type { BrandSystemProfile } from "../../apps/web/src/types/brandSystem";

/**
 * Merges newly discovered assets & icon metadata from a background 5-level deep crawl
 * into the latest saved BrandSystemProfile without clobbering user edits to tokens or copy.
 */
export function mergeDeepCrawlIntoProfile(
  current: BrandSystemProfile,
  deep: BrandSystemProfile
): BrandSystemProfile {
  // 1. Merge images (deduped by URL, preserving existing user curation/tags/exclusions)
  const existingImages = current.images ?? [];
  const seenImageUrls = new Set(existingImages.map((img) => img.url));
  const mergedImages = [...existingImages];
  for (const img of deep.images ?? []) {
    if (!seenImageUrls.has(img.url)) {
      seenImageUrls.add(img.url);
      mergedImages.push(img);
    }
  }

  // 2. Merge favicons (deduped by URL)
  const existingFavicons = current.favicons ?? [];
  const seenFaviconUrls = new Set(existingFavicons.map((f) => f.url));
  const mergedFavicons = [...existingFavicons];
  for (const fav of deep.favicons ?? []) {
    if (!seenFaviconUrls.has(fav.url)) {
      seenFaviconUrls.add(fav.url);
      mergedFavicons.push(fav);
    }
  }

  // 3. Merge UI icons (deduped by markup prefix)
  const existingIcons = current.icons ?? [];
  const seenIconKeys = new Set(existingIcons.map((ic) => ic.svgMarkup.slice(0, 120)));
  const mergedIcons = [...existingIcons];
  for (const ic of deep.icons ?? []) {
    const key = ic.svgMarkup.slice(0, 120);
    if (!seenIconKeys.has(key)) {
      seenIconKeys.add(key);
      mergedIcons.push(ic);
    }
  }

  // 4. Prefer richer iconStyle (especially if deep crawl discovered a reusable icon library)
  const mergedIconStyle =
    deep.iconStyle &&
    (!current.iconStyle ||
      (deep.iconStyle.library && !current.iconStyle.library) ||
      deep.iconStyle.count > current.iconStyle.count)
      ? {
          ...current.iconStyle,
          ...deep.iconStyle,
          count: Math.max(current.iconStyle?.count ?? 0, deep.iconStyle.count, mergedIcons.length),
        }
      : current.iconStyle;

  // 5. Merge font stylesheet URLs
  const mergedFonts = Array.from(
    new Set([...(current.fontStylesheetUrls ?? []), ...(deep.fontStylesheetUrls ?? [])])
  ).slice(0, 8);

  // 6. Merge tagged assets (deduped by id)
  const seenAssetIds = new Set(current.assets.map((a) => a.id));
  const mergedAssets = [...current.assets];
  for (const asset of deep.assets) {
    if (!seenAssetIds.has(asset.id)) {
      seenAssetIds.add(asset.id);
      mergedAssets.push(asset);
    }
  }

  return {
    ...current,
    images: mergedImages.slice(0, 48),
    ...(mergedFavicons.length > 0 ? { favicons: mergedFavicons.slice(0, 12) } : {}),
    ...(mergedIcons.length > 0 ? { icons: mergedIcons.slice(0, 32) } : {}),
    ...(mergedIconStyle ? { iconStyle: mergedIconStyle } : {}),
    ...(mergedFonts.length > 0 ? { fontStylesheetUrls: mergedFonts } : {}),
    assets: mergedAssets,
    deepCrawlStatus: "ready",
  };
}
