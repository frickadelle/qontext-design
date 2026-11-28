## Summary

-

## Track

- [ ] Track A · Web UI (`apps/web/`)
- [ ] Track B · Extractor (`services/extractor/`)
- [ ] Track C · Core API / MCP / Hook (`services/api/`, `packages/schema/`)
- [ ] Track D · Infra / CI / Docs (`infra/`, `.github/`, `scripts/`, `docs/`)

## Verification & Hygiene

- [ ] Synced with `origin/main` (`bun run sync:check`)
- [ ] Local checks pass (`bun run typecheck && bun run build && bun scripts/check-bundle-budget.mjs apps/web/dist`)
- [ ] Durable decision or meeting link recorded in `docs/decisions.md` / `docs/meetings.md` (or N/A)
