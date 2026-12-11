# Agent HQ 계약 (Claude 소유)

Herdr Desktop용 커스텀 레이아웃 `agent-hq`의 데이터 계약이다. 이 파일은 Claude만 고친다.
다른 담당자는 계약과 다른 점을 찾으면 고치지 말고 `blocked`로 보고한다.

## 0. 폴더와 실행 환경

```
herdr-hq/
  CONTRACT.md            이 파일
  layouts/agent-hq.json  레이아웃 (Claude)
  mods/agent-hq/         mod 하나 (props.view로 화면 구분)
    mod.json, main.js    진입점·데이터 적재·공유 상태 (Claude)
    roles.json           역할 설정 (Claude) — 역할 추가·제거는 이 파일만 고친다
    feed.mjs             Node CLI: .hc·git 읽기 (Codex)
    model.js             순수 함수: 상태 판정 (Codex)
    office.js            픽셀 사무실 화면 (Antigravity)
    panel.js, top.js     우측 패널·상단 바 (Antigravity)
    git-view.js          Git 히스토리·인라인 diff 화면 (Antigravity)
    duck.js, scene.js    Pixel HQ에서 복사한 MIT 그림 코드 (NOTICE.md 참고)
  test/                  feed·model 테스트 (Codex)
  fixtures/              화면 개발용 예시 모델 (Claude)
```

- mod 코드는 Herdr의 gpui-kit JavaScript다. HTML·CSS·DOM·Node API·`setTimeout`이 없다.
  타입 정의: `C:\Users\hwh\.config\herdr-app\gpui-kit.d.ts`, `herdr.d.ts`. 규약: 같은 폴더의 `AGENTS.md`.
- `model.js`, `office.js`, `panel.js`, `top.js`, `git-view.js`는 `import`로 `gpui-kit`·`gpui-base`·같은 폴더 파일만 쓴다.
  `model.js`는 아무것도 import하지 않는 순수 ES 모듈이다(Node 테스트에서도 그대로 불러온다).
- `feed.mjs`는 Node 18+ 표준 라이브러리만 쓴다. 쓰기 작업을 하지 않는다(읽기 전용).

## 1. feed.mjs (Node CLI)

```
node feed.mjs <프로젝트 폴더> [--limit N]     # N 기본 40, 1..200
```

- 항상 종료 코드 0, stdout에 JSON 한 개(UTF-8). 실패도 `{"ok":false,"error":"<한국어 한 줄>"}`.
- `<프로젝트>/.hc/`가 없으면 `{"ok":true, "hc":false, ...}`이고 tasks·open_tasks·events는 빈 배열.
- git이 없거나 저장소가 아니면 `git: null`. git 호출은 `child_process.execFileSync`(셸 없이), 시간 제한 5초.

