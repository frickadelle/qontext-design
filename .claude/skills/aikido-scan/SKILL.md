---
name: aikido-scan
description: Scan added or modified files in qontext-design for SAST vulnerabilities and leaked secrets via the repo's Aikido MCP server (.mcp.json). Use after editing code or before opening a PR.
---

# Aikido Security Advisor Scan

This repository wires `@aikidosec/mcp` in `.mcp.json` as `aikido-mcp`.

1. Identify all files created or modified in the current branch (`git status --short` or `git diff --name-only origin/main...HEAD`).
2. Call `aikido-mcp:aikido_scan_paths` with those file paths (batch at most 50 files per call). Use `aikido-mcp:aikido_full_scan` only for unsaved snippets.
3. If the MCP server reports missing authentication, call `aikido-mcp:aikido_login` and share the returned sign-in URL verbatim with the user.
4. For each finding returned:
   - Summarize severity, file, line, and root cause.
   - Apply the minimal remediation fix and re-run `aikido_scan_paths` (max 3 iterations).
5. Report the final clean status or any remaining false positives with rationale.
