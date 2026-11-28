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

## Connection Modes & Implicit Enforcement

`qontext init --source <file-or-url> [--path /internal-tooling] [--mode all|hook|mcp|cli] [--hook-mode hybrid|keywords|llm] [--brief-mode compact|full]` wires a consumer repo so employees use Qontext **implicitly** without ever needing to mention the design system:

| Mode | Files written | Best for |
|---|---|---|
| `--mode all` *(default)* | `.qontext/config.json`, `.claude/settings.json`, `.mcp.json`, `AGENTS.md`, `.cursor/rules/qontext-design.mdc` | Full team rollout across Claude Code, Cursor, Codex & Windsurf |
| `--mode hook` | `.qontext/config.json`, `.claude/settings.json`, `AGENTS.md` | Deterministic zero-escape enforcement in Claude Code |
| `--mode mcp` | `.mcp.json`, `AGENTS.md`, `.cursor/rules/qontext-design.mdc` | Live Streamable HTTP MCP tools + implicit agent instructions |
| `--mode cli` | `.qontext/config.json`, `AGENTS.md`, `.cursor/rules/qontext-design.mdc` | Local zero-dependency CLI + implicit agent instructions |

### Token-Efficient 3-Tier Prompt Hook (`--hook-mode hybrid`)

1. **Tier 0/1 — Local Bilingual Keyword & File-Ext DB (`router.mjs`, 0 tokens, <1ms):** Instantly skips pure engineering prompts (including false-positive traps like `HTTP POST`, `database table`, `system design doc`, `CLI tool`) and directly injects on unambiguous visual prompts (`landing page`, `Preisübersicht`, `.tsx/.css`).
2. **Tier 2 — Gemini Decision Model (`POST /api/hook/classify`, `gemini-4-neon` + `gemini-3.5-flash-lite` fallback + TTL cache):** Called **only on ambiguous prompts** (~8% of prompts vs 100%), achieving **100% F1** at **227.3ms** avg latency (14.1× faster than always-LLM) with **92.5% fewer classifier tokens**.
3. **Session Deduplication + Compact Brief:** Injects the compact brief (~160 tokens vs ~663 full) once per `(session, treePath)` and sends only a ~34-token reminder on follow-up UI turns — cutting 10-turn session hook tokens by **91.6%**.

Test any prompt locally with `qontext classify "<prompt>" [--hook-mode hybrid|keywords|llm]` or run `node scripts/benchmark-application-layer.mjs`.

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
