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
4. **Check every output.** `qontext check <files>` flags colours and font families that are not in the
   design system and suggests the nearest brand colour. Exit code 2 on violations.

## Enforcement

`qontext init --source <file-or-url> [--path /internal-tooling]` wires a consumer repo:

| File | Effect |
|---|---|
| `.claude/settings.json` | `UserPromptSubmit` hook injects the scoped brief for UI prompts; `PostToolUse` hook checks every written/edited UI file and feeds violations back to the model. The harness runs both; the model is not asked. |
| `AGENTS.md` | The four rules above for agents without hooks (Cursor, Codex, ...). |
| `.qontext/config.json` | Source and default tree path. |

A failing hook never blocks the developer (unexpected errors exit 1); only real violations exit 2.

## Try it

```bash
bun -e "import {SAMPLE_BRAND_PROFILES as p} from './apps/web/src/data/onboardingPresets.ts'; console.log(JSON.stringify(p['existing-brand']))" > /tmp/finn.profile.json
cd <any-repo> && node <qontext-design>/packages/agent-kit/src/cli.mjs init --source /tmp/finn.profile.json --path /internal-tooling
```

## Known limits

- The check covers colours and fonts only; spacing, radius, imagery and tone need the visual verify step (next).
- The `PostToolUse` hook is feedback, not a hard gate: if the user explicitly asks for an off-brand value the
  model keeps it and reports the conflict. Hard gates belong in a `Stop` hook and CI.
- Retrieval is keyword based until the extraction exposes a vector index.
