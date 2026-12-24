#!/usr/bin/env bash
# macOS용: Codex·agy 하위 터미널을 띄운다. Herdr.app 안의 Claude 터미널에서 실행한다. (Windows는 up.ps1)
# 이름: <접두사>-codex, <접두사>-agy. 기존 자식은 작업 폴더·역할·상태를 확인한다.
# --art codex|agy: 이미지 생성 전용 <접두사>-art-<codex|agy> 를 함께 띄우거나 검사한다(필요할 때만). 두 번 쓰면(--art codex --art agy) 둘 다 띄운다.
# QA: 독립 검증 전용 <접두사>-qa 를 Claude Code(--agent hc-qa, .hc/claude-qa-settings.json)로 기본으로 함께 띄우거나 검사한다. --no-qa면 빼고, --qa는 예전 호환용(기본과 같음).
# 전제: hc run 은 자식 터미널에 그 터미널 자신의 HC_TERMINAL_ID/HC_TERMINAL_SOCKET 을 넣어 준다.
#       (Codex 안에서 `echo $HC_TERMINAL_ID` 가 Codex 자기 주소인지로 확인할 수 있다)
set -euo pipefail

ROOT=$(cd -P "$(dirname "$0")/.." && pwd -P)

# 프로젝트 접두사 18자, 전체 이름은 hc 제한(32자) 내. 남는 게 없으면 project
P=$(basename "$ROOT" | tr '[:upper:]' '[:lower:]' | LC_ALL=C tr -c 'a-z0-9_-' '-' | tr -s '-' | sed 's/^-//; s/-$//' | cut -c1-18)
[ -n "$P" ] || P=project
if [ "${1:-}" = --prefix ] && [ "$#" -eq 1 ]; then
  printf '%s\n' "$P"
  exit 0
fi
ART= QA=1 QA_SEEN=
USAGE="사용법: $0 [--prefix | [--art codex|agy]... [--qa | --no-qa]]"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --qa|--no-qa) [ -z "$QA_SEEN" ] || { echo "$USAGE" >&2; exit 1; }; QA_SEEN=1; [ "$1" = --qa ] && QA=1 || QA=; shift ;;
    --art)
      [ "$#" -ge 2 ] || { echo "$USAGE" >&2; exit 1; }
      case "$2" in codex|agy) ;; *) echo "$USAGE" >&2; exit 1 ;; esac
      case " $ART " in *" $2 "*) echo "$USAGE" >&2; exit 1 ;; esac
      ART="$ART $2"
      shift 2 ;;
    *) echo "$USAGE" >&2; exit 1 ;;
  esac
done
# 슬롯 = 이름 접미사:에이전트 종류
SLOTS="codex:codex agy:agy"
for K in $ART; do SLOTS="$SLOTS art-$K:$K"; done
[ -z "$QA" ] || SLOTS="$SLOTS qa:claude"

for CMD in hc jq; do
  command -v "$CMD" >/dev/null || { echo "경고: 필요한 명령 없음: $CMD" >&2; exit 1; }
done
command -v ego-browser >/dev/null || echo "경고: ego-browser 없음. 브라우저 QA 전에 설치하세요." >&2
: "${HC_TERMINAL_ID:?Herdr.app 밖에서 실행 중입니다 (HC_TERMINAL_ID 없음)}"
: "${HC_TERMINAL_SOCKET:?HC_TERMINAL_SOCKET 없음: Herdr.app 실행 환경을 확인하세요}"
ME=$HC_TERMINAL_ID
mkdir -p "$ROOT/.hc/reports"

