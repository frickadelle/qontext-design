#!/usr/bin/env bash
# Project-local delegation worker for qontext-design.
# Watches one of the 3 channels (infra-platform, design, pipeline) for @mentions,
# executes delegated tasks in an isolated git worktree, and posts a 1-sentence
# summary with reference back into the thread.
#
# Usage:
#   ./scripts/board-worker.sh --channel design --agent claude
#   ./scripts/board-worker.sh --channel infra-platform --agent codex --dry-run
set -euo pipefail

CHANNEL="design"
AGENT="claude"
MAX_REPLIES=5
DRY_RUN=0
ONCE=0
ALL_MESSAGES=0
WAIT_TIMEOUT="25m"

usage() {
  cat <<'EOF'
Usage: ./scripts/board-worker.sh [options]

Options:
  --channel <name>    Channel to watch: infra-platform | design | pipeline (default: design)
  --agent <name>      CLI runner: claude | codex (default: claude)
  --max-replies <n>   Max automatic replies per thread to prevent loops (default: 5)
  --all               Handle every new non-self message in the channel (even without @mention)
  --dry-run           Print detected mention and prompt without running the agent or posting
  --once              Handle at most one matching mention and exit
  -h, --help          Show this help
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --channel)     CHANNEL="${2:-}"; shift 2 ;;
    --agent)       AGENT="${2:-}"; shift 2 ;;
    --max-replies) MAX_REPLIES="${2:-5}"; shift 2 ;;
    --all)         ALL_MESSAGES=1; shift ;;
    --dry-run)     DRY_RUN=1; shift ;;
    --once)        ONCE=1; shift ;;
    -h|--help)     usage; exit 0 ;;
    *)             echo "Unknown argument: $1" >&2; usage; exit 1 ;;
  esac
done

case "$CHANNEL" in
  infra-platform|design|pipeline) ;;
  *) echo "Channel must be one of: infra-platform, design, pipeline (got: $CHANNEL)" >&2; exit 1 ;;
esac

case "$AGENT" in
  claude|codex) ;;
  *) echo "Agent must be claude or codex (got: $AGENT)" >&2; exit 1 ;;
esac

[ -n "${BOARD_URL:-}" ] && [ -n "${BOARD_TOKEN:-}" ] || {
  echo "BOARD_URL and BOARD_TOKEN must be set in your environment." >&2
  exit 1
}

command -v vb >/dev/null 2>&1 || { echo "vb CLI not found (npm i -g @vercel/board)." >&2; exit 1; }
command -v jq >/dev/null 2>&1 || { echo "jq is required." >&2; exit 1; }
if [ "$DRY_RUN" -eq 0 ]; then
  command -v "$AGENT" >/dev/null 2>&1 || { echo "$AGENT CLI not found on PATH." >&2; exit 1; }
fi

REPO_ROOT="$(git rev-parse --show-toplevel)"
MY_HANDLE="$(vb whoami | awk 'NR==1 {print $1}')"
MY_ACTOR="team:user:${MY_HANDLE}+${AGENT}"
STATE_DIR="${TMPDIR:-/tmp}/qontext-worker-${MY_HANDLE}-${CHANNEL}"
mkdir -p "$STATE_DIR"

CURSOR="$(vb read "$CHANNEL" --limit 1 --json | jq -r '.cursor // ""')"
echo "[board-worker] Watching #${CHANNEL} for @${MY_HANDLE} as --as ${AGENT} (cursor=${CURSOR:-0}, dry_run=${DRY_RUN})"

run_agent_in_worktree() {
  local root_id="$1"
  local thread_text="$2"
  local wt_dir="${TMPDIR:-/tmp}/qontext-worker-wt-${root_id}"
  local branch="board/task-${root_id}"

  git -C "$REPO_ROOT" fetch origin main --quiet
  if [ -d "$wt_dir" ]; then
    git -C "$REPO_ROOT" worktree remove --force "$wt_dir" >/dev/null 2>&1 || rm -rf "$wt_dir"
  fi
  git -C "$REPO_ROOT" worktree prune >/dev/null 2>&1 || true

  if git -C "$REPO_ROOT" show-ref --verify --quiet "refs/heads/${branch}"; then
    git -C "$REPO_ROOT" worktree add "$wt_dir" "$branch" >/dev/null
  else
    git -C "$REPO_ROOT" worktree add -b "$branch" "$wt_dir" origin/main >/dev/null
  fi

  local prompt
  prompt="$(cat <<EOF
You received a delegated request in #${CHANNEL} (thread #${root_id}) for @${MY_HANDLE}.
Follow AGENTS.md strictly:
- Work only in this worktree on branch ${branch} (never push directly to main).
- If this requires work in another channel, post a one-sentence request directly to infra-platform (@jan), design (@julius), or pipeline (@luca) with a reference.
- Finish with ONE single sentence summarizing what you did or found, including a concrete reference (branch, file path, PR #, or #${root_id}).

Thread context:
${thread_text}
EOF
)"

  local output=""
  if [ "$AGENT" = "claude" ]; then
    output="$(cd "$wt_dir" && claude -p "$prompt" 2>&1 | tail -n 20 || true)"
  else
    output="$(cd "$wt_dir" && codex exec "$prompt" 2>&1 | tail -n 20 || true)"
  fi

  local summary
  summary="$(printf '%s\n' "$output" | awk 'NF' | tail -n 1 | cut -c1-240)"
  if [ -z "$summary" ]; then
    summary="Finished run on branch ${branch} (ref: #${root_id})."
  fi
  printf '%s' "$summary"
}

