import { describe, expect, it } from "bun:test";
import { aggregateExtractions } from "./aggregate";
import { classifyButtonSize } from "./components";
import type { RawPageExtraction } from "./domExtract";

describe("semantic button roles, component-scoped radii, and :root tokens", () => {
  it("classifies all 7 FINN-style button roles, sizes, component radii, and CSS variables", () => {
    const page: RawPageExtraction = {
      url: "https://finn.com/",
      title: "FINN — Auto Abo",
      description: "Car subscriptions.",
      links: [],
      colors: [
        { cssColor: "rgb(255, 255, 255)", usage: "background", area: 1_200_000 },
        { cssColor: "rgb(26, 26, 26)", usage: "text", area: 400_000 },
        { cssColor: "rgb(0, 114, 234)", usage: "button-bg", area: 18_000 },
      ],
      logos: [],
      typography: [],
      buttons: [
        {
          label: "Auto abonnieren",
          bgCss: "rgb(0, 114, 234)",
          textCss: "rgb(255, 255, 255)",
          borderCss: "",
          borderRadius: "2px",
          padding: "16px 32px",
          fontSize: "16px",
          fontWeight: "600",
          placement: "hero",
          heightPx: 56,
          widthPx: 190,
          hasIcon: true,
        },
        {
          label: "Details ansehen",
          bgCss: "rgb(26, 26, 26)",
          textCss: "rgb(255, 255, 255)",
          borderCss: "",
          borderRadius: "2px",
          padding: "8px 16px",
          fontSize: "16px",
          fontWeight: "600",
          placement: "main",
          heightPx: 40,
          widthPx: 150,
        },
        {
          label: "Filter",
          bgCss: "rgba(0, 0, 0, 0)",
          textCss: "rgb(26, 26, 26)",
          borderCss: "rgb(26, 26, 26)",
          borderRadius: "2px",
          padding: "8px 16px",
          fontSize: "12px",
          fontWeight: "600",
          placement: "main",
          heightPx: 32,
          widthPx: 96,
        },
        {
          label: "Abbrechen",
          bgCss: "rgba(0, 0, 0, 0)",
          textCss: "rgb(26, 26, 26)",
          borderCss: "",
          borderRadius: "2px",
          padding: "8px 16px",
          fontSize: "14px",
          fontWeight: "600",
          placement: "main",
          heightPx: 40,
          widthPx: 100,
        },
        {
          label: "Untermenü",
          bgCss: "rgba(0, 0, 0, 0)",
          textCss: "rgb(26, 26, 26)",
          borderCss: "",
          borderRadius: "2px",
          padding: "8px 12px",
          fontSize: "14px",
          fontWeight: "500",
          placement: "submenu",
          heightPx: 36,
          widthPx: 110,
        },
        {
          label: "Mehr erfahren",
          bgCss: "rgba(0, 0, 0, 0)",
          textCss: "rgb(26, 26, 26)",
          borderCss: "",
          borderRadius: "4px",
          padding: "0px 4px",
          fontSize: "14px",
          fontWeight: "600",
          placement: "main",
          heightPx: 22,
          widthPx: 110,
          underlined: true,
        },
        {
          label: "Next",
          bgCss: "rgba(0, 0, 0, 0)",
          textCss: "rgb(26, 26, 26)",
          borderCss: "rgb(26, 26, 26)",
          borderRadius: "48px",
          padding: "0px 0px",
          fontSize: "16px",
          fontWeight: "600",
          placement: "main",
          heightPx: 40,
          widthPx: 40,
          hasIcon: true,
          iconOnly: true,
        },
      ],
      radii: ["2px", "2px", "4px", "48px"],
      cardRadii: ["12px", "12px"],
      components: [
        {
          kind: "input",
          heightPx: 56,
          borderRadius: "2px",
          bgCss: "rgb(255, 255, 255)",
          textCss: "rgb(26, 26, 26)",
          borderCss: "rgb(233, 234, 236)",
          padding: "16px 22px",
          fontSize: "16px",
          fontWeight: "400",
        },
        {
          kind: "tab",
          heightPx: 46,
          borderRadius: "2px",
          bgCss: "rgb(248, 248, 248)",
          textCss: "rgb(26, 26, 26)",
          borderCss: "rgb(233, 234, 236)",
          padding: "12px 18px",
          fontSize: "16px",
          fontWeight: "600",
        },
        {
          kind: "badge",
          heightPx: 24,
          borderRadius: "4px",
          bgCss: "rgb(219, 235, 252)",
          textCss: "rgb(0, 114, 234)",
          padding: "2px 8px",
          fontSize: "12px",
          fontWeight: "400",
        },
      ],
      cssVariables: {
        "--color-primary": "#0072EA",
        "--radius-control": "2px",
      },
      images: [],
    };

    const result = aggregateExtractions(new URL("https://finn.com/"), [page], [], 600);
    const byLabel = new Map(result.buttons.map((b) => [b.label, b]));

    expect(byLabel.get("Auto abonnieren")?.role).toBe("primary-cta");
    expect(byLabel.get("Auto abonnieren")?.size).toBe("lg");
    expect(byLabel.get("Details ansehen")?.role).toBe("secondary");
    expect(byLabel.get("Details ansehen")?.size).toBe("md");
    expect(byLabel.get("Filter")?.role).toBe("outlined");
    expect(byLabel.get("Filter")?.size).toBe("sm");
    expect(byLabel.get("Abbrechen")?.role).toBe("ghost");
    expect(byLabel.get("Untermenü")?.role).toBe("nav-action");
    expect(byLabel.get("Mehr erfahren")?.role).toBe("text-action");
    expect(byLabel.get("Next")?.role).toBe("icon-circle");

    expect(result.componentRadii).toEqual({
      button: "2px",
      input: "2px",
      card: "12px",
      badge: "4px",
      circle: "48px",
    });

    expect(result.components?.map((c) => c.kind)).toEqual(["input", "tab", "badge"]);
    expect(result.cssVariables).toEqual({
      "--color-primary": "#0072EA",
      "--radius-control": "2px",
    });
    expect(classifyButtonSize(32)).toBe("sm");
    expect(classifyButtonSize(40)).toBe("md");
    expect(classifyButtonSize(56)).toBe("lg");
  });

  it("preserves rare primary-cta over frequent icon buttons and keeps circle radius strictly circular", () => {
    const iconBtns = Array.from({ length: 6 }, (_, i) => ({
      label: `Header icon ${i}`,
      bgCss: "rgba(0, 0, 0, 0)",
      textCss: `rgb(${20 + i}, 26, 26)`,
      borderCss: "rgb(255, 255, 255)",
      borderRadius: "2px",
      padding: "8px 8px",
      fontSize: "16px",
      fontWeight: "600",
      placement: "header" as const,
      heightPx: 40,
      widthPx: 40,
      hasIcon: true,
      iconOnly: true,
    }));

    const page: RawPageExtraction = {
      url: "https://finn.com/de-DE",
      title: "FINN",
      description: "",
      links: [],
      colors: [{ cssColor: "rgb(255, 255, 255)", usage: "background", area: 1_000_000 }],
      logos: [],
      typography: [],
      buttons: [
        ...iconBtns,
        ...iconBtns,
        {
          label: "Links",
          bgCss: "rgb(243, 243, 243)",
          textCss: "rgb(26, 26, 26)",
          borderCss: "",
          borderRadius: "9999px",
          padding: "8px 8px",
          fontSize: "16px",
          fontWeight: "600",
          placement: "main",
          heightPx: 48,
          widthPx: 48,
          hasIcon: true,
          iconOnly: true,
        },
        {
          label: "Auto entdecken",
          bgCss: "rgb(0, 114, 234)",
          textCss: "rgb(255, 255, 255)",
          borderCss: "",
          borderRadius: "2px",
          padding: "16px 32px",
          fontSize: "16px",
          fontWeight: "600",
          placement: "hero",
          heightPx: 56,
          widthPx: 180,
        },
      ],
      radii: ["2px", "9999px"],
      images: [],
    };

    const result = aggregateExtractions(new URL("https://finn.com/"), [page], [], 500);
    expect(result.buttons[0]?.role).toBe("primary-cta");
    expect(result.buttons[0]?.label).toBe("Auto entdecken");
    expect(result.buttons.filter((b) => b.role === "icon-circle").length).toBeLessThanOrEqual(2);
    expect(result.componentRadii?.button).toBe("2px");
    expect(result.componentRadii?.circle).toBe("9999px");
  });
});
