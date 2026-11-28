import type {
  ButtonPlacement,
  ButtonRole,
  ButtonSize,
  ComponentRadii,
  ExtractedButton,
  ExtractedComponentSpec,
} from "@qontext/schema";
import type { RawButtonSample, RawComponentSample, RawPageExtraction } from "./domExtract";

export interface ColorHelpers {
  parseCssColorToRgb: (css: string) => [number, number, number] | null;
  rgbToHex: (rgb: [number, number, number]) => string;
  colorSaturation: (rgb: [number, number, number]) => number;
}

function parsePx(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d+(?:\.\d+)?)\s*px$/i);
  if (!m?.[1]) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) ? val : null;
}

export function normalizeRadiusToken(raw: string): string {
  const m = raw.trim().match(/^(\d+(?:\.\d+)?(?:e\+\d+)?)\s*px$/i);
  if (m?.[1]) {
    const px = Number(m[1]);
    if (Number.isFinite(px)) {
      if (px >= 999) return "9999px";
      return `${Math.round(px)}px`;
    }
  }
  return raw.trim();
}

export function classifyButtonSize(heightPx?: number): ButtonSize | undefined {
  if (typeof heightPx !== "number" || !Number.isFinite(heightPx) || heightPx <= 0) return undefined;
  if (heightPx <= 34) return "sm";
  if (heightPx <= 46) return "md";
  return "lg";
}

export function classifyButtonRole(
  raw: RawButtonSample,
  bgHex: string,
  bgRgb: [number, number, number] | null,
  borderHex: string | undefined,
  colorSaturation: (rgb: [number, number, number]) => number
): { variant: ExtractedButton["variant"]; role: ButtonRole } {
  const isTransparent = bgHex === "transparent";
  const isSaturated = Boolean(bgRgb && colorSaturation(bgRgb) > 0.2);
  const placement: ButtonPlacement | undefined = raw.placement;
  const h = raw.heightPx ?? 0;
  const w = raw.widthPx ?? 0;
  const radiusPx = parsePx(raw.borderRadius) ?? 0;
  const isSquare = h > 0 && w > 0 && Math.abs(w - h) <= 8;
  const isCircleShape = isSquare && radiusPx >= Math.max(12, h / 2 - 2);

  const variant: ExtractedButton["variant"] = isTransparent
    ? borderHex
      ? "secondary"
      : "ghost"
    : isSaturated
      ? "primary"
      : "secondary";

  if (raw.iconOnly || isCircleShape) {
    return { variant, role: "icon-circle" };
  }
  if (isTransparent && !borderHex && raw.underlined) {
    return { variant: "ghost", role: "text-action" };
  }
  if ((placement === "nav" || placement === "submenu" || placement === "header") && isTransparent && !borderHex) {
    return { variant: "ghost", role: "nav-action" };
  }
  if (!isTransparent && (isSaturated || placement === "hero")) {
    return { variant: isSaturated ? "primary" : variant, role: "primary-cta" };
  }
  if (isTransparent && borderHex) {
    return { variant: "secondary", role: "outlined" };
  }
  if (isTransparent) {
    return { variant: "ghost", role: "ghost" };
  }
  return { variant: "secondary", role: "secondary" };
}

const ROLE_PRIORITY: ButtonRole[] = [
  "primary-cta",
  "secondary",
  "outlined",
  "ghost",
  "nav-action",
  "text-action",
  "icon-circle",
];

function isCircularButton(btn: ExtractedButton): boolean {
  const radiusPx = parsePx(btn.borderRadius) ?? 0;
  const minHalf = Math.max(12, (btn.heightPx ?? 24) / 2 - 2);
  return radiusPx >= minHalf;
}

