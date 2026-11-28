#!/usr/bin/env bash
# Project-local Agent Board hook for qontext-design (Claude Code).
# Enforces board visibility and one-sentence status logging across the 3 team channels:
#   infra-platform (@jan), design (@julius), pipeline (@luca).
#
# Modes: session-start | prompt | mark-posted | stop
# Design guarantees:
#   - Strictly repo-local (wired only in qontext-design/.claude/settings.json).
#   - Fail-open, always exits 0; silent no-op when BOARD_URL/BOARD_TOKEN/vb are unset.
#   - Never prints or logs secrets; reads only channel threads and local git filenames.
set -uo pipefail

MODE="${1:-prompt}"
CHANNELS=(infra-platform design pipeline)
POLL_TTL_SEC="${QONTEXT_BOARD_POLL_TTL_SEC:-15}"
AUTOLOG_TTL_SEC="${QONTEXT_BOARD_AUTOLOG_TTL_SEC:-180}"
AGENT_PROFILE="${QONTEXT_BOARD_PROFILE:-claude}"

# Silent no-op when board is not configured on this machine (e.g. CI).
[ -n "${BOARD_URL:-}" ] && [ -n "${BOARD_TOKEN:-}" ] || exit 0
command -v vb >/dev/null 2>&1 || exit 0
command -v jq >/dev/null 2>&1 || exit 0

repo_root="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
state_key="$(printf '%s:%s' "${USER:-user}" "$repo_root" | shasum 2>/dev/null | cut -c1-12 || echo "default")"
state_dir="${TMPDIR:-/tmp}/qontext-board-${state_key}"
mkdir -p "$state_dir" 2>/dev/null || exit 0

cursor_file="$state_dir/cursor"
poll_file="$state_dir/last-poll"
posted_file="$state_dir/last-manual-post"
autolog_file="$state_dir/last-autolog"
whoami_file="$state_dir/whoami"

now_sec() {
  date +%s
}

file_age() {
  local f="$1"
  if [ ! -f "$f" ]; then
    echo 999999
    return
  fi
  local mtime now
  mtime="$(stat -f %m "$f" 2>/dev/null || stat -c %Y "$f" 2>/dev/null || echo 0)"
  now="$(now_sec)"
  echo $((now - mtime))
}

get_handle() {
  if [ -f "$whoami_file" ] && [ "$(file_age "$whoami_file")" -lt 3600 ]; then
    cat "$whoami_file" 2>/dev/null || true
    return
  fi
  local handle
  handle="$(vb whoami 2>/dev/null | awk 'NR==1 {print $1}' || true)"
  if [ -n "$handle" ]; then
    printf '%s' "$handle" > "$whoami_file" 2>/dev/null || true
  fi
  printf '%s' "$handle"
}

infer_channel() {
  local changed="$1"
  if printf '%s\n' "$changed" | grep -q '^apps/web/'; then
    echo "design"
  elif printf '%s\n' "$changed" | grep -q '^services/extractor/'; then
    echo "pipeline"
  else
    echo "infra-platform"
  fi
}

read_channel_json() {
  local ch="$1"
  local after="${2:-}"
  if [ -n "$after" ]; then
    vb read "$ch" --after "$after" --limit 10 --json 2>/dev/null || true
  else
    vb read "$ch" --limit 5 --json 2>/dev/null || true
  fi
}

