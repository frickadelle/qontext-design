---
brand: "FC Bayern München"
id: "fcbayern"
source: "https://fcbayern.com/de"
updated_at: "2026-11-28T23:00:58.333Z"
generator: "qontext-design"
tokens:
  primary: "#ED0037"
  font_heading: "FCBayernSans"
  voice_tone: "Direct, Confident, Clear"
  pronoun: "You-focused"
  heading_case: "Sentence case"
---

# FC Bayern München — DESIGN.md

> Design system extracted from fcbayern.com

## Colors
- **Background** (background): `#FFFFFF` — Primary page background (~97% rendered viewport)
- **Foreground** (foreground): `#050505` — Primary body text
- **Primary** (primary): `#ED0037` — Primary brand & CTA accent

## Typography
- **Display**: FCBayernSans 700 · 24px/normal
- **Body**: FCBayernSans 400 · 16px/normal
- **Button**: FCBayernSans 600 · 16px/16px

## Spacing & Radii
- **base-unit**: `8px` — Base layout grid step
- **control-radius**: `4px` — Buttons and inputs

## Voice & Copy
- **Tone:** Direct · Confident · Clear
- **Pronoun:** You-focused
- **Headings:** Sentence case
- **Top CTA verbs:** Zur · Bugreport
- **Avoid:** Generic off-brand placeholder copy · Unrelated foreign color palettes
- Use clean, scannable heading hierarchy matching the extracted typography
- Lead with concrete product facts and concise labels

## Visual & Anti-Slop Guidelines
- Preserve the brand's actual light/dark canvas balance; never force a dark SaaS hero onto a light-mode brand.
- Avoid generic AI template tropes (invented 3-column KPI stat strips, eyebrow status dots, floating badges over text-bearing photos).
- Render wide panoramic hero banners full-width; never hide a white logo inside a white container.

## Scoped Surfaces
### Customer Web (`/customer-web`)
Match the live customer-facing visual language measured from production pages
- Formats: Desktop, Mobile
- Override Primary accent: #ED0037 (Verified primary CTA color)
- Override Control radius: 4–4px radius (Measured from live interactive controls)
- Use #ED0037 as the signature brand color and primary highlight
- Anchor page canvas around #FFFFFF with clean neutral contrast
- Light-mode brand (99% light viewport) — do NOT build a dark-mode or black SaaS hero

### Social & Instagram (`/social`)
Adapt FC Bayern München's master palette, typography, logo, and imagery into thumb-stopping social formats with zero web chrome
- Formats: Instagram 4:5 (1080×1350), Instagram Square 1:1 (1080×1080), Story 9:16, LinkedIn Carousel
- Override Focal brand accent: #ED0037 (High-recognition feed anchor color)
- Override Display headline scale: 44–64px bold mobile-first (max 6–8 words per slide) (Instant legibility on mobile feeds)
- Override Chrome & navigation: None (zero web navbar, links, or form inputs) (Native social visual composition)
- Override Safe margin: ≥ 56px outer safe zone (Prevents Instagram UI overlay clipping)
- Anchor feed slides with #ED0037 and #FFFFFF for unmistakable brand recognition
- Zero web navigation bars, footers, or form inputs — compose pure visual campaign slides
- Keep copy punchy (one clear hook + one focal visual per slide) and place the real logo cleanly in a corner safe zone

### Internal Tooling (`/internal-tooling`)
Higher information density for internal operators while keeping brand palette and typography
- Formats: Desktop 1440px+
- Override Control height: 28–32px controls (Compact density for data tables and forms)
- Override Control radius: 6–8px radius (Crisp operator controls)
- Keep tables scannable with tabular numerals
- Use one accent for primary actions

## Post-Generation Self-Check
After generating UI or visual media, visually inspect the rendered output against the tokens and reference assets above (using a VLM or screenshot check when available) before delivering:
- **Logo fidelity:** Verify the rendered logo matches the provided reference asset and surface polarity — never approximate or hallucinate logos from memory.
- **Spec fidelity:** Verify colors, corner radii, shadows, typography, and casing match the extracted tokens with no unrequested visual effects (such as extra rounding or text drop-shadows) that contradict the spec.
- **Targeted revision:** If any mismatch is detected, run one focused revision pass to fix the specific deviations before returning the final output.