```jsonc
{
  "ok": true,
  "hc": true,                         // .hc 폴더 존재
  "project": "C:\\Users\\hwh\\herdr-agent-team",
  "generated_ms": 1796950000000,
  "git": {
    "branch": "main",                 // 분리된 HEAD면 짧은 커밋 해시
    "toplevel": "C:/Users/hwh/herdr-agent-team",
    "worktree": false,                // git rev-parse --git-dir 와 --git-common-dir 가 다르면 true
    "ahead": 0, "behind": 0,          // 업스트림 없으면 null
    "changes": { "modified": 3, "added": 0, "deleted": 0, "untracked": 1, "conflicted": 0 },
    "files": [" M .gitignore", "?? herdr-hq/"], // Git 상태 앞 20개, XY + 공백 + 실제 경로(이름 변경·복사는 새 경로)
    "commits": [{ "hash": "…", "short": "…", "parents": [], "refs": [], "author": "…", "ms": 0, "subject": "…" }] // git log 최근 40개
  },
  "tasks": [                          // 최근 활동(아래 last_ms) 내림차순, limit개
    {
      "id": "rv1124-a1",
      "from": "t2",                   // tasks/<id>.md 첫 줄 "[hc-task] id=… from=…"
      "target": "t1f",                // tasks/<id>.env 의 TARGET=, 없으면 scope.json target, 없으면 null
      "kind": "task",                 // scope.json kind ("task"|"claim"), 없으면 "task"
      "fix_of": null,                 // scope.json fixOf
      "attempt": 0,
      "goal": "유지보수 절차 문서를 읽기 전용으로 리뷰한다.",   // "목표:" 줄 값, 160자 자름
      "scope": "없음",                // "담당 파일:" 줄 값
      "browser": false,               // "브라우저: 필요" 줄 존재
      "nudges": 0,                    // env NUDGES=
      "sent_ms": 1796900000000,       // tasks/<id>.md mtime (claim이면 scope.json mtime)
      "report": {                     // reports/<id>.md 없으면 null
        "status": "done",             // 첫 줄 "[hc-report] id=<id> status=(done|failed|blocked)", 형식 불일치면 "unknown"
        "ms": 1796910000000,          // mtime
        "summary": "…"                // "## 요약" 다음 첫 비어있지 않은 줄, 없으면 첫 줄 다음 첫 내용 줄. 200자 자름
      },
      "closed": null,                 // tasks/<id>.verified.json → {"type":"verified","ms","note"}, released.json → {"type":"released","ms","note":reason}
      "state": "done",                // released > verified > report.status > (env 있음 ? "working" : "pending")
      "last_ms": 1796910000000        // sent_ms, report.ms, closed.ms 중 최대
    }
  ],
  "open_tasks": [],                   // tasks 한도 밖의 working·pending 전체(같은 항목 형식과 정렬, tasks와 중복 없음)
  "events": [                         // 모든 task에서 만든 이벤트, ms 내림차순, 최대 60개
    { "ms": 1796900000000, "type": "assign", "id": "rv1124-a1", "from": "t2",  "to": "t1f", "text": "<goal>" },
    { "ms": 1796910000000, "type": "report", "id": "rv1124-a1", "from": "t1f", "to": "t2",  "status": "done", "text": "<summary>" },
    { "ms": 1796920000000, "type": "verify", "id": "rv1124-a1", "from": "t2",  "to": null, "text": "<note>" }
  ]
}
```

- `kind:"claim"`(Claude 직접 작업 예약)은 `from`을 scope.json target으로, 빈 `goal`을 `"직접 작업: <scope>"`로 채우고 assign 이벤트를 만들지 않는다.
- 이벤트 `type`: `assign`(일반 지시), `fix`(fix_of가 있는 재작업 지시), `qa`(browser가 true인 지시),
  `report`(보고 도착), `verify`(verified.json), `release`(released.json). 우선순위 fix > qa > assign.
- 파일은 BOM을 제거하고 CRLF·LF 모두 읽는다. 깨진 JSON·없는 파일은 그 항목만 건너뛴다.
- `tasks/*.body.txt`, `*.scope.json` 내용 중 baseline 등 큰 필드는 출력하지 않는다.

## 2. roles.json (역할 설정, 동적)

```jsonc
{
  "roles": [
    { "key": "pm", "label": "PM · 총괄", "agent": "Claude Code", "color": "#F59E0B",
      "species": "crab", "zone": "pm", "seat": true, "match": { "lead": true } },
    { "key": "backend", "label": "백엔드", "agent": "Codex", "color": "#22C55E",
      "species": "bot", "zone": "backend", "seat": true, "match": { "suffix": "-codex" } }
  ],
  "fallback": { "key": "guest", "label": "게스트", "agent": "기타", "color": "#94A3B8", "species": "sheep", "zone": "lounge", "seat": false }
}
```

- `match`: `{lead:true}`는 팀 리더(아래 3절), `{suffix}`는 터미널 `name`이 그 문자열로 끝남, `{app}`은 에이전트 `app`과 같음.
  위에서부터 첫 일치. 아무것도 안 맞는 팀원은 `fallback`.
- `seat: true`인 역할은 터미널이 없어도 빈 자리(`OFFLINE`)로 그린다. 역할 개수는 정해져 있지 않다.
- `zone`: `pm` `backend` `frontend` `qa` `art` `lounge` `server` 중 하나. 화면에서는 `backend`·`frontend`·`qa`·`art`를 하나의 개발실(`dev`, 팀별 열 좌석 6개)에 모아 그린다(office.js `ZONE_ALIAS`). 회의실은 없앴고 그 자리는 `git` 데이터(브랜치·원격 차이·변경 수·수정 중인 파일 목록)를 그리는 Git 작업실(`git`, 사람 배치 없음)이다.
- `species`: duck.js의 `crab` `bot` `arch` `penguin` `pi` `sheep` `herald`. 몸 색은 `color`로 칠한다.

