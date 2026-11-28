# Qontext Design

Company design-context extraction, management, and agent enforcement platform — built 100% on Google Cloud.

## Monorepo Layout (3-Track Parallel Build)

| Track | Path | Target | Responsibility |
| --- | --- | --- | --- |
| A · Web UI | `apps/web/` | Static bundle in `qontext-core` | Design-system editor, token/logo light-dark view, templates, redesign proposals |
| B · Extractor | `services/extractor/` | Cloud Run `qontext-extractor` | Playwright + Chromium URL crawler, CSS/SVG extraction, Gemini Vision normalization |
| C · Core API & Enforcement | `services/api/` + `packages/schema/` | Cloud Run `qontext-core` | REST API, Streamable HTTP MCP server, sub-200ms prompt-classifier hook |
| Infrastructure & CI | `infra/` + `.github/workflows/` | GCP (`berlinhack26ber-4372`) | Bootstrap, deploy, state export, Gitleaks secret guard, sub-1-min Bun CI |

## Quickstart (Infrastructure)

See [infra/README.md](infra/README.md) for isolated `gcloud` login, one-command GCP bootstrap, keyless GitHub Actions WIF deployment, and pre-teardown export.

## Repo Hygiene & Knowledge

- [AGENTS.md](AGENTS.md) / [CLAUDE.md](CLAUDE.md) — Sync rules (`bun run sync`), small-PR workflow, and hard guardrails for humans & coding agents.
- [docs/decisions.md](docs/decisions.md) — Architecture & workflow decision log (ADRs).
- [docs/meetings.md](docs/meetings.md) — Meeting notes, primary source links, live environments, and Monday handover checklist.
