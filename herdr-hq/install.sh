#!/usr/bin/env bash
# Agent HQ 설치·복구 (macOS·Linux bash). Windows는 install.ps1.
#   herdr-hq/install.sh              설치(덮어쓰기 전 백업) + 검사
#   herdr-hq/install.sh --switch     설치 후 agent-hq 레이아웃으로 전환
#   herdr-hq/install.sh --uninstall  agent-hq 파일을 백업 폴더로 옮김(삭제 없음)
# agent-hq 이름의 파일만 다룬다. 다른 레이아웃·mod·keys.json·settings.json은 건드리지 않는다.
# 앱 홈은 HERDR_APP_HOME(설정된 경우) 또는 ~/.config/herdr-app.
set -euo pipefail

SWITCH=0 UNINSTALL=0
for a in "$@"; do
  case "$a" in
    --switch) SWITCH=1 ;;
    --uninstall) UNINSTALL=1 ;;
    *) echo "사용법: $0 [--switch | --uninstall]" >&2; exit 1 ;;
  esac
done

SRC=$(cd "$(dirname "$0")" && pwd)
APP_HOME=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
[ -d "$APP_HOME" ] || { echo "Herdr 설정 폴더가 없습니다: $APP_HOME (Herdr Desktop을 한 번 실행하세요)" >&2; exit 1; }
BACKUP="$HOME/herdr-app-backups/agent-hq-$(date +%Y%m%d-%H%M%S)-$$"
HERDR=$(command -v herdr-app || true)

# 원본|설치 위치|선택 여부
TARGETS=(
  "layouts/agent-hq.json|$APP_HOME/layouts/agent-hq.json|0"
  "layouts/agent-hq.png|$APP_HOME/layouts/agent-hq.png|1"
  "mods/agent-hq|$APP_HOME/mods/agent-hq|0"
)
# 이동 또는 게시가 끝난 항목만 기록한다: "백업경로|설치경로" (백업경로가 비면 새로 게시한 것)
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
install_target() { # 원본 설치위치
  # 디렉터리 복사가 중간에 실패해도 설치 경로에 일부만 남지 않게 임시 폴더에 복사한 뒤 옮긴다.
  local from=$1 to=$2 stage rc=0
  stage=$(mktemp -d "$(dirname "$to")/.agent-hq-stage-XXXXXX") || return 1
  if cp -R "$from" "$stage/item" && [ ! -e "$to" ] && mv "$stage/item" "$to"; then
    CHANGES+=("|$to")
  else
    echo "복사 실패 또는 설치 경로에 이미 파일이 있습니다: $to" >&2; rc=1
  fi
  rm -rf "$stage" || echo "경고: 임시 복사본을 정리하지 못했습니다: $stage" >&2
  return $rc
}
restore_existing() {
  local i from to ok=1
  for ((i=${#CHANGES[@]}-1; i>=0; i--)); do
    IFS='|' read -r from to <<<"${CHANGES[$i]}"
    if [ -n "$from" ]; then
      if [ -e "$to" ]; then ok=0; echo "경고: 복구할 위치가 이미 사용 중입니다: $to. 백업 폴더: $BACKUP" >&2; continue; fi
      mv "$from" "$to" || { ok=0; echo "경고: 복구 실패: $to. 백업 폴더: $BACKUP" >&2; }
    elif [ -e "$to" ]; then
      rm -rf "$to" || { ok=0; echo "경고: 새 설치본을 지우지 못했습니다: $to" >&2; }
    fi
  done
  [ "$ok" -eq 1 ] && [ ${#CHANGES[@]} -gt 0 ] && echo "이전 설치본을 원래 자리로 되돌렸습니다."
  return 0
}

if [ "$UNINSTALL" -eq 1 ]; then
  found=0
  for t in "${TARGETS[@]}"; do IFS='|' read -r _ to _ <<<"$t"; [ -e "$to" ] && found=1; done
  [ "$found" -eq 1 ] || { echo "설치된 agent-hq 파일이 없습니다."; exit 0; }
  if [ "$(shown_layout)" = agent-hq ]; then
    switch_layout main || { echo "main 레이아웃으로 전환하지 못해 제거를 멈췄습니다(파일은 그대로). ctrl-shift-l로 바꾼 뒤 다시 실행하세요." >&2; exit 1; }
    echo "화면을 main 레이아웃으로 바꿨습니다."
  fi
  save_existing || { echo "경고: 제거 백업 실패" >&2; restore_existing; exit 1; }
  echo "제거함: 파일은 $BACKUP 로 옮겼습니다(삭제하지 않음)."
  exit 0
fi

for t in "${TARGETS[@]}"; do
  IFS='|' read -r from _ opt <<<"$t"
  [ "$opt" = 1 ] || [ -e "$SRC/$from" ] || { echo "원본이 없습니다: $SRC/$from" >&2; exit 1; }
done
command -v node >/dev/null || echo "경고: node가 PATH에 없습니다. 작업·메시지 현황(.hc)은 표시되지 않고 터미널 상태만 보입니다." >&2

# 설치본을 건드리기 전에 원본부터 검사한다.
if [ -n "$HERDR" ]; then
  "$HERDR" check "$SRC/mods/agent-hq" 2>&1 || { echo "경고: 원본 검사 실패: 설치하지 않았습니다(기존 설치본 그대로)." >&2; exit 1; }
fi

save_existing || { echo "경고: 설치 백업 실패" >&2; restore_existing; exit 1; }
MOVED=${#CHANGES[@]}
for t in "${TARGETS[@]}"; do
  IFS='|' read -r from to _ <<<"$t"
  [ -e "$SRC/$from" ] || continue
  install_target "$SRC/$from" "$to" || { restore_existing; exit 1; }
done
[ "$MOVED" -gt 0 ] && echo "이전 설치본 백업: $BACKUP"
echo "설치: $APP_HOME/layouts/agent-hq.json, $APP_HOME/mods/agent-hq"

[ -n "$HERDR" ] || { echo "경고: herdr-app 명령이 없어 검사·전환을 건너뜁니다." >&2; exit 0; }
ERR="$APP_HOME/layouts/agent-hq.error"
if ! OUT=$("$HERDR" check "$APP_HOME/mods/agent-hq" 2>&1) || [ -e "$ERR" ]; then
  echo "$OUT"; [ -e "$ERR" ] && cat "$ERR"
  echo "경고: 설치본 검사 실패." >&2; restore_existing; exit 1
fi
echo "검사 통과."
if [ "$SWITCH" -eq 1 ]; then
  if switch_layout agent-hq; then echo "agent-hq 레이아웃으로 전환했습니다."
  else echo "경고: 설치는 끝났지만 레이아웃 전환을 확인하지 못했습니다. ctrl-shift-l 또는 herdr-app do layout.switch --name agent-hq" >&2; exit 2; fi
fi
echo "완료. 되돌리기: ctrl-shift-l(다른 레이아웃) / 비상 복구: ctrl-alt-shift-escape / 제거: --uninstall"
