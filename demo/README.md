# Qontext Design — Presentation Demo & A/B Testing Suite

Self-contained presentation hub and A/B testing benchmark assets for live demos.

## Quick Start

Open the master presentation hub directly in any browser (no server required):

```bash
open demo/index.html
```

## Structure

- [`demo/index.html`](index.html) — Master interactive hub (live HTML demos, campaign assets, links to all A/B testing reports, and the 50-company Gemini 4 Neon audit table).
- [`demo/assets/`](assets/) — Post-fix MEILLER Kipper live HTML demos (`#FEE54B` + `#343338`) and generated campaign visuals (Bauma 16:9 banner, TECTRIS 4:5 poster).
- [`demo/football/`](football/index.html) — Bundesliga side-by-side showcase: **VfB Stuttgart** (`#D30029`, `ziontrain_probold`) vs. **FC Bayern München** (`#ED0037`, `FCBayernSans`) — landing pages, 600px newsletters, and 4:5 matchday ads.
- [`demo/ab-testing/`](ab-testing/) — Reproducible A/B testing benchmarks comparing **Websearch OFF** vs. **Default (Agent Choice)** vs. **Default + Qontext**:
  - [`ab-testing/meiller-8-models/report.html`](ab-testing/meiller-8-models/report.html) — 8 models (`Gemini 3.8 Flash`, `Claude Haiku/Sonnet/Opus 5.5`, `Claude Fable 5.2`, `Gemini 4 Neon/Carbon/Hydrogen`) × 3 conditions (24 HTML pages).
  - [`ab-testing/meiller-novel/report.html`](ab-testing/meiller-novel/report.html) — Out-of-distribution formats: Black Friday Sale landing page (12 runs), 600px Ultra-Fanboy HTML newsletter (12 runs), and Nano Banana ad comparison.
  - [`ab-testing/social-ads/report.html`](ab-testing/social-ads/report.html) — 4 social ad campaigns (IG Feed 4:5, LinkedIn 1:1, Black Friday 1:1, IG Story 9:16), Baseline vs. Qontext `/social` spec.
  - [`ab-testing/sweep-50/neon-verified-50.json`](ab-testing/sweep-50/neon-verified-50.json) — 50-company live extraction audit verified and ranked by Gemini 4 Neon.
