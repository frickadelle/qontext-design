# Brand / Design Context Platform: notes

Working notes for building a **brand and design-guideline layer on top of Qontext**, with **FINN as the first customer**.
Agents and humans: read this file first. Open `sources/` for details and `raw/` only to check a claim against the original words.

## Folder layout

```
notes/
├── README.md        ← synthesis: problem, concept, decisions, open questions (read first)
├── sources/         ← one structured note per transcript (frontmatter + TL;DR)
└── raw/             ← original transcripts, unedited (German speech-to-text)
```

**Adding a new transcript:** save it unedited as `raw/NN-<slug>.txt` → write `sources/NN-<slug>.md` in the same format (frontmatter, TL;DR, sections) → update the sections below and mark each new point with its source id.

## Glossary

| Term | Meaning |
|------|---------|
| **Qontext** | Context platform (company/product). Gives us feedback and would act as the data store. |
| **Claude Design** | Anthropic's design product, used as a reference point. Speech-to-text often writes "Cloud". |
| **FINN Spaces** | FINN's internal app platform. It has a Markdown design-system file and CI feedback to Claude Code. |
| **Master layer** | Brand identity shared by everything (fonts, core colours, tone, intent). |
| **Sub layer** | Rules for one environment or format that come from the master layer (internal tools, customer-facing, media). |
| **Design intent** | The original *why* behind the brand (target group → tone → visual rules). |
| **Downstream usage** | Agents (Claude Code, Codex, image generators, …) that create output and must follow the brand. |

## Problem

- Brands have a single design system, usually tuned for one context (e.g. a conversion-optimised checkout).
- When agents or designers apply it everywhere, it breaks in other contexts. Qontext's example: huge buttons in internal tools that need about 35 actions per page. [01]
- Today the guidelines live in a Markdown file per repo. Nobody can tell whether agents use it, and it can't change once and reach every agent. [01]

## The USP question (unresolved, most important)

> *Why is this better than one `design-system.md` per repo, or a Skill the agent follows?* [01]

Current best answer, from the sources:
1. **Capture the intent, not the artifact.** An onboarding flow pins down *why* the brand looks the way it does. Sub-layer rules come from that intent, so each context can look different and keep the same identity. [01]
2. **Change once, every agent knows.** One central store that all downstream agents read. [01]
3. **Verified usage.** Enforcement and telemetry show that agents actually used the guidelines, and that data improves them (feedback loop). [01][02]
4. **Visual and structured, not only Markdown.** Designers want to see images and moodboards. [01]

## Concept

### Three pillars (from Qontext) [01]
1. **Management platform.** Central brand guidelines that designers can edit.
2. **Downstream usage + feedback loop.** Every agent has access, usage is verified, and the data improves the brand.
3. **Onboarding / import.** Agentic or manual. Handles companies with no design system, a weak one or a strong one (FINN has two).

### Brand model [01][02]
```
Design intent (target group, tone, values)
        ↓
Master layer: identity (e.g. Inter + 3 colours ≈ FINN)
        ↓
Sub layers per environment / format:
  • Customer-facing: landing page, checkout   → easy to use, conversion
  • Internal tooling                           → fast, dense, many actions
  • Media / social: Instagram                  → imagery, mood
  • Product walkthroughs, presentations/slides → not yet covered
```

### Enforcement [02]
- MCP/API = **access**. It **does not enforce** use, because agents can skip it.
- **Hooks** = deterministic and live, before a PR.
- **Review bot** (CodeRabbit-style, with Qontext MCP access) or **CI check** = enforcement at PR or CI time.
- Prior art: Andre's Spaces prompt-telemetry hook, and the Spaces CI design check.

## Decisions so far

| # | Decision | Source |
|---|----------|--------|
| D1 | Don't rebuild Claude Design and don't copy Qontext's product. Use Qontext as the store. | [01] |
| D2 | FINN is the first case. | [01] |
| D3 | Starting with Markdown as the store is OK, if it is tied to onboarding and downstream usage. | [01] |
| D4 | Next step: an **MVP walkthrough**. Upload FINN URLs and assets, generate with a Gemini API model, and check the master and sub layers for the media, internal and customer-facing environments. | [02] |

## Open questions

| # | Question | Source |
|---|----------|--------|
| Q1 | What is the USP compared with a Markdown file or a Skill? Which proof would convince Qontext? | [01] |
| Q2 | Store shape: one structured interface, several separate frameworks per context, or both combined? | [01] |
| Q3 | How much should be editable inside the Qontext platform, and how much in our own UI? | [01] |
| Q4 | When a hook sees a design-related prompt, should it inject context, rewrite the prompt or prompt back? | [02] |
| Q5 | Live enforcement (hooks) vs. PR-time enforcement (review bot/CI): which first? | [02] |
| Q6 | How do we store and show imagery (moodboards, brand photos), not just text? | [01] |
| Q7 | How do we import FINN's two existing design systems? Should that be agentic, manual or both? | [01] |
| Q8 | Can the agent check its own output (screenshot vs. guideline, component references)? | [01] |

## Next actions (draft, owners TBD)

- [ ] MVP walkthrough: collect FINN URLs and design assets, then run a Gemini API generation (D4)
- [ ] Draft the master layer for FINN (intent, fonts, colours, tone)
- [ ] Draft 3 sub layers: internal tooling, customer-facing, media
- [ ] Look at Andre's Spaces telemetry hook as the base for enforcement and the feedback loop
- [ ] Write a one-paragraph answer to Q1 (USP) before the next Qontext touchpoint

## Transcription caveats

The sources are German speech-to-text. Likely mis-hearings: "Cloud" = **Claude**, "Fin Spaces" = **FINN Spaces**, "Tuning-Umgebung" = **Tooling**, "Kontext-Kontext-MCP" = **Qontext MCP**, "Marketing-Framework" = probably the **design/brand framework**. These names are uncertain: "Telly", "Sunny Squared", "Ryan is insane", "Tagblock", "Gemini API Creator".