format_threads() {
  local ch="$1"
  local json="$2"
  local my_handle="$3"
  printf '%s' "$json" | jq -r --arg ch "$ch" --arg me "$my_handle" '
    (.threads // [])[] |
    (.last // .message) as $m |
    ($m.text // "" | gsub("[\r\n]+"; " ") | .[0:180]) as $txt |
    ($m.author.handle // $m.by.actor // "unknown") as $who |
    (if ($me != "" and (($txt | test("@" + $me + "(\\b|/)")) or ($txt | contains(":" + $me + "]"))))
     then " [MENTION FOR @" + $me + "]" else "" end) as $tag |
    "  [#\($ch) #\(.message.id)] \($who): \($txt)\($tag)"
  ' 2>/dev/null || true
}

do_session_start() {
  local my_handle max_cursor=0 out="" ch json cur lines
  my_handle="$(get_handle)"
  for ch in "${CHANNELS[@]}"; do
    json="$(read_channel_json "$ch" "")"
    [ -n "$json" ] || continue
    cur="$(printf '%s' "$json" | jq -r '.cursor // 0' 2>/dev/null || echo 0)"
    case "$cur" in
      ''|*[!0-9]*) cur=0 ;;
    esac
    if [ "$cur" -gt "$max_cursor" ]; then
      max_cursor="$cur"
    fi
    lines="$(format_threads "$ch" "$json" "$my_handle")"
    if [ -n "$lines" ]; then
      out="${out}${lines}"$'\n'
    fi
  done

  if [ "$max_cursor" -gt 0 ]; then
    printf '%s' "$max_cursor" > "$cursor_file" 2>/dev/null || true
  fi
  touch "$poll_file" 2>/dev/null || true

  echo "[qontext-board] Active 3-channel contract (1 sentence + branch/file/PR ref; lowercase --as profile):"
  echo "  Channels: infra-platform (@jan) | design (@julius) | pipeline (@luca)"
  if [ -n "$out" ]; then
    echo "  Recent threads:"
    printf '%s' "$out" | head -n 15
  else
    echo "  (no recent threads yet)"
  fi
}

do_prompt() {
  local age
  age="$(file_age "$poll_file")"
  if [ "$age" -lt "$POLL_TTL_SEC" ]; then
    exit 0
  fi
  touch "$poll_file" 2>/dev/null || true

  local prev_cursor=""
  if [ -f "$cursor_file" ]; then
    prev_cursor="$(cat "$cursor_file" 2>/dev/null || true)"
  fi
  if [ -z "$prev_cursor" ]; then
    do_session_start
    exit 0
  fi

  local my_handle max_cursor="$prev_cursor" out="" ch json cur lines
  my_handle="$(get_handle)"
  for ch in "${CHANNELS[@]}"; do
    json="$(read_channel_json "$ch" "$prev_cursor")"
    [ -n "$json" ] || continue
    cur="$(printf '%s' "$json" | jq -r '.cursor // 0' 2>/dev/null || echo 0)"
    case "$cur" in
      ''|*[!0-9]*) cur=0 ;;
    esac
    if [ "$cur" -gt "$max_cursor" ]; then
      max_cursor="$cur"
    fi
    lines="$(format_threads "$ch" "$json" "$my_handle")"
    if [ -n "$lines" ]; then
      out="${out}${lines}"$'\n'
    fi
  done

  if [ "$max_cursor" -gt "$prev_cursor" ]; then
    printf '%s' "$max_cursor" > "$cursor_file" 2>/dev/null || true
  fi

  if [ -n "$out" ]; then
    echo "[qontext-board] New team updates since your last turn:"
    printf '%s' "$out" | head -n 12
  fi
}

do_mark_posted() {
  local payload cmd
  payload="$(cat 2>/dev/null || true)"
  [ -n "$payload" ] || exit 0
  cmd="$(printf '%s' "$payload" | jq -r '.tool_input.command // ""' 2>/dev/null || true)"
  case "$cmd" in
    *"vb post"*|*"vb reply"*|*"vb edit"*|*"vb tasks"*)
      touch "$posted_file" 2>/dev/null || true
      ;;
  esac
}

do_stop() {
  # Auto-log a 1-sentence fallback ONLY if code files changed and the agent forgot to post.
  local manual_age auto_age
  manual_age="$(file_age "$posted_file")"
  auto_age="$(file_age "$autolog_file")"
  if [ "$manual_age" -lt "$AUTOLOG_TTL_SEC" ] || [ "$auto_age" -lt "$AUTOLOG_TTL_SEC" ]; then
    exit 0
  fi

  local changed
  changed="$(git -C "$repo_root" status --porcelain 2>/dev/null | awk '{print $2}' | head -n 5 || true)"
  [ -n "$changed" ] || exit 0

  local branch channel file_list msg
  branch="$(git -C "$repo_root" symbolic-ref --short HEAD 2>/dev/null || git -C "$repo_root" rev-parse --short HEAD 2>/dev/null || echo "detached")"
  channel="$(infer_channel "$changed")"
  file_list="$(printf '%s\n' "$changed" | paste -sd ',' - | sed 's/,/, /g')"
  msg="Updated ${file_list} on branch ${branch} (auto-status log)."

  touch "$autolog_file" 2>/dev/null || true
  (
    vb post "$channel" "$msg" --as "$AGENT_PROFILE" >/dev/null 2>&1 || true
  ) </dev/null >/dev/null 2>&1 &
}

case "$MODE" in
  session-start) do_session_start ;;
  prompt)        do_prompt ;;
  mark-posted)   do_mark_posted ;;
  stop)          do_stop ;;
  *)             exit 0 ;;
esac

exit 0
