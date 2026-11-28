---
id: 02-enforcement-and-layers
type: internal-discussion
source: raw/02-enforcement-and-layers.txt
speakers: FINN team (several people, not named in transcript)
language_of_source: German (speech-to-text, partly garbled)
topics: [enforcement, hooks, mcp, telemetry, review-bot, master-layer, output-formats, mvp]
---

# Team discussion: enforcement, master/sub layers, MVP

## TL;DR

- **MCP alone cannot enforce usage.** Agents can skip a tool or API. **Hooks** are deterministic triggers, so they are the way to enforce.
- Two enforcement points: **live during iteration** (hooks, before a PR exists) and **at review time** (a review bot that can read the Qontext context).
- Brand model: one **master layer** (e.g. Inter + 3 colours ≈ FINN branding) and **sub layers per output format or environment**.
- Agreed next step: an **MVP walkthrough**. Upload FINN assets and URLs, generate output, and check what master and sub layers come out.

## Enforcement: options discussed

| Option | How it works | Enforceable? | Notes |
|--------|--------------|--------------|-------|
| **MCP / API / tool** | The agent can call it to get the guidelines. | ❌ The agent can skip it | Fine for access, not for enforcement. |
| **Hooks (prompt / tool hooks)** | A deterministic trigger runs a script on each prompt or action, in Claude Code, Codex, etc. | ✅ | Only option that works **live, before a PR**. |
| **Review bot (CodeRabbit-style)** | A bot with access to the Qontext MCP checks the PR against the guidelines. | ✅ at PR time | The same pattern already exists in Spaces. |
| **CI check** | A failing check sends feedback to Claude Code, which fixes the code. | ✅ at CI time | FINN Spaces already does this with a Markdown design file (see source 01). |

**Prior art at FINN:** Andre built a hook in Spaces that sends prompt telemetry from Claude Code and Codex to a database. From that data he can see what people prompt, what goal they work towards and which topics they worked on. The same mechanism could feed design-guideline enforcement and the feedback loop.

**Open sub-question:** when a hook sees a design-related prompt, what should it do?
- inject the guidelines into the context,
- **refine or rewrite the prompt**, or
- **prompt back** (stop the agent and correct it)?

**Framing that came up:** build the **infrastructure** (hooks + review bot + store) first. *How* it is given to the agent (tool, hook, interface) is a separate decision. The review/infra bot could also be given to the agent as a tool.

## Brand model: master layer → sub layers

The idea matched the Qontext feedback:

```
Master layer (brand identity)
  e.g. font Inter + 3 brand colours  ≈ FINN branding
        │
        ├── Media / social      (e.g. Instagram post)
        ├── Customer-facing     (landing page, checkout)
        └── Internal tooling    (dense, fast, many actions)
```

**Output formats not yet covered by onboarding** (so far we only thought in "website"):
- Social media posts (Instagram; a "Sunny Squared"-style example came up, name unclear from the audio)
- Landing pages
- Checkout
- Internal tooling
- Product walkthroughs
- Presentations / slides

## Decision / next step

**Agreed:** build an MVP walkthrough end to end.
1. Put in a few FINN **URLs** and upload **design assets**.
2. Generate output with a **Gemini API** image/creator model ("Gemini API Creator" in the transcript).
3. Check the result. Does it produce a sensible **master layer** and **sub layers** for:
   - the media environment,
   - the internal tooling environment,
   - the customer-facing environment?