## 3. model.js (순수 함수)

```js
export const STATES = ["OFFLINE","ERROR","BLOCKED","COMMUNICATING","TESTING","WORKING","WAITING","COMPLETED","IDLE"];
export const UNSUPPORTED = [ /* 아래 4절 표의 미지원 항목 문자열 */ ];
export function buildModel({ terminals, spaces, activeSpace, roles, feed, now }) → Model
```

입력:
- `terminals`: herdr `terminals()` 그대로(각 항목 `address`, `name`, `parent`, `state`("live"|"exited"…),
  `exit_code`, `status`("working"|"blocked"|"done"|"idle"|null), `report`(`{app,msg,state}`|null), `labels`,
  `foreground`(`{name,cwd,argv}`|null), `cwd`, `created_ms`, `status_ms`, `finished_ms`, `program`(`{key,name}`)).
- `spaces`: herdr `spaces()`. `activeSpace`: 보여 줄 space id(없으면 `spaces`의 active).
- `roles`: roles.json 객체. `feed`: 1절 JSON 또는 null(아직 없음·실패). `now`: ms.

팀 고르기:
1. 리더 후보 = `labels["herdr.space"] === activeSpace`이고 `status`가 있는(에이전트) live 터미널.
2. 후보 중 live 자식(다른 터미널의 `parent`가 자기 주소)이 가장 많은 것이 리더. 동률이면 `status_ms`가 큰 것. 후보가 없으면 리더 없음.
3. 팀원 = 리더 + `parent === 리더`인 터미널(live 또는 종료 시각이 10분 이내). 종료 시각은 `finished_ms`를 우선하고 없으면 `status_ms`를 쓴다. 리더 없으면 후보 전부를 팀원으로(역할 매칭은 동일).

상태 판정(위에서부터 첫 해당, 팀원 m, m의 "현재 작업" = feed.tasks와 feed.open_tasks에서 target===m.address인 가장 최근 것):

| 상태 | 조건 (실제 데이터만) |
|---|---|
| OFFLINE | 터미널 없음(seat 빈 자리) 또는 state가 live가 아님(exit_code 0) |
| ERROR | state가 live가 아니고 exit_code가 0이 아님, 또는 현재 작업 report.status==="failed"이고 그 보고가 10분 이내이고 m이 working이 아님 |
| BLOCKED | status==="blocked", 또는 현재 작업 report.status==="blocked"(10분 이내, working 아님) |
| COMMUNICATING | m이 from 또는 to인 feed 이벤트가 20초 이내 |
| TESTING | status==="working"이고 (현재 작업이 열려 있고 browser===true, 또는 foreground.name이 테스트 실행기 `pytest` `vitest` `jest` `playwright` 포함, 또는 역할 zone==="qa") |
| WORKING | status==="working" |
| WAITING | (리더) 열린 작업(state가 working·pending)이 1개 이상 / (팀원) 현재 작업이 열려 있음 |
| COMPLETED | status==="done"이고 status_ms 1분 이내, 또는 현재 작업 state가 done·verified이고 그 시각 1분 이내(지나면 IDLE=휴식) |
| IDLE | 그 밖 (status idle 또는 에이전트 상태 보고 없음) |

THINKING은 Herdr가 working과 구분해 주지 않으므로 판정하지 않는다(UNSUPPORTED에 넣는다).

출력:

```jsonc
{
  "ok": true, "error": null,            // feed.ok가 false면 ok:false, error=feed.error (모델은 터미널만으로 계속 만든다)
  "now": 0,
  "project": { "name": "herdr-agent-team", "dir": "C:\\…" } | null,   // 리더 cwd(foreground.cwd 우선) 기준, 이름은 마지막 폴더명
  "space": { "id": "...", "name": "..." } | null,
  "git": <feed.git> | null,
  "members": [{
    "id": "t3g" | "seat:qa",            // 주소, 빈 자리면 "seat:<role.key>"
    "address": "t3g" | null,
    "role": { /* roles.json 항목 그대로 */ },
    "lead": false,
    "name": "herdr-agent-team-codex",   // 터미널 name, 없으면 role.agent
    "state": "WORKING",
    "status": "working" | null,         // herdr 원본
    "since_ms": 0 | null,               // status_ms
    "uptime_ms": 0 | null,              // now - created_ms
    "app": "codex" | null,
    "program": "Codex" | null,          // program.name
    "msg": "…" | null,                  // report.msg (에이전트가 스스로 알린 현재 활동)
    "cwd": "…" | null,
    "task": <feed task> | null,         // 현재 작업
    "open_tasks": 0                     // 리더: 열린 작업 수, 팀원: 자기 열린 작업 수
  }],                                    // 순서: roles.json 순서, 같은 역할은 주소순, fallback은 맨 끝
  "tasks": <feed.tasks> | [],
  "events": <feed.events> | [],
  "links": [{ "from": "t2", "to": "t3g", "type": "assign", "id": "…", "ms": 0, "text": "…" }],
                                         // 60초 이내 이벤트 중 from·to가 모두 팀원 id인 것. ms 내림차순, 최대 8
  "counts": { "total": 4, "OFFLINE": 1, "WORKING": 2, … },   // STATES 모든 키 포함(0 포함)
  "alerts": [{ "level": "error" | "warn", "text": "…", "member": "t3g" | null }],
                                         // ERROR·BLOCKED 팀원, feed 실패, 보고 누락 의심(열린 작업인데 대상이 idle이고 sent 5분 경과)
  "unsupported": [ … ]
}
```

## 4. 정보 지원 범위

| 항목 | 출처 | 지원 |
|---|---|---|
| 현재 프로젝트·Workspace | 리더 cwd, `spaces()` | 지원 |
| 담당 업무·진행 상태 | feed.tasks, report.msg | 지원 |
| 실행 시간 | created_ms, status_ms | 지원 |
| 사용 AI 엔진 | app·program.name | 지원(모델명은 미지원: 전역 statusLine 설정이 필요) |
| 브랜치·Worktree | feed.git | 지원 |
| 에이전트 간 메시지 | feed.events (.hc 작업·보고 파일) | 지원 |
| 테스트 결과 | 보고 상태·요약, verified 메모 | 부분(테스트 로그 파싱 미지원) |
| Git 변경 | feed.git | 지원 |
| 오류·승인 요청 | blocked 상태, failed 보고, 종료 코드 | 지원(승인 창 내용은 터미널에서 확인) |
| 토큰 사용량·한도 | usage.mjs (7절) | 도구별로 다름: Codex 한도·토큰 지원, Claude Code 토큰·모델 지원(한도 미지원), Antigravity 모델만 |
| THINKING 상태 | — | 미지원 |

## 5. 공유 상태 (mod 복사본끼리)

- `shared("agent-hq.feed")`: 1절 feed JSON + `dir`. main.js의 loader 복사본만 쓴다.
  각 화면 복사본은 render마다 `buildModel`을 직접 불러 Model을 만든다(터미널 상태는 Herdr 실시간 데이터).
- `shared("agent-hq.roles")`: roles.json 내용. loader가 시작할 때 한 번 쓴다.
- `shared("agent-hq.animate")`: 상단 바의 애니메이션 끔 버튼(false면 끔).
- `shared("agent-hq.selected")`: 선택한 member id 또는 null. 화면들이 쓴다.
- `layoutOptions().animate` (switch, 기본 true): false면 `.loop()`·`.frames()` 같은 움직임을 쓰지 않는다.
- 화면 전환: 레이아웃 stack `center`의 자식 `office` / `dev` / `git` / `ops`. `run("layout.select", {stack:"center", child})`.
- 선택(`onSelect`, 한 번 클릭): `shared("agent-hq.selected")` 갱신만. 열기(`onOpen`, 더블 클릭 `click_count>=2`·"터미널 열기"): `run("terminal.peek", {terminal})` — 모든 봇 같은 팝업(하단 터미널 블록 없음).
- 모델 입력의 `status_ms`는 원본 그대로(리더 선출용). 화면의 `since_ms`만 main.js가 `agents().since`로 바꾼다.
- feed 실패는 팀원이 있으면 `ok:true` + `alerts`의 error로 바꿔 터미널 상태를 계속 그린다. Core 연결은 `machines()`로 판단한다.