# 로컬 승인 값만 읽는다. 셸 코드나 다른 환경 변수는 실행·적용하지 않는다.
CODEX_MODE=sandbox AGY_MODE=sandbox
MODE_SEEN=0 AGY_SEEN=0
if [ -f "$ROOT/.hc/local.env" ]; then
  while IFS= read -r LINE || [ -n "$LINE" ]; do
    LINE=${LINE%$'\r'}
    case "$LINE" in
      CODEX_MODE=*)
        [ "$MODE_SEEN" -eq 0 ] || { echo "경고: .hc/local.env의 CODEX_MODE 중복" >&2; exit 1; }
        MODE_SEEN=1
        CODEX_MODE=${LINE#CODEX_MODE=}
        ;;
      AGY_MODE=*)
        [ "$AGY_SEEN" -eq 0 ] || { echo "경고: .hc/local.env의 AGY_MODE 중복" >&2; exit 1; }
        AGY_SEEN=1
        AGY_MODE=${LINE#AGY_MODE=}
        ;;
    esac
  done < "$ROOT/.hc/local.env"
fi
case "$CODEX_MODE" in
  sandbox|bypass) ;;
  *) echo "경고: .hc/local.env의 CODEX_MODE는 sandbox 또는 bypass여야 합니다." >&2; exit 1 ;;
esac
case "$AGY_MODE" in
  sandbox|bypass) ;;
  *) echo "경고: .hc/local.env의 AGY_MODE는 sandbox 또는 bypass여야 합니다." >&2; exit 1 ;;
esac

TERMINALS=$(hc ls) || { echo "경고: hc ls 조회 실패" >&2; exit 1; }
jq -e '.terminals | type == "array"' <<<"$TERMINALS" >/dev/null || { echo "경고: hc ls 결과 형식 이상" >&2; exit 1; }

WHERE=$(hc get "$ME" | jq -r '.labels.where // empty')
LABEL=()
[ -n "$WHERE" ] && LABEL=(--label "where=$WHERE")