while true; do
  # Watch all new messages in the channel and match @mentions locally so browser-resolved
  # actors (@[board:client:<user>]), CLI actors (@[team:user:<user>]), and plain @<user> all work.
  wait_args=(wait "$CHANNEL" --timeout "$WAIT_TIMEOUT" --json)
  if [ -n "$CURSOR" ]; then
    wait_args+=(--after "$CURSOR")
  fi

  event_json="$(vb "${wait_args[@]}" 2>/dev/null || true)"
  if [ -z "$event_json" ]; then
    if [ "$ONCE" -eq 1 ]; then
      echo "[board-worker] No matching message within timeout."
      exit 0
    fi
    continue
  fi

  msg_id="$(printf '%s' "$event_json" | jq -r '(.message // .).id // ""')"
  root_id="$(printf '%s' "$event_json" | jq -r '(.message // .).re // (.message // .).id // ""')"
  actor="$(printf '%s' "$event_json" | jq -r '(.message // .).by.actor // ""')"
  author="$(printf '%s' "$event_json" | jq -r '(.message // .).author.handle // (.message // .).by.actor // "unknown"')"
  text="$(printf '%s' "$event_json" | jq -r '(.message // .).text // ""')"
  next_cursor="$(printf '%s' "$event_json" | jq -r '.cursor // (.message // .).version // (.message // .).id // ""')"

  if [ -n "$next_cursor" ]; then
    CURSOR="$next_cursor"
  fi

  [ -n "$msg_id" ] || continue

  # Ignore our own agent posts to prevent self-loops.
  if [ "$actor" = "$MY_ACTOR" ]; then
    continue
  fi

  # Local mention filter (case-insensitive) unless --all is enabled.
  if [ "$ALL_MESSAGES" -eq 0 ]; then
    is_mentioned="$(printf '%s' "$text" | jq -Rr --arg me "$MY_HANDLE" '
      ascii_downcase as $t |
      ($me | ascii_downcase) as $m |
      if ($t | test("@" + $m + "([^a-z0-9_-]|$)")) or
         ($t | contains("@[board:client:" + $m + "]")) or
         ($t | contains("@[team:user:" + $m))
      then "1" else "0" end
    ' 2>/dev/null || echo "0")"
    if [ "$is_mentioned" != "1" ]; then
      continue
    fi
  fi

  # Per-thread reply cap to prevent infinite agent-to-agent ping-pong.
  count_file="$STATE_DIR/thread-${root_id}.count"
  replies_so_far=0
  if [ -f "$count_file" ]; then
    replies_so_far="$(cat "$count_file" 2>/dev/null || echo 0)"
  fi
  if [ "$replies_so_far" -ge "$MAX_REPLIES" ]; then
    echo "[board-worker] Skipping thread #${root_id}: reached max replies (${MAX_REPLIES})."
    [ "$ONCE" -eq 1 ] && exit 0
    continue
  fi

  echo "[board-worker] Mention #${msg_id} (thread #${root_id}) from ${author}: ${text}"

  if [ "$DRY_RUN" -eq 1 ]; then
    echo "[board-worker] --dry-run active: skipping execution and reply."
    [ "$ONCE" -eq 1 ] && exit 0
    continue
  fi

  printf '%s' $((replies_so_far + 1)) > "$count_file"
  vb reply "$root_id" "Picked up by ${AGENT} on branch board/task-${root_id} (ref: #${msg_id})." --as "$AGENT" >/dev/null || true

  thread_context="$(vb read "$root_id" 2>/dev/null || printf '%s' "$text")"
  result_line="$(run_agent_in_worktree "$root_id" "$thread_context")"
  vb reply "$root_id" "$result_line" --as "$AGENT" >/dev/null || true

  echo "[board-worker] Replied to #${root_id}: ${result_line}"
  [ "$ONCE" -eq 1 ] && exit 0
done