## 6. 화면 함수 (Antigravity)

```js
// office.js
export function officeView(model, { width, height, selected, animate, theme, onSelect, onOpen }) → Element
// panel.js
export function panelView(model, { width, height, selected, theme, onSelect, onOpen }) → Element
// top.js
export function topView(model, { width, theme, view, animate, onSelectView, onToggleView, onToggleAnimate, onSelect }) → Element
// git-view.js
export function gitView(model, { width, height, theme, selectedCommit, detail, loadingDetail, selectedFile, fileDiff, loadingFile, onSelectCommit, onSelectFile, onRefresh }) → Element
```

- `onSelect(memberId, cx)`, `onOpen(memberId, cx)`, `onSelectView(child, cx)`, `onToggleView(cx)`, `onToggleAnimate(cx)`, `onSelectCommit(hash, cx)`, `onSelectFile(fileInfo, cx)`, `onRefresh(cx)`는 main.js가 넘긴다.
  화면 함수는 `run`·`setShared`·`exec`를 직접 부르지 않는다.
- 모든 화면은 model.ok가 false이거나 members가 비어도 깨지지 않고 안내 문구를 보인다.
- 모든 글자는 한국어. 색은 역할 `color`와 `theme()` 이름을 쓴다(다크 테마 기준).

## 7. 운영 관리 (AI 사용량 · 작업 타임라인 · 장애 관리)

상단 바의 "운영 관리" 버튼이 center stack 자식 `ops`(props `{view:"ops"}`)를 연다. 사무실 그래픽은 바꾸지 않는다.
읽기는 지금처럼 loader 복사본의 Node 스크립트가 하고, 쓰기(복구·이력)는 7.5의 제어 스크립트 하나만 한다.

### 7.1 usage.mjs (Node CLI, 읽기 전용)

`node usage.mjs <프로젝트 폴더>` → stdout JSON 한 줄, 종료 코드 0(읽기 실패도 도구별 `error`로 담는다).

```jsonc
{ "ok": true, "generated_ms": 0,
  "tools": [ {
    "key": "claude" | "codex" | "agy",          // member.app 과 연결: claude-code→claude, codex→codex, antigravity→agy
    "label": "Claude Code",
    "model": "claude-opus-5-5" | null,         // 이 프로젝트에서 가장 최근 세션의 모델(로그에 적힌 값 그대로)
    "updated_ms": 0 | null,                    // 사용한 원본 데이터의 가장 최근 시각(기록 시각 또는 파일 mtime)
    "sessions": [ { "id": "앞 8자", "model": "…" | null, "updated_ms": 0,
                    "tokens": { "input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "reasoning": 0 } | null } ],
    "limits": [ { "name": "5시간" | "7일" | "<N>분", "used_percent": 0, "window_minutes": 300, "resets_ms": 0 | null } ] | null,
    "limit_reached": true | false | null,      // 한도 도달이 원본에 기록된 경우만 true
    "plan": "plus" | null,
    "credits": { "balance": "0", "unlimited": false, "has_credits": false } | null,
    "cost": { "usd": 0, "source": "원본 필드 이름", "session": "그 값을 남긴 세션 ID 앞 8자" } | null,  // sessions[].cost 에도 세션별 값   // 원본에 실제 비용 값이 있을 때만. 단가로 계산한 추정치는 넣지 않는다
    "unsupported": { "limits": "사유", "tokens": "사유", "cost": "사유", "model": "사유" },  // null 인 항목마다 한 줄 사유
    "recent_errors": [ { "ms": 0, "kind": "network" | "limit" | "other", "text": "120자 이내" } ],  // 최근 30분, 원본에 오류 기록이 있을 때만
    "error": null | "읽기 실패 사유"
  } ] }
```