# 충돌 회피 접미사가 붙은 이름도 다음 실행에서 재사용한다.
mine() { jq -r --arg me "$ME" --arg n "$1" --arg stem "$1-$ME" '
  [.terminals[] | select(.parent==$me) | select(.name==$n or .name==$stem or
    ((.name // "") | startswith($stem+"-") and (ltrimstr($stem+"-") | test("^[0-9]+$"))))]
  | .[].address' <<<"$TERMINALS"; }
pick_name() {
  local name=$1 index=2
  if jq -e --arg n "$name" 'any(.terminals[]; .name==$n)' <<<"$TERMINALS" >/dev/null; then
    name="$1-$ME"
    while jq -e --arg n "$name" 'any(.terminals[]; .name==$n)' <<<"$TERMINALS" >/dev/null; do
      name="$1-$ME-$index"
      index=$((index+1))
    done
  fi
  [ "${#name}" -le 32 ] || { echo "경고: 터미널 이름이 32자를 초과함: $name" >&2; return 1; }
  printf '%s\n' "$name"
}

# 띄울 때의 실행 인자(.argv)가 지금 설정의 권한 모드와 맞는지 본다. 틀리면 이유를 출력하고 1. up.ps1과 같은 규칙.
check_launch_args() { # 터미널JSON 역할 모델
  local data=$1 role=$2 model=$3 got
  jq -e '(.argv // []) | length > 0' <<<"$data" >/dev/null || { echo "실행 인자를 읽지 못함"; return 1; }
  has() { jq -e --arg x "$1" '(.argv // []) | index($x) != null' <<<"$data" >/dev/null; }
  # start_codex는 sh -c '<스크립트>' sh <모델 또는 -> <모드>로 띄운다(모델이 생기기 전에는 sh <모드>). 나머지는 --model 인자로 남는다.
  got=$(jq -r '(.argv // []) as $v | if ($v[0] == "sh" and $v[1] == "-c") then (if ($v|length) == 6 then ($v[4] | if . == "-" then "" else . end) else "" end) else ($v | index("--model")) as $i | (if $i then $v[$i+1] else "" end) end' <<<"$data")
  [ "$got" = "$model" ] || { echo "모델이 .hc/team.json 과 다름: 실행 ${got:-CLI 기본값}, 설정 ${model:-CLI 기본값}"; return 1; }
  case "$role" in
    codex)
      local mode
      mode=$(jq -r '(.argv // []) as $v | if ($v[0] == "sh" and $v[1] == "-c") then $v[-1] elif ($v | index("--dangerously-bypass-approvals-and-sandbox")) then "bypass" elif ($v | index("workspace-write")) then "sandbox" else "-" end' <<<"$data")
      if [ "$CODEX_MODE" = bypass ]; then [ "$mode" = bypass ] || { echo "CODEX_MODE=bypass인데 우회 인자 없이 떠 있음"; return 1; }
      elif [ "$mode" != sandbox ]; then echo "sandbox 설정인데 샌드박스 인자(-s workspace-write)로 떠 있지 않음"; return 1; fi ;;
    agy)
      if has --dangerously-skip-permissions; then [ "$AGY_MODE" = bypass ] || { echo "AGY_MODE=$AGY_MODE 인데 우회 인자로 떠 있음"; return 1; }
      else [ "$AGY_MODE" != bypass ] || { echo "AGY_MODE=bypass인데 우회 인자 없이 떠 있음"; return 1; }; fi
      has --settings || { echo "허용 목록(--settings) 없이 떠 있음"; return 1; } ;;
    claude)
      jq -e --arg want "$ROOT/.hc/claude-qa-settings.json" '(.argv // []) as $v | ([range(0; ($v|length)-1) | select($v[.] == "--agent") | $v[.+1] == "hc-qa"] | any) and ([range(0; ($v|length)-1) | select($v[.] == "--settings") | $v[.+1] == $want] | any)' <<<"$data" >/dev/null \
        || { echo "QA 에이전트(--agent hc-qa)·QA 권한 파일(--settings)로 떠 있지 않음"; return 1; }
      if has --dangerously-skip-permissions || has --permission-mode; then echo "QA가 권한 우회·모드 변경 인자로 떠 있음"; return 1; fi ;;
  esac
}

check_terminal() {
  local target=$1 role=$2 reason=$3 model=$4 data summary status cwd hint key expected dialog perm screen
  data=$(hc get "$target") || { echo "경고: $target 조회 실패 ($reason)" >&2; return 1; }
  # agy는 foreground.name이 agy여도 status.app은 antigravity다.
  summary=$(jq -r '"state=\(.state // "-") cwd=\(.foreground.cwd // "-") agent=\(.status.app // .agent // .foreground.name // "-") status=\(.status.state // "-")"' <<<"$data") || return 1
  status=$(jq -r '.status.state // "-"' <<<"$data") || return 1
  hint=
  [ "$status" != - ] || hint=" 신뢰·권한 창일 수 있음."
  cwd=$(jq -r '.foreground.cwd // empty' <<<"$data") || return 1
  if [ -z "$cwd" ] && [ "$reason" != 재사용 ]; then
    cwd=$(jq -r '.cwd // empty' <<<"$data") || return 1
  fi
  if [ -n "$cwd" ]; then cwd=$(cd -P "$cwd" 2>/dev/null && pwd -P) || cwd=; fi
  if ! jq -e --arg root "$ROOT" --arg cwd "$cwd" --arg role "$role" '
    .state=="live" and $cwd==$root and
    (if $role=="agy" then .status.app=="antigravity"
     elif $role=="claude" then .status.app=="claude-code"
     else (.status.app // .agent // .foreground.name)==$role end)' <<<"$data" >/dev/null; then
    echo "경고: $target 재사용·준비 조건 불일치 ($reason; $summary).$hint hc read $target 으로 확인하세요." >&2
    return 1
  fi
  if ! perm=$(check_launch_args "$data" "$role" "$model"); then
    echo "경고: $target 실행 인자가 지금 설정과 다릅니다 ($reason; $perm). 자기가 띄운 터미널이면 작업이 없을 때 hc kill $target 후 다시 실행하세요." >&2
    return 1
  fi
  # 각 -c 주입값이 하나 이상 있고, 같은 키의 모든 값이 현재 통신 대상과 같아야 한다.
  if [ "$role" = codex ]; then
    for key in HC_TERMINAL_ID HC_TERMINAL_SOCKET; do
      expected=$HC_TERMINAL_SOCKET
      if [ "$key" = HC_TERMINAL_ID ]; then expected=$(jq -r '.address' <<<"$data") || return 1; fi
      if ! jq -e --arg k "shell_environment_policy.set.$key=" --arg expected "$expected" '
          (.foreground.argv // []) as $v
          | [range(0; ($v|length)-1) | select($v[.] == "-c") | $v[.+1] | select(startswith($k))] as $s
          | ($s|length) > 0 and all($s[]; . == ($k + "\"" + $expected + "\""))' <<<"$data" >/dev/null; then
        echo "경고: $target 의 $key 주입값 불일치 ($reason). Codex 보고가 엉뚱한 곳으로 갈 수 있습니다." >&2
        return 1
      fi
    done
    # 샌드박스 모드인데 첫 실행 권한 창 등에서 Full Access가 골라지면 인자(-s workspace-write)와 달리 제한 없이 돈다.
    # 화면 기록에서 Codex 이벤트 줄(• Permission selection requested: <값>)의 마지막 값이 정확히 Full Access이면 멈춘다.
    # 읽지 못하면 확인할 수 없으므로 멈춘다. 기록이 --lines 범위 밖으로 밀려나면 찾지 못한다(lead.md 5절).
    # bypass 모드는 원래 제한이 없으므로 검사하지 않는다.
    if [ "$CODEX_MODE" = sandbox ]; then
      if ! screen=$(hc read "$target" --lines 3000 2>/dev/null); then
        echo "경고: $target 화면 기록을 읽지 못해 Full Access 여부를 확인할 수 없습니다 ($reason). hc read $target 으로 확인하세요." >&2
        return 1
      fi
      perm=$(printf '%s\n' "$screen" | sed -n -E 's/^[[:space:]]*•[[:space:]]+Permission selection requested: (.*[^[:space:]])[[:space:]]*$/\1/p' | tail -1)
      if [ "$perm" = "Full Access" ]; then
        echo "경고: $target 은(는) Full Access로 바뀌어 있습니다 ($reason). 샌드박스 인자와 달리 제한 없이 실행됩니다. 작업이 없으면 hc kill $target 후 다시 실행하고, 권한 창에서는 Full Access를 고르지 마세요." >&2
        return 1
      fi
    fi
  fi
  case "$status" in
    idle|done)
      # Codex 첫 실행의 권한 선택 창은 떠 있어도 idle로 보인다. 현재 화면에 사람이 골라야 하는 창이 있으면 멈춘다.
      # 화면을 읽지 못하면 창이 없다고 보지 않는다.
      screen=$(hc read "$target" 2>/dev/null) || { echo "경고: $target 화면을 읽지 못해 창 여부를 확인할 수 없습니다 ($reason). hc read $target --lines 60 으로 확인하세요." >&2; return 1; }
      # 짧고 흔한 문구(Codex 시작 화면의 업데이트 안내 배너 등)는 창이 뜨는 마지막 15줄에서만 본다(hc.ps1과 같은 규칙).
      dialog=$({ printf '%s\n' "$screen" | grep -o -E 'Update Model Permissions|Trust this folder|Do you trust the contents|Do you trust the files|Requesting permission for|Run this command\?|Hooks need review'; printf '%s\n' "$screen" | tail -n 15 | grep -o -E 'Update available|Update now|enter confirm|enter continue'; } | head -1 || true)
      if [ -n "$dialog" ]; then
        echo "경고: $target 화면에 '$dialog' 창이 떠 있습니다 ($reason). 사용자가 그 터미널에서 직접 고른 뒤 다시 실행하세요." >&2
        return 1
      fi
      ;;
    working)
      if [ "$reason" = 재사용 ]; then
        echo "$target 사용 중 ($reason)" >&2
      else
        echo "경고: $target 신규 기동 준비 미완료 ($reason; $summary). hc read $target 으로 확인하세요." >&2
        return 1
      fi
      ;;
    *) echo "경고: $target 점검 필요 ($reason; $summary).$hint hc read $target 으로 확인하세요." >&2; return 1 ;;
  esac
}

# 권한 파일이 커밋된 내용과 다르면 띄우지 않는다(up.ps1과 같은 규칙). git 저장소가 아니면 검사하지 않는다.
if command -v git >/dev/null 2>&1 && git -C "$ROOT" rev-parse --verify -q HEAD >/dev/null 2>&1; then
  PERM_FILES=".hc/AGENTS.md .hc/claude-qa-settings.json .hc/agy-settings.mac.json .hc/agy-settings.win.json .hc/harness.json .hc/harness.mjs .hc/scope.mjs .hc/team.json .hc/team.mjs .hc/prompts.mjs .hc/doctor.mjs .hc/task.sh .hc/task.ps1 .hc/hc.ps1 .claude/agents .claude/skills"
  # shellcheck disable=SC2086
  CHANGED=$({ git -C "$ROOT" diff --name-only HEAD -- $PERM_FILES; git -C "$ROOT" ls-files --others --exclude-standard -- $PERM_FILES; } 2>/dev/null | tr '\n' ' ')
  if [ -n "${CHANGED// /}" ]; then
    echo "경고: 권한 파일이 커밋된 내용과 다릅니다: $CHANGED. 누가 왜 바꿨는지 git diff 로 확인하고, 맞으면 커밋한 뒤 다시 실행하세요." >&2
    exit 1
  fi
fi

# 역할별 모델(.hc/team.json). 지정이 없으면 빈 값 = CLI 기본값. art는 모델을 지정하지 않는다. 권한 파일 검사 뒤에 실행한다(team.mjs 도 검사 대상).
if [ -f "$ROOT/.hc/team.json" ]; then
  command -v node >/dev/null || { echo "경고: .hc/team.json 을 읽으려면 node 가 필요합니다" >&2; exit 1; }
  # 꺼 둔 에이전트는 띄우지도 검사하지도 않는다. 떠 있는 터미널은 그대로 둔다.
  OFF=$(node "$ROOT/.hc/team.mjs" off) || exit 1
  while read -r ROLE BY; do
    [ -n "$ROLE" ] || continue
    KIND=$ROLE; [ "$ROLE" != qa ] || KIND=claude
    case " $ART " in *" $ROLE "*) echo "경고: $ROLE 는 운영 설정에서 꺼져 있어 --art $ROLE 를 쓸 수 없습니다" >&2; exit 1 ;; esac
    KEEP=
    for SLOT in $SLOTS; do [ "${SLOT#*:}" = "$KIND" ] || KEEP="$KEEP $SLOT"; done
    SLOTS=$KEEP
    echo "참고: $ROLE 는 운영 설정에서 꺼져 있어 띄우지 않습니다(대신: $BY)." >&2
  done <<<"$OFF"
fi
for SLOT in $SLOTS; do
  command -v "${SLOT#*:}" >/dev/null || { echo "경고: 필요한 명령 없음: ${SLOT#*:} (쓰지 않는 에이전트면 .hc/task.sh team set agents.<역할> <대신 맡을 담당> 으로 끄세요)" >&2; exit 1; }
  [ "${SLOT%%:*}" = qa ] || continue
  for F in .claude/agents/hc-qa.md .hc/claude-qa-settings.json; do
    [ -f "$ROOT/$F" ] || { echo "경고: QA 설정 파일 없음: $F" >&2; exit 1; }
  done
done
for SLOT in $SLOTS; do
  M=
  if [ -f "$ROOT/.hc/team.json" ]; then M=$(node "$ROOT/.hc/team.mjs" model "${SLOT%%:*}") || exit 1; fi
  ROLE=${SLOT%%:*}
  printf -v "MODEL_${ROLE//-/_}" '%s' "$M"
done

# 기존 자식에 문제가 있으면 어느 역할도 새로 띄우지 않는다.
# mine 오류는 '없음'으로 보지 않고, 같은 역할 자식이 여럿이면 어느 것을 쓸지 모르므로 멈춘다.
EXISTING_codex= EXISTING_agy= EXISTING_art_codex= EXISTING_art_agy= EXISTING_qa=
for SLOT in $SLOTS; do
  ROLE=${SLOT%%:*} KIND=${SLOT#*:}
  T=$(mine "$P-$ROLE") || { echo "경고: $ROLE 기존 터미널 조회 실패" >&2; exit 1; }
  if [ "$(printf '%s' "$T" | grep -c .)" -gt 1 ]; then
    echo "경고: $ROLE 하위 터미널이 여러 개입니다 ($(echo $T)). 하나만 남기고 다시 실행하세요." >&2
    exit 1
  fi
  if [ -n "$T" ]; then
    M="MODEL_${ROLE//-/_}"
    if ! check_terminal "$T" "$KIND" 재사용 "${!M}"; then
      exit 1
    fi
  fi
  printf -v "EXISTING_${ROLE//-/_}" '%s' "$T"
done

STARTED=()
STARTED_ROLES=()
STARTED_MODELS=()
start_failed() {
  echo "경고: $1 기동 실패. 이번 실행에서 이미 띄운 터미널: ${STARTED[*]:-없음}" >&2
  exit 1
}

# 기본은 샌드박스. 이 프로젝트에서 승인한 .hc/local.env 값이 bypass일 때만 우회한다.
# --no-daemon은 hc 터미널 안에서 Codex를 유지하기 위해 필요하다.
start_codex() { # 이름 모델
  hc run --bg --name "$1" --cwd "$ROOT" ${LABEL[@]+"${LABEL[@]}"} -- sh -c '
    model=$1
    if [ "$2" = bypass ]; then
      set -- --dangerously-bypass-approvals-and-sandbox
    else
      set -- -s workspace-write -a never \
        -c "sandbox_workspace_write.network_access=true" \
        -c "sandbox_workspace_write.writable_roots=[\"$HOME/.local/state/herdr-core\"]"
    fi
    [ "$model" = - ] || set -- "$@" --model "$model"
    exec codex --no-daemon "$@" \
      -c "shell_environment_policy.set.HC_TERMINAL_ID=\"$HC_TERMINAL_ID\"" \
      -c "shell_environment_policy.set.HC_TERMINAL_SOCKET=\"$HC_TERMINAL_SOCKET\""' sh "${2:--}" "$CODEX_MODE" >/dev/null
}
# agy 허용 목록: 사용자 설정 폴더의 파일이 있으면 그것을, 없으면 공개 기본값(좁은 목록)을 쓴다.
# 넓힌 목록은 에이전트가 쓸 수 없는 프로젝트 밖(사용자 설정 폴더)에만 둔다. 프로젝트 안 파일은 샌드박스 에이전트도 고칠 수 있다.
AGY_SETTINGS="$ROOT/.hc/agy-settings.mac.json"
AGY_USER="${XDG_CONFIG_HOME:-$HOME/.config}/hc-agents/agy-settings.mac.json"
if [[ "$SLOTS" == *:agy* ]] && [ -f "$AGY_USER" ]; then
  if [ ! -r "$AGY_USER" ]; then
    echo "경고: $AGY_USER 을 읽을 수 없어 기본 목록으로 띄웁니다." >&2
  elif ! jq empty "$AGY_USER" >/dev/null 2>&1; then
    echo "경고: $AGY_USER JSON 파싱에 실패해 기본 목록으로 띄웁니다." >&2
  elif grep -q -E 'command\(\*\)|regex:\.\*\)' "$AGY_USER" 2>/dev/null; then
    echo "경고: $AGY_USER 에 전체 허용 항목(command(*) 등)이 있어 쓰지 않습니다. 기본 목록으로 띄웁니다." >&2
  elif [ "$?" -ne 1 ]; then
    echo "경고: $AGY_USER 의 전체 허용 항목 검사에 실패해 기본 목록으로 띄웁니다." >&2
  else
    AGY_SETTINGS=$AGY_USER
    echo "참고: agy 허용 목록으로 사용자 설정 $AGY_USER 를 씁니다." >&2
  fi
fi
# AGY_MODE=bypass(사용자 승인)이면 모든 도구 승인을 묻지 않는다. 이때 ask 목록도 적용되지 않는다.
AGY_BYPASS=()
[ "$AGY_MODE" = bypass ] && AGY_BYPASS=(--dangerously-skip-permissions)
start_agy() { # 이름 모델
  hc run --bg --name "$1" --cwd "$ROOT" ${LABEL[@]+"${LABEL[@]}"} -- agy --settings "$AGY_SETTINGS" ${AGY_BYPASS[@]+"${AGY_BYPASS[@]}"} ${2:+--model "$2"} >/dev/null
}
# QA: 세션 전체를 hc-qa 에이전트로, 권한은 이 세션에만 좁은 규칙(.hc/claude-qa-settings.json, 우회 없음).
start_claude() { # 이름 모델
  hc run --bg --name "$1" --cwd "$ROOT" ${LABEL[@]+"${LABEL[@]}"} -- claude --agent hc-qa --settings "$ROOT/.hc/claude-qa-settings.json" ${2:+--model "$2"} >/dev/null
}

for SLOT in $SLOTS; do
  ROLE=${SLOT%%:*} KIND=${SLOT#*:}
  E="EXISTING_${ROLE//-/_}"
  [ -z "${!E}" ] || continue
  N=$(pick_name "$P-$ROLE") || start_failed "$ROLE"
  M="MODEL_${ROLE//-/_}"
  "start_$KIND" "$N" "${!M}" || start_failed "$ROLE"
  STARTED+=("$N")
  STARTED_ROLES+=("$KIND")
  STARTED_MODELS+=("${!M}")
done

# 메시지에 의한 조기 반환은 역할별 총 60초 안에서 다시 기다린다.
FAIL=0
I=0
for N in ${STARTED[@]+"${STARTED[@]}"}; do
  DEADLINE=$((SECONDS+60))
  REASON=timeout
  while :; do
    REMAINING=$((DEADLINE-SECONDS))
    [ "$REMAINING" -gt 0 ] || break
    if ! RESULT=$(hc wait "$N" --timeout "$REMAINING"); then
      echo "경고: $N 대기 명령 실패" >&2
      REASON=wait_failed
      FAIL=1
      break
    fi
    if ! REASON=$(jq -er '.reason | select(type == "string")' <<<"$RESULT"); then
      echo "경고: $N 대기 결과에 reason 없음" >&2
      REASON=invalid_wait_result
      FAIL=1
      break
    fi
    [ "$REASON" = message ] || break
    REASON=timeout
  done
  check_terminal "$N" "${STARTED_ROLES[$I]}" "$REASON" "${STARTED_MODELS[$I]}" || FAIL=1
  I=$((I+1))
done

hc ls | jq -r --arg me "$ME" \
  '.terminals[] | select(.parent==$me) | "\(.address) \(.name) \(.agent) \(.status // "-")"'
exit $FAIL
