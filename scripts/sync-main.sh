#!/usr/bin/env bash
# Fetch origin/main, inspect incoming diff, and sync the current branch cleanly.
# Usage:
#   bun run sync           # fetch + show diff + rebase (or ff-only on main)
#   bun run sync --merge   # use merge instead of rebase
#   bun run sync --check   # read-only drift check
set -euo pipefail

MODE="rebase"
for arg in "$@"; do
  case "$arg" in
    --check)
      exec bash "$(dirname "$0")/check-main-drift.sh" --force
      ;;
    --merge)
      MODE="merge"
      ;;
    --rebase)
      MODE="rebase"
      ;;
    *)
      echo "Unknown flag: $arg (expected --check, --rebase, or --merge)" >&2
      exit 2
      ;;
  esac
done

git fetch origin main --prune

behind="$(git rev-list --count HEAD..origin/main)"
branch="$(git symbolic-ref --short HEAD 2>/dev/null || true)"

if [ "$behind" -eq 0 ]; then
  echo "[qontext-sync] Already up to date with origin/main ($(git rev-parse --short HEAD))."
  exit 0
fi

echo "[qontext-sync] Incoming $behind commit(s) from origin/main:"
git log --oneline HEAD..origin/main | sed 's/^/  /'
echo ""
echo "[qontext-sync] Diff summary (HEAD...origin/main):"
git diff --stat HEAD...origin/main | sed 's/^/  /'
echo ""

if [ -n "$(git status --porcelain)" ]; then
  echo "[qontext-sync] Working tree has uncommitted changes. Commit or stash first, then re-run \`bun run sync\`." >&2
  exit 1
fi

if [ "$branch" = "main" ]; then
  git merge --ff-only origin/main
elif [ "$MODE" = "merge" ]; then
  git merge --no-edit origin/main
else
  git rebase origin/main
fi

# Verify no leftover conflict markers remain in tracked files
if git grep -nE '^(<{7} |={7}$|>{7} )' -- . ':!scripts/sync-main.sh' >/dev/null 2>&1; then
  echo "[qontext-sync] ERROR: Conflict markers detected after sync:" >&2
  git grep -nE '^(<{7} |={7}$|>{7} )' -- . ':!scripts/sync-main.sh' >&2
  exit 1
fi

echo "[qontext-sync] Synced ${branch:-HEAD} with origin/main ($(git rev-parse --short HEAD))."
