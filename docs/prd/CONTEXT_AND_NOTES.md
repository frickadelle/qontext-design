# Qontext Design — Full Context Summary & Team Discussion Notes

> **Purpose:** Complete summarized context from our first hour of brainstorming, research, and team MVP review — so every team member (and coding agent) has the full picture before building or talking to Qontext.

---

## 1. Hackathon Challenge Summary (Qontext — *Brand as Software*)
- **One-liner:** Build the home for a company's brand & design system — the one place every agent reads to make anything the outside world sees feel unmistakably like the company.
- **3 Required Pillars:**
  1. *A home for the brand* (assets + guidance for agents)
  2. *Proactive, agent-driven onboarding* (regardless of starting point or organization)
  3. *Brand in action* (MCP / API / skills / verification + at least 1 unmistakable concrete use case)
- **Hard Problems Highlighted in Brief:** Codifying *taste* (not just hex codes), verifying quality (deterministic rules vs. human judgment), balancing flexibility & structure (2-person startup to enterprise).
- **Judging Criteria:** Technical execution (30%), Creativity & wow (30%), Relevance (20%), Taste (20%), Vibes (10%).

---

## 2. Qontext Architecture & Kickoff Decisions (from Wispr Flow)
- **How Qontext works today:** Knowledge buckets + connectors (HubSpot, Confluence, Slack, Help Center, etc.) + MCP/CLI/Platform. Queries are agent-to-agent LLM queries returning free text.
- **Why Design is a Separate Product Tab:** No coding agent asks a knowledge bucket *"how does a button look?"* — design context needs to be structured, previewable, and actively delivered/enforced.
- **Why Static Markdown Fails:** UI Markdown files in GitHub are routinely skipped, ignored, or locally overwritten by agents.
- **Core Technical Edge Identified:**
  1. Clean, reliable **Extractor** (extracting real visual identity, components, logos, and taste from existing sources).
  2. **Non-annoying Enforcement** (e.g., prompt classifier hook that injects compact brand guidelines only when a prompt is frontend/brand-related, silent otherwise).
- **Platform Goal:** Match Qontext's ultra-lean UI aesthetic so Qontext could theoretically ship it on Monday.
- **Demo Brand Direction:** Open URL/source input — showcase real brands like `finn.com` or **TechEurope** (Big Berlin Hack), NOT `qontext.ai` (since Qontext is the host platform).

---

## 3. Competitor & Reference Insights
- **Claude Design (`claude.ai/design`):** Great onboarding (web capture + role selection) and dual-panel canvas with tweaks/inline comments — **weakness:** it is a closed silo; other agents (Cursor, Codex, n8n, even Claude Code without manual export) can't access or enforce the design system.
- **Supernova / Figma Make / Google Pomelli:** Supernova exposes full editable component/token databases inside its UI (heavyweight); Figma owns manual drag-and-drop editing.
- **Our Differentiator:** **Provider-agnostic** brand infrastructure (works across Claude Code, Codex, ChatGPT, Cursor, etc.) + **multi-source extraction** + **automatic agent enforcement** without rebuilding Figma.

---

## 4. Team MVP Review — Raw Thoughts, Decisions & Debates

### What We Liked & Confirmed
- **Two-Level Hierarchy:**
  - Initial **Designs Dashboard** listing all individual designs (Website, Internal Tool, Comms, etc.) + `+ New Design`.
  - **Shared Brand Home** for cross-design assets/variables: Logos (Light Mode, Dark Mode, Messe/Event), core brand colors, base tone of voice.
  - **Inheritance & Divergence:** Individual designs branch from Brand Home / Main Design — users should see/control what is inherited vs. where a design diverges. Assets/components can live at Brand-level, Design-level, or both.
- **Broad, Source-Agnostic Extraction:** No artificial limit on sources — URLs, Figma links, GitHub repos, Claude Design artifacts, internal tools, brand PDFs/files. Core distinction is **Finished vs. Unfinished Design**.
- **Audit Tab (Contradiction & Drift Detection):** Strong value! Focus specifically on detecting **contradictions & drift** inside the design system (against best practices). **Cut** generic "Editorial Comms / Redesign presets" fluff.
- **Contextual Mock Previews:** Never inspect components (like buttons) in isolation — always show extracted designs rendered on **realistic mock pages with mock data** so users immediately see *"this is what an agent will build in the future."*
- **Lean "Brand in Action" Section:** Simple, clean connector view to copy-paste MCP / API / Skills / Hooks into chats or the organization.

### Key Debates & Open Design Questions (Especially to Ask Qontext!)
1. **Should Qontext Surface an Editable Component UI, or Stay View-Only / AI-First?**
   - *Strong lean from team:* **Do NOT rebuild Figma** or a heavy frontend playground inside Qontext. Qontext's own UI is radically minimal.
   - *Option 1 (AI-First / Locked):* Onboarding extracts & previews the design → user does quick adjustments (or locks it) → future edits happen via external coding agents (**"Edit in Claude Code / Codex"** or API token / ChatGPT login) writing back to the Qontext DB, or via Qontext's sidebar agent.
   - *Option 2 (Lightweight Tweaks):* Keep full component editing hidden, but allow small character-defining tweaks (primary/accent hex, font, border radius) directly in UI.
   - *Option 3 (Lean Focused Preview + Voice Mode):* For onboarding/unfinished designs, open a clean distraction-free window (no sidebar) with **Voice Mode** (*"I don't like the buttons"* → shows 3 variations in full page context) → save & lock.
2. **Who is the Primary User?**
   - Designers/founders onboarding & auditing the brand once, vs. developers/agents consuming it continuously via connectors/hooks.
3. **Exact "Brand in Action" Demo Proof:**
   - Open options: (A) Before/After coding agent with Hook, (B) 1 brand → 2 targets (Website vs. Internal Ops), (C) Non-code brand comms (Email/Deck), or other ideas.
4. **Next Immediate Step:** Talk directly with the **Qontext team** on-site to validate the **Editable UI vs. View-Only/AI-First** question and confirm what excites them most!