- 출처(공식 로컬 기록만, AI 요청·로그인·설정 변경 없음):
  - Codex: `$CODEX_HOME`(기본 `~/.codex`)`/sessions/**/rollout-*.jsonl`. 토큰은 `event_msg`/`token_count`의 `info.total_token_usage`, 한도는 가장 최근 `rate_limits`(primary·secondary: `used_percent`·`window_minutes`·`resets_at`초), 모델은 마지막 `turn_context.payload.model`. 세션은 `session_meta.payload.cwd`가 프로젝트 폴더인 것. 한도는 계정 단위라 폴더와 무관하게 가장 최근 값.
  - Claude Code: `$CLAUDE_CONFIG_DIR`(기본 `~/.claude`)`/projects/<폴더 인코딩>/*.jsonl`(인코딩: 경로의 영문·숫자 밖 글자를 모두 `-`로. 예: `C:\Users\a\proj` → `C--Users-a-proj`). assistant 메시지의 `message.usage`를 `message.id`별 한 번만 합산, 모델은 `message.model`. 구독 한도는 로컬 기록이 없어 미지원(statusLine 연동은 전역 설정 변경이라 사용자 승인 필요). 
  - Antigravity: `~/.gemini/antigravity-cli/log/cli-*.log` 중 가장 최근 파일의 마지막 `model override to backend: label="…"`. 토큰·한도·비용은 로컬 기록이 없어 미지원.
- 범위: 최근 7일 안에 바뀐 파일만, 도구마다 세션 최대 3개. 이메일·계정 ID·전체 경로는 출력하지 않는다.
- 캐시: `os.tmpdir()/agent-hq/usage-cache-v1.json`에 파일별 `{size, mtimeMs, offset, 누적값}`을 두고 늘어난 부분만 읽는다(크기가 줄면 처음부터). `.hc` 안에 쓰지 않는다(감시 신호가 돌지 않게).
- loader는 운영 관리 화면이 열려 있을 때 60초, 아닐 때 300초 간격으로 실행하고 `shared("agent-hq.usage")`에 `{...결과, dir}`를 둔다. 창이 숨겨져 있으면 실행하지 않는다.

### 7.2 feed.mjs 추가 필드 (하위 호환)

- `timeline`: 기간 제한 없는 모든 작업의 요약 배열(최근 40개 제한과 별개).
  `{ id, goal, from, target, kind, fix_of, attempt, nudges, state, sent_ms, started_ms|null, pending_submit, report_ms|null, report_status|null, closed_ms|null, closed_type|null }`
  - `started_ms`: `.hc/tasks/<id>.env`의 `STARTED_MS`(task 스크립트가 대상의 차례 시작을 확인한 시각). 이 기능 전 작업은 null — 화면은 "시작 시각 기록 없음"으로 보이고 할당 시각으로 대신하지 않는다.
  - `pending_submit`: env의 `PENDING=1`.
- `ops_history`: `.hc/ops/history.jsonl` 마지막 200줄(형식 7.5), 최신순. 파일이 없으면 `[]`.
- `node feed.mjs <폴더> --timeline`: `{ ok, dir, timeline, ops_history }`만 낸다(다른 프로젝트 필터용, git 읽지 않음).

### 7.3 ops-model.js (순수 함수, 테스트 대상)

```js
export function buildTimeline(records, { now, from, to, members }) → {
  rows: [ { agent: "<target 주소 또는 이름>", member_id|null, name, color, segments: [
    { task_id, kind: "wait"|"work"|"verify"|"error", start_ms, end_ms, open: bool } ] } ],
  parallel: [ { start_ms, end_ms, count } ],        // work 구간이 2개 이상 겹치는 시간대
  tasks: { [id]: { ...record, wait_ms|null, work_ms|null, verify_ms|null, total_ms|null, rework: n } } }
export function buildIncidents({ model, terminals, timeline, usage, history, core, now }) → [ Incident ]
// terminals: Herdr terminals() 원본(exit_code·signal·finished_ms·state 사용), core: machines() 항목의 layout 값
```

