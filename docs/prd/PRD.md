# Qontext Design — Problem & Product Overview (PRD)

> **Challenge:** Qontext — *Brand as Software* (Big Berlin Hack)
> **Status:** Updated after team MVP review (pre-Qontext feedback session)
> **Philosophy:** Intentionally lean, problem-first, and open on technical execution so each track has room to research and build.

---

## 1. Core Pain Points We Solve

1. **Brand taste is fragmented or tacit:** Design lives across websites, Figma, GitHub repos, Claude Design artifacts, internal tools, and PDFs — never in one living source of truth.
2. **Finished vs. unfinished reality:** Companies rarely have a clean, complete design system. Some have an existing site/brand, some have contradictions across sources, and some have partial/unfinished designs that need iteration.
3. **Agents ignore static brand docs:** Markdown files in GitHub get skipped or overwritten; tools like Claude Design are isolated silos that don't feed other company agents.
4. **One company, multiple designs:** A public website (conversion), an internal ops tool (efficiency), and customer comms all share core brand DNA (logo, core colors, base voice) while diverging in layout and density.
5. **Don't rebuild Figma:** Teams in 2026+ don't want another heavy drag-and-drop UI editor inside Qontext. Brand maintenance should be **AI-first, lean, and connector-driven**.

---

## 2. Product Structure (Current Team Alignment)

### Top-Level: **Designs Dashboard + Shared Brand Home**
- **All Designs Dashboard:** Visual overview of all company designs (e.g., *Public Website*, *Internal Ops*, *Comms*), filterable by category, plus `+ New Design`.
- **Shared Brand Home (Global):** Cross-design assets & variables defined once (Logo variants: Light Mode, Dark Mode, Print/Event; core brand colors; base tone of voice).
- **Inheritance & Divergence:** Individual designs branch from the Shared Brand Home (or Main Design), explicitly choosing what to **inherit** vs. where to **diverge**. Assets/components can live at Brand-level, Design-level, or both.

### Inside a Design (Lean Core Areas)
1. **Onboarding & Source Extraction (No Source Limitation):**
   - Ingest from anywhere design lives: Public Website URL, Figma link, GitHub repo, Claude Design artifact, internal tools, PDFs/brand files, or from scratch.
   - Distinguish **Finished** (extract → preview → lock) vs. **Unfinished / Partial** (enter guided iteration).
2. **Design Home & Contextual Preview:**
   - Shows what was extracted (components, typography, colors, assets) and renders **realistic mock pages / mock data** so users see how an agent will actually apply the design *in full page context* (never isolated buttons).
   - **Lean AI-First Editing (Not Figma):** Keep finished designs mostly locked (at most lightweight character-token tweaks like primary hex/radius/font). For deeper edits or unfinished designs: lean distraction-free preview + **Voice Mode** OR handoff to external agents (**"Edit in Claude Code / Codex"**) that sync changes back into Qontext.
3. **Audit (Contradictions & Drift):**
   - Analyze the design system against best practices and flag **contradictions or drift** (e.g., conflicting colors/styles across sources or outputs) — drop generic "editorial redesign" fluff.
4. **Brand in Action (Lean Connectors & Enforcement):**
   - Simple copy-paste / org-wide distribution via **MCP, API, Skills, and non-annoying Enforcement Hooks** so production agents always apply the brand.

**Baseline Foundation:** Google Cloud Platform (GCP) + Gemini API. All technical implementation details remain open per track.

---

## 3. Team Tracks

| Track | Repo Area | Focus |
|---|---|---|
| **Track A — Web UI** | `apps/web/` | Designs Dashboard, Shared Brand Home, Design Home + contextual mock preview, lean Audit & Connectors UI |
| **Track B — Ingestion & Data** | `services/extractor/` | Multi-source extraction (starting with URLs + expandable sources), finished vs. unfinished detection, GCP persistence |
| **Track C — Action & Enforcement** | `services/api/` + `packages/schema/` | MCP/API/Skill delivery, non-annoying enforcement hook, contradiction/quality verification & end-to-end proof use case |
