---
brand: "VfB Stuttgart"
id: "vfb"
source: "https://www.vfb.de/"
updated_at: "2026-11-28T23:01:26.692Z"
generator: "qontext-design"
tokens:
  primary: "#D30029"
  font_heading: "ziontrain_probold"
  voice_tone: "Direct, Confident, Clear"
  pronoun: "You-focused"
  heading_case: "Sentence case"
---

# VfB Stuttgart — DESIGN.md

> vfb.de Im offiziellen Webauftritt des VfB Stuttgart gibt es alle News und Infos zum fünffachen Deutschen Meister, den Shop, Tickets und zur MHP Arena.

## Colors
- **Background** (background): `#FFFFFF` — Primary page background (~58% rendered viewport)
- **Primary** (primary): `#D30029` — Dominant brand color (~6% viewport)
- **Accent** (accent): `#0D1A26` — CTA highlight (~1% viewport — use sparingly)
- **Surface** (surface): `#DAE0E3` — Card / section surface (~1% rendered viewport)

## Typography
- **Heading**: ziontrain_probold 900 · 32px/32px
- **Body**: ziontrain_prolight 400 · 13.6px/16px
- **Button**: ziontrain_probold 400 · 14px/normal
- **Display**: PrimaryFont 700 · 40px/44px

## Spacing & Radii
- **base-unit**: `8px` — Base layout grid step
- **control-radius**: `0px` — Buttons and inputs
- **card-radius**: `4px` — Cards and panels

## Brand Logo
- **On-light logo** (for light/white backgrounds — place on light surface with clear contrast): https://www.vfb.de/?proxy=img/logos/vfb-logo-facelift.png
- **Brand mark** (for light/white backgrounds — place on light surface with clear contrast): https://www.vfb.de/?proxy=img/logo_app.png

## Brand Imagery
Dynamic, high-energy European sports club photography blending crisp live-action match moments, focused studio athlete portraits, and clean modern team facility environments.

- **Lighting:** Powerful stadium floodlights with high contrast and crowd falloff for match scenes; balanced, clean studio lighting with soft shadows for portraits; natural ambient daylight for lifestyle.
- **Color:** Signature palette driven by bright scarlet red and crisp white, grounded by stadium greens, deep charcoal blacks, and muted neutral grays.
- **Composition:** Telephoto compression with shallow depth of field for on-pitch action; clean, eye-level framing for studio athlete portraits; dynamic wide and tilted angles for architectural spaces.
- **People:** Athletic, diverse professional football players displaying intense focus, teamwork, camaraderie, or confident relaxed smiles.
- **Settings:** World-class football stadiums under night lights, contemporary sleek locker rooms, clean photo studio setups, and authentic European city streets.
- **Mood:** Passionate, professional, unified, authentic, and modern athletic excellence.
- **Avoid:** heavy vintage filters · oversaturated unnatural colors · cheesy stock poses · extreme neon lighting · low-resolution broadcast screenshots
- **Image generation prompt:** Professional sports photography for a premier European football club. Dynamic athletic capture with tack-sharp subject focus and smooth background bokeh, illuminated by intense, directional stadium floodlighting or clean commercial studio fill. Distinctive color scheme emphasizing vibrant red and stark white uniforms contrasted against rich pitch green and deep charcoal tones. Composition captures genuine emotion, unity in huddles, and decisive athletic motion with authentic matchday atmosphere and cinematic sports realism.

References:
- **people** — football player kicking ball during a stadium match (1168×657): https://www.vfb.de/images/redaktion/images/profis/2627-Bildergalerien/02-Bundesliga/11-Frankfurt/26-11-28-BL_VfB-Frankfurt-007_Proemel_00000_fr_1168x657.jpeg
- **people** — three football players posing in team training gear (1168×657): https://www.vfb.de/images/redaktion/images/neues/Club/2026/ZAR-Premium-Partner/26-11-27-VfB_Premium-Partner_ZAR-001_00000_fr_1168x657.jpg
- **environment** — modern stadium locker room with hung team jerseys (631×355): https://www.vfb.de/images/redaktion/images/profis/2627-Bildergalerien/02-Bundesliga/11-Frankfurt/26-11-28-BL_VfB-Frankfurt-001_Kabine_00000_f_631x355.jpg
- **other** — faint club crest watermark on white background (1152×648): https://www.vfb.de/?proxy=img/platzhalter.jpg
- **environment** — branded recycling bins with blurred passerby in stadium (379×213): https://www.vfb.de/images/redaktion/images/neues/VfBfairplay/2026-2027/VfB-PreZero-B2CNL-Mu-lleimer_640x390_clean11_00000_x_352x198.png
- **people** — team huddle on pitch with waving flag (379×213): https://www.vfb.de/images/redaktion/images/streams/53114_82af0780-9a18-4619-bc59-c1c015477987_00000_x_352x198.jpg
- **people** — elevated view of football players in tight huddle (379×213): https://www.vfb.de/images/redaktion/images/streams/53064_753d7219-5f21-41a5-88f0-d73bbbd02b3f_00000_x_352x198.jpg
- **lifestyle** — two people sitting at an outdoor cafe table (379×213): https://www.vfb.de/images/redaktion/images/neues/VfB-Frauen/2026_2027/Stadion-aktuell/dk_L1040184_00000_x_352x198.jpg

## Voice & Copy
- **Tone:** Direct · Confident · Clear
- **Pronoun:** You-focused
- **Headings:** Sentence case
- **Top CTA verbs:** Sv · Deutsch · Login · Hier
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
- Override Primary accent: #D30029 (Verified primary CTA color)
- Override Control radius: 0–4px radius (Measured from live interactive controls)
- Use #D30029 as the signature brand color and primary highlight
- Anchor page canvas around #FFFFFF with clean neutral contrast
- Light-mode brand (71% light viewport) — do NOT build a dark-mode or black SaaS hero
- Icons: match the site's filled icon style in #D1002A instead of generic thin outline icons

### Social & Instagram (`/social`)
Adapt VfB Stuttgart's master palette, typography, logo, and imagery into thumb-stopping social formats with zero web chrome
- Formats: Instagram 4:5 (1080×1350), Instagram Square 1:1 (1080×1080), Story 9:16, LinkedIn Carousel
- Override Focal brand accent: #D30029 (High-recognition feed anchor color)
- Override Display headline scale: 44–64px bold mobile-first (max 6–8 words per slide) (Instant legibility on mobile feeds)
- Override Chrome & navigation: None (zero web navbar, links, or form inputs) (Native social visual composition)
- Override Safe margin: ≥ 56px outer safe zone (Prevents Instagram UI overlay clipping)
- Anchor feed slides with #D30029 and #FFFFFF for unmistakable brand recognition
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
