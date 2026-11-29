import type { RawPageExtraction } from "./domExtract";

export interface IconLibraryMeta {
  id: string;
  name: string;
  packageName: string;
  url: string;
  recyclable: true;
}

export const ICON_LIBRARY_CATALOG: Record<string, IconLibraryMeta> = {
  "google-material-symbols": {
    id: "google-material-symbols",
    name: "Google Material Symbols",
    packageName: "material-symbols",
    url: "https://fonts.google.com/icons",
    recyclable: true,
  },
  "google-material-icons": {
    id: "google-material-icons",
    name: "Google Material Icons",
    packageName: "material-icons",
    url: "https://fonts.google.com/icons",
    recyclable: true,
  },
  lucide: {
    id: "lucide",
    name: "Lucide",
    packageName: "lucide-react",
    url: "https://lucide.dev/icons",
    recyclable: true,
  },
  fontawesome: {
    id: "fontawesome",
    name: "Font Awesome",
    packageName: "@fortawesome/fontawesome-free",
    url: "https://fontawesome.com/icons",
    recyclable: true,
  },
  heroicons: {
    id: "heroicons",
    name: "Heroicons",
    packageName: "@heroicons/react",
    url: "https://heroicons.com",
    recyclable: true,
  },
  phosphor: {
    id: "phosphor",
    name: "Phosphor Icons",
    packageName: "@phosphor-icons/react",
    url: "https://phosphoricons.com",
    recyclable: true,
  },
  tabler: {
    id: "tabler",
    name: "Tabler Icons",
    packageName: "@tabler/icons-react",
    url: "https://tabler.io/icons",
    recyclable: true,
  },
  "bootstrap-icons": {
    id: "bootstrap-icons",
    name: "Bootstrap Icons",
    packageName: "bootstrap-icons",
    url: "https://icons.getbootstrap.com",
    recyclable: true,
  },
  remixicon: {
    id: "remixicon",
    name: "Remix Icon",
    packageName: "remixicon",
    url: "https://remixicon.com",
    recyclable: true,
  },
  feather: {
    id: "feather",
    name: "Feather Icons",
    packageName: "feather-icons",
    url: "https://feathericons.com",
    recyclable: true,
  },
  radix: {
    id: "radix",
    name: "Radix Icons",
    packageName: "@radix-ui/react-icons",
    url: "https://www.radix-ui.com/icons",
    recyclable: true,
  },
  iconify: {
    id: "iconify",
    name: "Iconify",
    packageName: "@iconify/react",
    url: "https://icon-sets.iconify.design",
    recyclable: true,
  },
};

export interface DetectedIconLibrary {
  library: string;
  libraryPackage: string;
  libraryUrl: string;
  recyclable: true;
}

const SVG_SIGNATURE_PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  { id: "lucide", pattern: /\blucide(?:-[a-z0-9-]+)?\b/i },
  { id: "fontawesome", pattern: /\bsvg-inline--fa\b|\bfa-(?:solid|regular|light|brands|duotone|thin)\b/i },
  { id: "tabler", pattern: /\bicon-tabler\b|\bti-[a-z0-9-]+\b/i },
  { id: "feather", pattern: /\bfeather(?:-[a-z0-9-]+)?\b/i },
  { id: "heroicons", pattern: /\bheroicon\b|data-slot=["']icon["']/i },
  { id: "phosphor", pattern: /\bph-(?:bold|duotone|fill|light|regular|thin)\b/i },
  { id: "bootstrap-icons", pattern: /\bbi\s+bi-[a-z0-9-]+\b/i },
  { id: "remixicon", pattern: /\bri-[a-z0-9-]+-(?:line|fill)\b/i },
  { id: "google-material-symbols", pattern: /\bmaterial-symbols-(?:outlined|rounded|sharp)\b/i },
  { id: "google-material-icons", pattern: /\bmaterial-icons(?:-(?:outlined|round|sharp|two-tone))?\b/i },
  { id: "iconify", pattern: /\biconify\b/i },
];

export function detectIconLibrary(pages: RawPageExtraction[]): DetectedIconLibrary | undefined {
  const votes = new Map<string, number>();
  const addVote = (id: string, weight = 1) => {
    if (!ICON_LIBRARY_CATALOG[id]) return;
    votes.set(id, (votes.get(id) ?? 0) + weight);
  };

  for (const page of pages) {
    for (const hint of page.iconLibraryHints ?? []) {
      addVote(hint, 3);
    }

    for (const sheetUrl of page.fontStylesheetUrls ?? []) {
      if (/Material\+Symbols/i.test(sheetUrl)) addVote("google-material-symbols", 4);
      else if (/Material\+Icons|fonts\.googleapis\.com\/icon/i.test(sheetUrl)) addVote("google-material-icons", 4);
    }

    for (const ic of page.icons ?? []) {
      const hay = `${ic.className ?? ""} ${ic.svgMarkup.slice(0, 320)}`;
      for (const sig of SVG_SIGNATURE_PATTERNS) {
        if (sig.pattern.test(hay)) {
          addVote(sig.id, 2);
          break;
        }
      }
    }
  }

  const winnerId = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!winnerId) return undefined;
  const meta = ICON_LIBRARY_CATALOG[winnerId];
  if (!meta) return undefined;

  return {
    library: meta.name,
    libraryPackage: meta.packageName,
    libraryUrl: meta.url,
    recyclable: meta.recyclable,
  };
}
