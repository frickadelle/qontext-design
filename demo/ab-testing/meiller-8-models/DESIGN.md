---
brand: "MEILLER Kipper"
id: "meiller"
source: "https://www.meiller.com/"
updated_at: "2026-11-28T21:31:08.634Z"
generator: "qontext-design"
tokens:
  primary: "#8C8138"
  font_heading: "Teko"
  voice_tone: "Direct, Confident, Clear"
  pronoun: "You-focused"
  heading_case: "Sentence case"
---

# MEILLER Kipper — DESIGN.md

> Seit dem Jahr 1850 steht der Name MEILLER für qualitativ hochwertige Kippaufbauten und Kippanhänger. Überzeugen Sie sich selbst von unserem Angebot.

## Colors
- **Primary** (primary): `#8C8138` — Dominant brand color (~4% viewport)
- **Background** (background): `#FFFFFF` — Primary page background
- **Foreground** (foreground): `#000000` — Primary body text
- **Secondary** (secondary): `#343338` — Dembrandt palette (~79% rendered viewport)
- **Accent** (accent): `#FEE54B` — CTA highlight (~1% viewport — use sparingly)
- **Secondary 6** (secondary): `#EEE544` — Dembrandt palette
- **Secondary 7** (secondary): `#818085` — Dembrandt palette (~1% rendered viewport)
- **Primary 8** (primary): `#434248` — Primary brand & CTA accent

## Typography
- **Display**: Teko 500 · 50px/50px
- **Heading**: Teko 400 · 34px/34px
- **Body**: Barlow 400 · 18px/27px
- **Button**: Teko 600 · 14px/16.8px

## Spacing & Radii
- **base-unit**: `8px` — Base layout grid step
- **control-radius**: `0px` — Buttons and inputs
- **card-radius**: `8px` — Cards and panels

## Brand Logo
- **On-dark / brand-bar logo** (for dark or saturated brand backgrounds — place directly on dark/brand surface, never inside a white box): https://www.meiller.com/assets/images/logo/logo-meiller.svg
- **Brand mark** (verify contrast against the target background before placing): https://www.meiller.com/assets/meta/touch-icons/safari-pinned-tab.svg

## Brand Imagery
- **hero** (2551×1053): https://www.meiller.com/media/_processed_/2/d/csm_keyvisual-tectris-tectrum-trigenius-2560x1440_5df81cea46.png
- **hero** (2552×1053): https://www.meiller.com/media/_processed_/b/c/csm_news-termine_2560x1440_3bd156a1df.png
- **hero** (2552×1053): https://www.meiller.com/media/_processed_/1/1/csm_kontakt-service_2560x1440_89f37820f1.png
- **hero** (2552×1053): https://www.meiller.com/media/_processed_/0/9/csm_login_2560x1440_3079a360d8.png

## Voice & Copy
- **Tone:** Direct · Confident · Clear
- **Pronoun:** You-focused
- **Headings:** Sentence case
- **Top CTA verbs:** Mehr · Zum · Click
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
- Override Primary accent: #8C8138 (Verified primary CTA color)
- Override Control height: 34–60px controls (Measured from live interactive controls)
- Override Control radius: 0–0px radius (Measured from live interactive controls)
- Use #8C8138 as the signature brand color and primary highlight
- Anchor page canvas around #FFFFFF with clean neutral contrast
- Icons: match the site's filled icon style in #FFFFFF instead of generic thin outline icons

### Social & Instagram (`/social`)
Adapt MEILLER Kipper's master palette, typography, logo, and imagery into thumb-stopping social formats with zero web chrome
- Formats: Instagram 4:5 (1080×1350), Instagram Square 1:1 (1080×1080), Story 9:16, LinkedIn Carousel
- Override Focal brand accent: #8C8138 (High-recognition feed anchor color)
- Override Display headline scale: 44–64px bold mobile-first (max 6–8 words per slide) (Instant legibility on mobile feeds)
- Override Chrome & navigation: None (zero web navbar, links, or form inputs) (Native social visual composition)
- Override Safe margin: ≥ 56px outer safe zone (Prevents Instagram UI overlay clipping)
- Anchor feed slides with #8C8138 and #FFFFFF for unmistakable brand recognition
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
