# Qontext Design — Team To-Dos by Feature & Track

> Derived directly from our kickoff + MVP review discussion. Pick a track/feature below, check the open questions, and iterate from here.

---

## Immediate Team Action (All Tracks)
- [ ] **Sync with Qontext team on-site** to validate:
  - View-Only / AI-First editing (external agent / sidebar agent) vs. editable component UI in Qontext?
  - Which "Brand in Action" demo proof excites them most?
- [ ] Align on minimal shared JSON / schema contract in `packages/schema/` so Track A, B, and C plug together cleanly.

---

## Track A — Web UI & Experience (`apps/web/`)
- [ ] **All Designs Dashboard:** Initial overview listing individual designs as cards (with categories like Website, Internal Tool, Comms) + `+ New Design` CTA.
- [ ] **Shared Brand Home:** Cross-design variables view (Logos: Light Mode, Dark Mode, Event/Messe; core brand colors; base tone of voice).
- [ ] **Per-Design Home & Inheritance UI:** Show extracted components/tokens/assets + clear controls/indicators for what is **inherited from Brand Home** vs. **diverged/overridden** in this design.
- [ ] **Contextual Mock Preview:** Render realistic mock page(s) with mock data using the extracted design (always in full page context, not isolated buttons) so users see what agents will produce.
- [ ] **Lean Iteration Flow (Research & Decide):**
  - Decide between: (a) clean distraction-free preview window with **Voice Mode**, (b) lightweight character-token tweaks (hex/font/radius), and/or (c) **"Edit in Claude Code / Codex"** handoff flow.
- [ ] **Audit View:** Surface contradictions & best-practice drift findings cleanly (remove generic redesign/editorial fluff).
- [ ] **Lean Connectors View:** Clean copy-paste panel for MCP, API, Skill, and Hook setup.

---

## Track B — Multi-Source Ingestion & Brand Data (`services/extractor/`)
- [ ] **Public Website Extraction (MVP Priority):** Reliable extraction of visual identity, components, logos (light/dark), typography, and tone of voice from any public URL (test on `finn.com` & `techeurope.io`).
- [ ] **Source-Agnostic Architecture:** Design ingestion interface so additional sources plug in cleanly (Figma links, GitHub repos / GitHub Sign-In, Claude Design artifacts, internal tools, brand PDFs/SVGs/docs).
- [ ] **Finished vs. Unfinished Detection:** Return a completeness/confidence signal so partial or rough sources automatically flag that iteration is needed.
- [ ] **Brand-Level vs. Design-Level Data Model in GCP:** Support shared Brand Home variables + per-design inheritance/divergence overrides stored in GCP.
- [ ] **Contradiction Detection Input:** Support comparing multiple sources (or tokens within a source) to feed the Audit tab.

---

## Track C — Brand in Action, Audit & Enforcement (`services/api/` + `packages/schema/`)
- [ ] **Distribution Layer:** Expose live brand/design context via **MCP Server**, **REST API** (per design / target), and exportable **Agent Skill**.
- [ ] **Smart Enforcement Hook:** Implement lightweight prompt classifier hook that stays silent on non-UI tasks and automatically injects compact, design-specific guidelines on UI/brand tasks.
- [ ] **Audit & Quality Verification:** Separate deterministic checks (colors, fonts, contrast, contradictions) from taste/voice checks that escalate to human review.
- [ ] **Write-Back Support (Optional/AI-First Loop):** Allow external agents (Claude Code / Codex) to update design tokens/rules back into Qontext via MCP/API.
- [ ] **Concrete Proof Use Case:** Research & build at least 1 unmistakable end-to-end demo (e.g., Before/After coding agent with Hook, Multi-Target Website vs. Internal Ops, or Brand Comms).