export function aggregateButtons(rawPages: RawPageExtraction[], helpers: ColorHelpers): ExtractedButton[] {
  const buckets = new Map<string, ExtractedButton>();
  for (const page of rawPages) {
    for (const b of page.buttons) {
      const bgRgb = helpers.parseCssColorToRgb(b.bgCss);
      const fgRgb = helpers.parseCssColorToRgb(b.textCss);
      if (!fgRgb) continue;
      const bgHex = bgRgb ? helpers.rgbToHex(bgRgb) : "transparent";
      const fgHex = helpers.rgbToHex(fgRgb);
      const borderRgb = b.borderCss ? helpers.parseCssColorToRgb(b.borderCss) : null;
      const borderHex = borderRgb ? helpers.rgbToHex(borderRgb) : undefined;
      const { variant, role } = classifyButtonRole(b, bgHex, bgRgb, borderHex, helpers.colorSaturation);
      const size = classifyButtonSize(b.heightPx);
      const normRadius = normalizeRadiusToken(b.borderRadius);

      const key = `${role}:${size ?? "any"}:${bgHex}:${fgHex}:${borderHex ?? ""}:${normRadius}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        buckets.set(key, {
          variant,
          role,
          placement: b.placement,
          size,
          label: b.label,
          backgroundHex: bgHex,
          textHex: fgHex,
          borderHex,
          borderRadius: normRadius,
          padding: b.padding,
          fontSize: b.fontSize,
          fontWeight: b.fontWeight,
          heightPx: b.heightPx,
          widthPx: b.widthPx,
          hasIcon: b.hasIcon,
          iconOnly: b.iconOnly,
          underlined: b.underlined || undefined,
          boxShadow: b.boxShadow || undefined,
          count: 1,
        });
      }
    }
  }

  const allSorted = [...buckets.values()].sort((a, b) => b.count - a.count);
  const selected: ExtractedButton[] = [];
  const picked = new Set<ExtractedButton>();

  // Pass 1: guarantee at least 1 representative per semantic role (primary-cta first)
  for (const role of ROLE_PRIORITY) {
    if (selected.length >= 8) break;
    const match =
      role === "icon-circle"
        ? allSorted.find((b) => b.role === role && isCircularButton(b)) ?? allSorted.find((b) => b.role === role)
        : allSorted.find((b) => b.role === role);
    if (match && !picked.has(match)) {
      picked.add(match);
      selected.push(match);
    }
  }

  // Pass 2: fill remaining slots by frequency, capping icon-circle at 2 entries
  let iconCount = selected.filter((b) => b.role === "icon-circle").length;
  for (const btn of allSorted) {
    if (selected.length >= 8) break;
    if (picked.has(btn)) continue;
    if (btn.role === "icon-circle") {
      if (iconCount >= 2) continue;
      iconCount += 1;
    }
    picked.add(btn);
    selected.push(btn);
  }

  return selected;
}

function dominantRadius(values: string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const raw of values) {
    if (!raw || raw === "0px") continue;
    const norm = normalizeRadiusToken(raw);
    if (!/^\d+px$/.test(norm)) continue;
    counts.set(norm, (counts.get(norm) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function aggregateComponentRadii(
  rawPages: RawPageExtraction[],
  buttons: ExtractedButton[]
): ComponentRadii | undefined {
  const btnRadii = buttons.filter((b) => !isCircularButton(b)).map((b) => b.borderRadius);
  const circleRadii = buttons.filter((b) => isCircularButton(b)).map((b) => b.borderRadius);
  const inputRadii: string[] = [];
  const badgeRadii: string[] = [];
  const cardRadii: string[] = [];

  for (const page of rawPages) {
    for (const c of page.components ?? []) {
      if (c.kind === "input" && c.borderRadius) inputRadii.push(c.borderRadius);
      if (c.kind === "badge" && c.borderRadius) badgeRadii.push(c.borderRadius);
    }
    for (const r of page.cardRadii ?? []) cardRadii.push(r);
  }

  const out: ComponentRadii = {
    button: dominantRadius(btnRadii),
    input: dominantRadius(inputRadii),
    card: dominantRadius(cardRadii),
    badge: dominantRadius(badgeRadii),
    circle: dominantRadius(circleRadii),
  };
  return Object.values(out).some(Boolean) ? out : undefined;
}

export function aggregateComponents(
  rawPages: RawPageExtraction[],
  helpers: ColorHelpers
): ExtractedComponentSpec[] | undefined {
  const buckets = new Map<string, ExtractedComponentSpec>();
  for (const page of rawPages) {
    for (const c of page.components ?? []) {
      const bgRgb = c.bgCss ? helpers.parseCssColorToRgb(c.bgCss) : null;
      const fgRgb = c.textCss ? helpers.parseCssColorToRgb(c.textCss) : null;
      const borderRgb = c.borderCss ? helpers.parseCssColorToRgb(c.borderCss) : null;
      const bgHex = bgRgb ? helpers.rgbToHex(bgRgb) : undefined;
      const textHex = fgRgb ? helpers.rgbToHex(fgRgb) : undefined;
      const borderHex = borderRgb ? helpers.rgbToHex(borderRgb) : undefined;
      const radius = c.borderRadius ? normalizeRadiusToken(c.borderRadius) : undefined;
      const key = `${c.kind}:${c.heightPx ?? 0}:${radius ?? ""}:${bgHex ?? ""}:${borderHex ?? ""}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        buckets.set(key, {
          kind: c.kind,
          heightPx: c.heightPx,
          borderRadius: radius,
          backgroundHex: bgHex,
          textHex,
          borderHex,
          padding: c.padding,
          fontSize: c.fontSize,
          fontWeight: c.fontWeight,
          count: 1,
        });
      }
    }
  }

  const out: ExtractedComponentSpec[] = [];
  for (const kind of ["input", "tab", "badge"] as const) {
    const top = [...buckets.values()]
      .filter((c) => c.kind === kind)
      .sort((a, b) => b.count - a.count)
      .slice(0, 2);
    out.push(...top);
  }
  return out.length > 0 ? out : undefined;
}

export function aggregateCssVariables(rawPages: RawPageExtraction[]): Record<string, string> | undefined {
  const merged: Record<string, string> = {};
  for (const page of rawPages) {
    for (const [k, v] of Object.entries(page.cssVariables ?? {})) {
      if (Object.keys(merged).length >= 40) break;
      if (!(k in merged) && v.trim()) merged[k] = v.trim();
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

export type { RawComponentSample };
