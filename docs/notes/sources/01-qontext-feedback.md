---
id: 01-qontext-feedback
type: external-feedback
source: raw/01-qontext-feedback.txt
speaker: Qontext team member (name not in transcript)
language_of_source: German (speech-to-text, partly garbled)
topics: [usp, management-platform, downstream-usage, feedback-loop, onboarding, design-intent, structured-store]
---

# Qontext feedback on the design-system idea

## TL;DR

- Do **not** copy Qontext's own product or rebuild Claude Design. Use Qontext as the **database/context layer** and build what fits *design* best.
- The hard question is the **USP**: how is this better than one `design-system.md` per repo or a Skill an agent follows?
- Their answer: the value is **not** the design file. It is (a) an **onboarding flow** that captures the brand's *design intent*, and (b) "**change once, every agent knows**".
- Three areas they care about: **1. management platform**, **2. downstream usage + feedback loop**, **3. onboarding/import**.

## Qontext's own pain point (why they care)

- Qontext built a customer-facing design that is optimised for checkout and conversion, with big buttons.
- Over the year they built internal tools. At first they let Claude design them the way Claude wanted. That worked well and was usable.
- Then the UI designers applied the customer-facing design system to the internal tools. Result: huge buttons, about 3 buttons per page, when the internal tool needs about 35 action buttons.
- Their fix: keep the **brand colours and typeface**, but add a separate **"meta design" for internal tools**.
- **Lesson:** one brand needs **different rules for different contexts**. A single flat design file breaks.

## Guidance for our build

| # | Guidance | Note |
|---|----------|------|
| G1 | Don't rebuild Claude Design (they called it too ambitious for 24h and pointless). Build with Claude Code and use Qontext as the store. | "Du nimmst Context nur als die Datenbank" |
| G2 | Don't copy Qontext's product choices (e.g. a desktop app). Qontext is broad. A product that only does design can be better at design. | |
| G3 | Think about storing **more structure than plain Markdown**. Designers work visually and want to see **images**. | Examples: FINN's brand shoot shows cars and how people interact with cars. Another company shows "dreamy landscapes". |
| G4 | Building it on **FINN as the first case** is welcome. | |
| G5 | Starting with **a Markdown file as the store** is OK, as long as it is tied to onboarding and downstream usage. | |

## The three areas Qontext cares about

1. **Management platform.** One central place to define the brand guidelines, where designers can also change them.
2. **Downstream usage and feedback loop.**
   - How do all agents get access to the guidelines and use them?
   - How do you **verify** that they actually used them?
   - Use what you learn to improve the brand guidelines.
3. **Onboarding / import.**
   - FINN has **two design systems**. How do you import them, with an agentic flow or a manual one?
   - Other companies have no design system, and some have a very good one. Onboarding must handle all of these cases.
   - Qontext says they already have "lots of ideas" for tracking and for the onboarding flow (could not tell from the audio which of the three points this was about).

## Core idea: capture design intent, not artifacts

- Today's outputs (Instagram posts, product UI, …) are **results** of design decisions made earlier.
- Onboarding starts from the status quo and separates:
  - the **target picture** (what the brand wants), and
  - **fragments** that grew at the edges but are not what the brand wants.
- Example of an intent chain:
  - Target group is 12–18 years old → be approachable and friendly, use "Du", be colourful.
  - **Internal tooling** → must be fast.
  - **External tooling** → must be easy to use.
- If you capture the decision process once, you can derive **product-specific guidelines** (e.g. a FINN customer product vs. an internal tool) that look different but keep **the same identity**. Then it is "no longer a design file".
- **Value proposition (Qontext's words, paraphrased):** an onboarding flow that pins down what the user actually wants. Change something once, and every agent knows.

## Ideas for better downstream output

- Writing a "perfect prompt or spec" alone is not enough.
- Ideas mentioned:
  - The model checks its own output, e.g. takes a **screenshot** and compares it with the guidelines.
  - Point the agent to **components**.
- Investing in the quality of the downstream result is a valid way to stand out.

## Other use cases mentioned

- A community that wants **generated Instagram content**. This case is more open and has many more dimensions than UI.

## FINN's current state (as described in the call)

- **FINN Spaces** has a Markdown file named something like "design system". It is (in theory) part of **CI**: when a check fails, Claude Code gets feedback and fixes the code.
- Qontext's view: the setup is badly built, but the approach is good.

## Open questions Qontext raised

- **USP:** what is the outcome compared with one Markdown file or a Skill an agent can follow?
- **Shape of the store / "framework"** (the transcript says "Marketing-Framework"; this is probably the design/brand framework): one **structured interface**, **several separate frameworks**, or **both combined**?
- How far should the guidelines be **editable inside the Qontext platform**?
