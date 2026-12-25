#!/usr/bin/env bash
# Install or restore Agent HQ (macOS, Linux bash). For Windows use install.ps1.
#   herdr-hq/install.sh              install (backs up first) and check
#   herdr-hq/install.sh --switch     install, then switch to the agent-hq layout
#   herdr-hq/install.sh --uninstall  move the agent-hq files to the backup folder (deletes nothing)
# Only touches files named agent-hq, never other layouts, mods, keys.json or settings.json.
# The app home is HERDR_APP_HOME (if set) or ~/.config/herdr-app.
set -euo pipefail

SWITCH=0 UNINSTALL=0
for a in "$@"; do
  case "$a" in
    --switch) SWITCH=1 ;;
    --uninstall) UNINSTALL=1 ;;
    *) echo "Usage: $0 [--switch | --uninstall]" >&2; exit 1 ;;
  esac
done

SRC=$(cd "$(dirname "$0")" && pwd)
APP_HOME=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
[ -d "$APP_HOME" ] || { echo "Herdr settings folder not found: $APP_HOME (start Herdr Desktop once)" >&2; exit 1; }
BACKUP="$HOME/herdr-app-backups/agent-hq-$(date +%Y%m%d-%H%M%S)-$$"
HERDR=$(command -v herdr-app || true)

# source|destination|optional
TARGETS=(
  "layouts/agent-hq.json|$APP_HOME/layouts/agent-hq.json|0"
  "layouts/agent-hq.png|$APP_HOME/layouts/agent-hq.png|1"
  "mods/agent-hq|$APP_HOME/mods/agent-hq|0"
)
# Records only finished moves: "backup path|installed path" (an empty backup path means newly placed)
CHANGES=()

shown_layout() { [ -n "$HERDR" ] && "$HERDR" status 2>/dev/null | sed -n 's/^ *"layout": *"\([^"]*\)".*/\1/p' | head -1; }
switch_layout() { "$HERDR" do layout.switch --name "$1" >/dev/null 2>&1 || true; sleep 0.8; [ "$(shown_layout)" = "$1" ]; }

save_existing() {
  local t to dest
  for t in "${TARGETS[@]}"; do
    IFS='|' read -r _ to _ <<<"$t"
    if [ -e "$to" ]; then
      mkdir -p "$BACKUP"
      dest="$BACKUP/$(basename "$to")"
      mv "$to" "$dest" || return 1
      CHANGES+=("$dest|$to")
    fi
  done
}
install_target() { # source destination
  # Copy to a temporary folder, then move, so a failed copy never leaves a partial install.
  local from=$1 to=$2 stage rc=0
  stage=$(mktemp -d "$(dirname "$to")/.agent-hq-stage-XXXXXX") || return 1
  if cp -R "$from" "$stage/item" && [ ! -e "$to" ] && mv "$stage/item" "$to"; then
    CHANGES+=("|$to")
  else
    echo "Copy failed, or the destination already exists: $to" >&2; rc=1
  fi
  rm -rf "$stage" || echo "Warning: Could not remove the temporary copy: $stage" >&2
  return $rc
}
restore_existing() {
  local i from to ok=1
  for ((i=${#CHANGES[@]}-1; i>=0; i--)); do
    IFS='|' read -r from to <<<"${CHANGES[$i]}"
    if [ -n "$from" ]; then
      if [ -e "$to" ]; then ok=0; echo "Warning: The place to restore to is in use: $to. Backup folder: $BACKUP" >&2; continue; fi
      mv "$from" "$to" || { ok=0; echo "Warning: Restore failed: $to. Backup folder: $BACKUP" >&2; }
    elif [ -e "$to" ]; then
      rm -rf "$to" || { ok=0; echo "Warning: Could not remove the new install: $to" >&2; }
    fi
  done
  [ "$ok" -eq 1 ] && [ ${#CHANGES[@]} -gt 0 ] && echo "Put the previous install back."
  return 0
}

if [ "$UNINSTALL" -eq 1 ]; then
  found=0
  for t in "${TARGETS[@]}"; do IFS='|' read -r _ to _ <<<"$t"; [ -e "$to" ] && found=1; done
  [ "$found" -eq 1 ] || { echo "No agent-hq files are installed."; exit 0; }
  if [ "$(shown_layout)" = agent-hq ]; then
    switch_layout main || { echo "Could not switch to the main layout, so nothing was removed. Switch with ctrl-shift-l and run this again." >&2; exit 1; }
    echo "Switched to the main layout."
  fi
  save_existing || { echo "Warning: Backup before removal failed" >&2; restore_existing; exit 1; }
  echo "Removed: the files were moved to $BACKUP (nothing was deleted)."
  exit 0
fi

for t in "${TARGETS[@]}"; do
  IFS='|' read -r from _ opt <<<"$t"
  [ "$opt" = 1 ] || [ -e "$SRC/$from" ] || { echo "Source not found: $SRC/$from" >&2; exit 1; }
done
command -v node >/dev/null || echo "Warning: node is not on PATH. Tasks and messages (.hc) will not be shown, only terminal state." >&2

# Check the source before touching the installed files.
if [ -n "$HERDR" ]; then
  "$HERDR" check "$SRC/mods/agent-hq" 2>&1 || { echo "Warning: Source check failed: nothing was installed." >&2; exit 1; }
fi

save_existing || { echo "Warning: Backup before install failed" >&2; restore_existing; exit 1; }
MOVED=${#CHANGES[@]}
for t in "${TARGETS[@]}"; do
  IFS='|' read -r from to _ <<<"$t"
  [ -e "$SRC/$from" ] || continue
  install_target "$SRC/$from" "$to" || { restore_existing; exit 1; }
done
[ "$MOVED" -gt 0 ] && echo "Previous install backed up to: $BACKUP"
echo "Installed: $APP_HOME/layouts/agent-hq.json, $APP_HOME/mods/agent-hq"

[ -n "$HERDR" ] || { echo "Warning: herdr-app was not found, so the check and the switch were skipped." >&2; exit 0; }
ERR="$APP_HOME/layouts/agent-hq.error"
if ! OUT=$("$HERDR" check "$APP_HOME/mods/agent-hq" 2>&1) || [ -e "$ERR" ]; then
  echo "$OUT"; [ -e "$ERR" ] && cat "$ERR"
  echo "Warning: Check of the installed files failed." >&2; restore_existing; exit 1
fi
echo "Check passed."
if [ "$SWITCH" -eq 1 ]; then
  if switch_layout agent-hq; then echo "Switched to the agent-hq layout."
  else echo "Warning: Installed, but the layout switch could not be confirmed. Use ctrl-shift-l or herdr-app do layout.switch --name agent-hq" >&2; exit 2; fi
fi
echo "Done. Go back: ctrl-shift-l (another layout) / emergency: ctrl-alt-shift-escape / remove: --uninstall"