- 구간: wait = sent→started, work = started→report(없으면 now, open), verify = report(done)→closed(verified), error = report(failed|blocked)→다음 재작업 sent 또는 closed. 둘 다 없으면 report 시각의 점(start=end, 화면은 최소 폭으로 그림)이며 now 까지 늘이지 않는다. started가 없으면 wait·work를 만들지 않고 sent~report를 `work`가 아닌 표시 없는 점으로 둔다(segments에 넣지 않고 tasks에만).
- 행: 기간 안의 segments가 있는 대상 + 현재 members. 대상(주소 또는 터미널 이름)이 현재 member 가 아니면 roles 의 suffix 규칙(model.js 와 같음)으로 역할을 찾는다. 그 역할의 현재 member 가 한 명이면 그 행에 합치고, 아니면 역할 이름·색으로 따로 둔다. 역할이 없을 때만 fallback 색과 원래 이름. 에이전트가 늘거나 줄면 그대로 따라간다.
- rework: 같은 원 작업(fix_of 사슬의 뿌리)에 붙은 재작업 수. 재작업 한도는 기존 scope.mjs의 3회를 그대로 쓴다.

Incident:
```jsonc
{ "key": "kind:대상:작업", "kind": "exited"|"core"|"approval"|"no_start"|"report_missing"|"limit"|"network"|"repeat_fail"|"stalled",
  "level": "confirmed" | "suspected", "member_id": "…"|null, "address": "t3g"|null, "name": "BE노예", "task_id": "…"|null,
  "since_ms": 0, "cause": "한국어 한 줄(근거 값 포함)", "recoverable": true, "actions": ["open","recheck","nudge","retry","restart","report_pm"],
  "attempts": 0,          // ops_history 에서 같은 key 의 복구 동작 수
  "last_ok_ms": 0|null,   // 마지막으로 정상이 확인된 기록 시각
  "log": "hc read <주소> --lines 100" }
```

판정 규칙(실제 값이 있을 때만, 없으면 만들지 않는다):

| kind | level | 조건 |
|---|---|---|
| exited | confirmed | 팀원 터미널 `state`가 live가 아니고 `exit_code`≠0 또는 `signal` 있음. exit_code 0 은 열린 작업이 있을 때만 suspected |
| core | confirmed | `machines()` layout `unavailable` |
| approval | confirmed | 상태 BLOCKED(승인·입력 대기) |
| no_start | confirmed / suspected | kind=task 만(claim 제외). 열린 작업이 `pending_submit` 인 채 sent 후 1분 초과·24시간 이내 → 대상이 working 이 아니면 confirmed, working 이면 suspected(수동 확정 뒤 PENDING 줄이 남은 경우). 정상 전송의 몇 초짜리 PENDING 은 제외. started 없이 sent 후 3분 초과이고, 대상이 지금 살아 있는 팀원이며 working 이 아니고, sent 가 24시간 이내 → suspected |
| report_missing | confirmed / suspected | kind=task 만. 열린 작업(working)인데 대상이 살아 있는 팀원이고 idle·done 으로 2분 이상: started 있으면 confirmed, 없으면 suspected |
| limit | confirmed | usage `limit_reached` true 또는 한도 `used_percent`≥100 (해당 도구를 쓰는 팀원마다) |
| network | suspected | usage `recent_errors`에 network. Antigravity 는 로그가 전역이라 cause 에 "전역 로그 기준"을 적는다 |
| repeat_fail | confirmed | 같은 뿌리 작업에서 failed·blocked 보고 2회 이상, 또는 재작업 3회 도달. 계열에 열린 작업이 없고 마지막 작업이 done 보고·verified·released 로 끝났으면 해소(만들지 않음) |
| stalled | suspected | WORKING 상태가 30분 넘게 바뀌지 않고 열린 작업 보고 없음. 절대 confirmed 로 만들지 않는다 |

- actions: open·recheck 는 항상. nudge = report_missing·no_start(suspected) 이고 nudges<2·보고 없음. retry = 마지막 보고가 failed·blocked 이고 재작업 3회 미만·같은 뿌리에 열린 작업 없음. restart = exited, 또는 task_id 가 없는 장애(열린 작업이 있으면 ops-control 이 거부하므로 넣지 않음)이면서 approval 아님 && 대상이 working 아님. report_pm = 대상이 리더가 아닐 때. 승인 대기(approval)는 자동 처리하지 않고 open 만 권한다.

