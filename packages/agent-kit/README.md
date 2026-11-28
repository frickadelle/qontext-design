# Qontext agent kit

Agent-side half of "Brand in Action": how any coding agent **fetches** the company design system and how
its output is **checked after every edit** (not only at PR time). Zero dependencies, Node >= 18 or Bun.
No backend of its own: it reads a `BrandSystemProfile` JSON (`apps/web/src/types/brandSystem.ts`) from a
file or URL, i.e. whatever the extraction publishes.

## Rules an agent follows

1. **Scope first.** The intent picks a branch of the brand tree (`"instagram post"` -> `/social`). Assets of
   that branch plus everything inherited from `/` are in scope; sibling branches never are.
2. **Brief always.** `qontext pull` prints the scoped brief: master tokens and intent, the branch's overrides
   and rules, and a component catalog (ids and one-liners only).
3. **Code on demand.** `qontext retrieve "<intent>"` returns matching components with code (branch filter
   first, then keyword ranking on tags and text).
4. **Verify every output.** `qontext verify <files>` runs the checks below, cheapest first. Exit code 2 on violations.

| Check | When | Needs | Catches |
|---|---|---|---|
| Source check (`qontext check`) | every edit, ms | nothing | off-palette colours and foreign fonts in code, with the nearest brand colour |
| Rendered measurement | before finishing, ~1s/file | local Chrome/Chromium | rendered colours and fonts (named colours, browser defaults), control height and radius vs. the surface rules |
| Self-review | before finishing, once the numbers pass | an agent that can read images | density, hierarchy, tone: the Stop hook screenshots the output and has the working agent compare it with the brief (max 2 looks). No second model, no API key. |

The measurement needs no vision model, so it works the same for every LLM. Numeric rules come from
`subLayer.constraints.{controlHeight,controlRadius}` (`{min,max}` in px) when the extraction provides them,
otherwise from px ranges in the override text (e.g. "28–32px controls").

## Enforcement

`qontext init --source <file-or-url> [--path /internal-tooling]` wires a consumer repo:

| File | Effect |
|---|---|
| `.claude/settings.json` | `UserPromptSubmit` injects the scoped brief for UI prompts. `PostToolUse` runs the source check on every edited UI file. `Stop` is the hard gate: the agent cannot finish until the files it touched pass `verify` (max 3 rounds, then it lets go) and it has looked at screenshots of its own output. The harness runs all three; the model is not asked. |
| `AGENTS.md` | The four rules above for agents without hooks (Cursor, Codex, ...). |
| `.qontext/config.json` | Source and default tree path. |

A failing hook never blocks the developer (unexpected errors exit 1); only real violations exit 2.

## Try it

```bash
bun -e "import {SAMPLE_BRAND_PROFILES as p} from './apps/web/src/data/onboardingPresets.ts'; console.log(JSON.stringify(p['existing-brand']))" > /tmp/finn.profile.json
cd <any-repo> && node <qontext-design>/packages/agent-kit/src/cli.mjs init --source /tmp/finn.profile.json --path /internal-tooling
```

## Known limits

- Measured rules cover colours, fonts, control height and radius. Spacing, imagery and tone rely on the
  agent's self-review (as good as its vision, and it grades its own work) or a human; numeric constraints per surface should come from the extraction.
- Enforcement needs a harness with hooks (wired for Claude Code). Other agents get the same steps as
  instructions in `AGENTS.md`, which they can skip; a CI gate is the backstop for those.
- Retrieval is keyword based until the extraction exposes a vector index.
