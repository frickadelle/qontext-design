---
brand: "Ritter Sport"
id: "ritter-sport"
source: "https://www.ritter-sport.com/de"
updated_at: "2026-11-29T01:29:22.881Z"
generator: "qontext-design"
tokens:
  primary: "#182462"
  font_heading: "FuturaRS20_el_light"
  voice_tone: "Direct, Confident, Clear"
  pronoun: "You-focused"
  heading_case: "Uppercase display"
---

# Ritter Sport — DESIGN.md

> Die Schokoladenseite im Internet: Alles zu Produkten, Unternehmen, Shops, Aktionen und allen Themen rund um Ritter Sport.

## Colors
- **Background** (background): `#EEEEEE` — Primary page background (~8% rendered viewport)
- **Foreground** (foreground): `#150D98` — Primary body text
- **Primary** (primary): `#182462` — Primary brand & CTA accent
- **Accent** (accent): `#013063` — Secondary brand highlight
- **Surface** (surface): `#D7DDE9` — Card / section surface (~6% rendered viewport)
- **Border** (border): `#DADADA` — Hairline dividers & inputs (~2% rendered viewport)

## Typography
- **Heading**: FuturaRS20_el_light 400 · 108px/108px
- **Body**: FuturaRS20_EL_Light 300 · 48px/57.6px
- **Button**: FuturaRS20_EL_Bold 400 · 16px/normal
- **Display**: FuturaRS20_el_Bold 400 · 128px/128px

## Spacing & Radii
- **base-unit**: `8px` — Base layout grid step
- **control-radius**: `1px` — Buttons and inputs

## Brand Logo
- **On-light logo** (for light/white backgrounds — place on light surface with clear contrast): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/2019_Ritter+Sport_Logo+4C.svg
- **Brand mark** (for light/white backgrounds — place on light surface with clear contrast): http://qontext-core-333429242603.europe-west3.run.app/api/brands/ritter-sport/logos/mark.svg

## Brand Imagery
Crisp studio packshots featuring colorful square chocolate packaging layered over radial fanned wrappers.

- **Lighting:** Bright, uniform high-key commercial studio light with soft, controlled highlights on foil and plastic packaging.
- **Color:** Vibrant, highly saturated primary and secondary hues highlighting a diverse spectrum of packaging colors.
- **Composition:** Centered, straight-on top-down or front view with symmetrical pinwheel layering of rectangular packs.
- **People:** Generally absent; products remain the primary focus.
- **Settings:** Clean seamless white studio background.
- **Mood:** Playful, appetizing, clean, and vibrant.
- **Avoid:** dull colors · cluttered backgrounds · dark shadows · harsh glare · tilted perspectives
- **Image generation prompt:** Commercial studio product photography, a square chocolate bar wrapper centered against a clean white background, layered over a symmetrical pinwheel fan of vibrant multicolored chocolate packages. Even, bright commercial lighting, crisp details, vivid saturated colors, clean packaging design.

References:
- **lifestyle** — Sloth and cocoa farmers surrounding a branded chocolate display board (1920×1079): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/opt/2026_edg-Website-Startseite-1920w.jpg
- **product** — Dark raspberry pistachio chocolate wrapper on fanned colorful packs (1920×1920): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/category-edelkakaoklasse-405e3c30.webp
- **product** — Red marzipan chocolate bar package on fanned colorful packs (1920×1920): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/Colorful-Variety_productslider-DE-1bdb51d0.webp
- **product** — Cookie Duo chocolate bar package centered on fanned wrappers (1920×1920): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/ritter-sport-category-duo-447daf1f-820cd510-73ff69c8.webp
- **product** — Winter edition white spekulatius chocolate package on fanned wrappers (1920×1920): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/category_winter-685b0ff4.webp
- **product** — Yellow crunchy peanut chocolate package on fanned wrappers (1920×1920): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/category-protein-2026.webp
- **product** — Cyan vegan tropical coconut chocolate package on fanned wrappers (1920×1920): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/category-vegan-26.webp
- **product** — Blue Jamaica Rum chocolate pouch on fanned wrappers (1920×1920): https://irp.cdn-website.com/6cb74a62/dms3rep/multi/kategorie-knusperstueck-25-2c5d062e.webp

## Voice & Copy
- **Tone:** Direct · Confident · Clear
- **Pronoun:** You-focused
- **Headings:** Uppercase display
- **Top CTA verbs:** Entdecke · Protein · Mehr · Unsere · Icon-button · Blog
- **Avoid:** Generic off-brand placeholder copy · Unrelated foreign color palettes
- Match the brand's bold uppercase display headlines where appropriate
- Lead with concrete product facts and concise labels

## Visual & Anti-Slop Guidelines
- Preserve the brand's actual light/dark canvas balance; never force a dark SaaS hero onto a light-mode brand.
- Avoid generic AI template tropes (invented 3-column KPI stat strips, eyebrow status dots, floating badges over text-bearing photos).
- Render wide panoramic hero banners full-width; never hide a white logo inside a white container.

## Scoped Surfaces
### Customer Web (`/customer-web`)
Match the live customer-facing visual language measured from production pages
- Formats: Desktop, Mobile
- Override Primary accent: #182462 (Verified primary CTA color)
- Override Control radius: 0–1px radius (Measured from live interactive controls)
- Use #182462 as the signature brand color and primary highlight
- Anchor page canvas around #EEEEEE with clean neutral contrast
- Icons: match the site's filled icon style in #000000 instead of generic thin outline icons

### Social & Instagram (`/social`)
Adapt Ritter Sport's master palette, typography, logo, and imagery into thumb-stopping social formats with zero web chrome
- Formats: Instagram 4:5 (1080×1350), Instagram Square 1:1 (1080×1080), Story 9:16, LinkedIn Carousel
- Override Focal brand accent: #182462 (High-recognition feed anchor color)
- Override Display headline scale: 44–64px bold mobile-first (max 6–8 words per slide) (Instant legibility on mobile feeds)
- Override Chrome & navigation: None (zero web navbar, links, or form inputs) (Native social visual composition)
- Override Safe margin: ≥ 56px outer safe zone (Prevents Instagram UI overlay clipping)
- Anchor feed slides with #182462 and #EEEEEE for unmistakable brand recognition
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