### 7.4 화면 (Antigravity)

```js
// ops-view.js
export function opsView(model, { width, height, theme, tab, usage, timeline, incidents, period, project, projects, selectedTask, confirming, busy, lastResult,
  onSelectTab, onSelectPeriod, onSelectProject, onSelectTask, onAction, onOpen, onRefresh }) → Element
```

- tab: `"usage"|"timeline"|"incidents"`. period: `"today"|"24h"|"7d"|"all"`. projects: `[{dir, name}]`(Workspace별 리더 폴더). confirming: 확인 대기 중인 `{key, action}` 또는 null.
- onAction(action, incident, cx): restart 는 첫 클릭에 confirming 만 켜고 두 번째 클릭(같은 버튼 "정말 재시작")에서 실행. 다른 동작은 바로 실행. busy 동안 버튼 비활성.
- 사용량: 도구별 카드, 한도는 진행 바(사용 %, 남은 %, 초기화 시각). 토큰·비용·모델·갱신 시각. null 항목은 "미지원 — 사유". 진행 바는 실제 used_percent 만 쓴다.
- 타임라인: 가로 시간, 세로 에이전트, 역할 색. wait(옅게)·work(진하게)·verify(테두리)·error(빨강) 구분, parallel 은 위쪽 띠. 진행 중(open)은 now 까지. 클릭하면 아래 상세(ID·목표·담당·할당·시작·보고·검증·소요·대기·재작업·nudge).
- 장애: confirmed 와 suspected 를 따로 묶고, 항목마다 7.3 필드와 actions 버튼.

### 7.5 ops-control.mjs (제어 계층, Claude)

`node ops-control.mjs <프로젝트 폴더> <동작> --lead <리더 주소> [--task <ID>] [--target <주소>] [--key <장애 key>] [--confirm]` → stdout JSON `{ ok, code, message, task? }`.

| 동작 | 실제 처리 | 막는 조건 |
|---|---|---|
| recheck | 이력만 남긴다(화면이 다시 읽음) | — |
| nudge | `task.ps1`·`task.sh nudge <ID>` (HC_TERMINAL_ID=리더) | 스크립트의 기존 검사(보고 있음, 2회 초과, PENDING, 창) |
| retry | 원 지시 본문으로 새 ID `<ID>-r<n>`을 `send <대상> <새ID> --fix-of <ID>` | 마지막 보고가 failed·blocked 아님, 같은 뿌리에 열린 작업, 대상 working, scope 재작업 한도(코드 6) |
| restart | `--confirm` 필수. `hc kill <대상>` 뒤 기동 스크립트(`up.ps1`·`up.sh`, 역할에 맞는 `--qa`·`--art`) | 리더의 자식이 아닌 터미널, 대상이 working, 대상에 열린 작업이 있는데 터미널이 살아 있음 |
| report_pm | `hc send <리더> "[hc-ops] 장애 보고 …"` | 대상이 리더 |
| record | 장애 열림·해소를 이력에 남긴다(`--key`, `--state open|resolved`) | — |

- `--key`는 `[A-Za-z0-9._:-]` 160자 이내만 받는다(줄바꿈·`[hc-` 머리말 끼워 넣기 방지). report_pm 은 `--key`가 필수다. 메시지는 "Agent HQ 제어 스크립트 실행"이라고만 적고 누가 눌렀는지 단정하지 않는다(받는 쪽은 지시가 아닌 알림으로만 다룬다).
- main.js 는 제어 호출 제한 시간을 restart 240초, 그 밖 120초로 둔다. 장애 판정·record 동기화는 매초가 아니라 feed·usage 갱신 시와 10초 간격으로 하고, 시작·프로젝트 전환 시 열린 장애 집합을 `ops_history`의 key별 마지막 record 상태로 다시 만든다(중복 open 방지, 사라진 장애는 resolved).
- 모든 동작은 `.hc/ops/history.jsonl`에 한 줄을 덧붙인다: `{ms, action, key, task, target, ok, code, message}`. 파일 삭제·작업 파일 수정은 하지 않는다.
- 승인 창은 누르지 않는다. 기존 스크립트가 거부하면 그 메시지와 종료 코드를 그대로 돌려준다.
