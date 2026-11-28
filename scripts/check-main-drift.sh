#!/usr/bin/env bash
# Read-only check showing whether origin/main moved ahead of HEAD.
# Safe for UserPromptSubmit hooks: throttles network fetches via FETCH_HEAD mtime,
# never mutates the working tree, and always exits 0.
set -uo pipefail

QUIET_OK=0
FORCE_FETCH=0
TTL_SEC="${QONTEXT_SYNC_TTL_SEC:-60}"

for arg in "$@"; do
  case "$arg" in
    --quiet-ok) QUIET_OK=1 ;;
    --force) FORCE_FETCH=1 ;;
  esac
done

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0

fetch_head="$(git rev-parse --git-path FETCH_HEAD 2>/dev/null || true)"
should_fetch=1

if [ "$FORCE_FETCH" -eq 0 ] && [ -n "$fetch_head" ] && [ -f "$fetch_head" ]; then
  now="$(date +%s)"
  mtime="$(stat -f %m "$fetch_head" 2>/dev/null || stat -c %Y "$fetch_head" 2>/dev/null || echo 0)"
  age=$((now - mtime))
  if [ "$age" -lt "$TTL_SEC" ]; then
    should_fetch=0
  fi
fi

if [ "$should_fetch" -eq 1 ]; then
  git fetch origin main --quiet 2>/dev/null || true
fi

git rev-parse --verify origin/main >/dev/null 2>&1 || exit 0

behind="$(git rev-list --count HEAD..origin/main 2>/dev/null || echo 0)"
branch="$(git symbolic-ref --short HEAD 2>/dev/null || git rev-parse --short HEAD 2>/dev/null)"

if [ "$behind" -eq 0 ]; then
  if [ "$QUIET_OK" -eq 0 ]; then
    head_sha="$(git rev-parse --short HEAD)"
    echo "[qontext-sync] $branch is up to date with origin/main ($head_sha)."
  fi
  exit 0
fi

echo "[qontext-sync] origin/main is $behind commit(s) ahead of $branch — run \`bun run sync\` before editing:"
git log --oneline -n 5 HEAD..origin/main | sed 's/^/  /'
if [ "$behind" -gt 5 ]; then
  echo "  ... ($((behind - 5)) more)"
fi
echo "Files changed on origin/main since branch base:"
git diff --stat HEAD...origin/main | tail -n 8 | sed 's/^/  /'
exit 0
