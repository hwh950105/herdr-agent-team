# Agent HQ 계약

Herdr Desktop용 커스텀 레이아웃 `agent-hq`의 데이터 계약이다. 이 파일은 PM만 고친다(역할을 맡은 AI는 `.hc/team.json`이 정한다). 나머지 파일의 담당은 작업마다 지시문의 `담당 파일:`로 정한다.
다른 담당자는 계약과 다른 점을 찾으면 고치지 말고 `blocked`로 보고한다.

## 0. 폴더와 실행 환경

```
herdr-hq/
  CONTRACT.md            이 파일
  layouts/agent-hq.json  레이아웃
  mods/agent-hq/         mod 하나 (props.view로 화면 구분)
    mod.json, main.js    진입점·데이터 적재·공유 상태
    roles.json           역할의 화면 표시(이름·색·자리). 역할 종류와 고를 수 있는 AI는 .hc/team.mjs의 ROLES가 정한다
    feed.mjs             Node CLI: .hc·git 읽기
    team.mjs             .hc/team.mjs의 사본: 운영 설정 검증·저장
    messages.mjs         .hc/messages.mjs의 사본: 스크립트 출력의 영어 글(프로젝트의 lang을 따름), 지시·보고 표시의 두 언어 이름
    catalog.mjs          고를 수 있는 역할·AI·모델·생각 깊이(JSON 한 줄). 읽기 전용
    apply.mjs            적용 버튼: team.json만 커밋하고 프로젝트의 `up --apply` 실행
    git-env.mjs          git을 부를 때 저장소 설정의 필터·hook·서명 프로그램과 원격 통신을 끄는 환경 변수(feed·git-detail·apply 공용). 필터를 끄므로 Git LFS 파일은 시각만 바뀌어도 수정됨으로 보일 수 있고, 필요한 내용이 없는 partial clone은 git 정보가 비어 보인다
    git-detail.mjs       Git 화면의 커밋·파일 상세(git show·diff). 화면 코드는 git을 직접 부르지 않는다
    limits.mjs           AI별 남은 한도(JSON 한 줄). 각 CLI의 조회 명령만 쓰고 읽기 전용
    limits-view.js       왼쪽 하단 한도 줄과 설정 화면의 한도 카드
    settings.js          설정 화면
    i18n.js              화면 문구 번역(tr`…`, 영어 표)
    session.mjs          feed.mjs가 쓰는 세션 기록 읽기: 실제 모델·최근 사용량·활동 시각
    model.js             순수 함수: 상태 판정
    office.js            픽셀 사무실 화면(배치와 상태)
    panel.js, top.js     우측 패널·상단 바
    git-view.js          Git 히스토리·인라인 diff 화면
    duck.js              Pixel HQ에서 복사한 MIT 그림 코드 (NOTICE.md 참고)
  test/                  feed·model 테스트
  fixtures/              화면 개발용 예시 모델
```

- mod 코드는 Herdr의 gpui-kit JavaScript다. HTML·CSS·DOM·Node API·`setTimeout`이 없다.
  타입 정의: `C:\Users\hwh\.config\herdr-app\gpui-kit.d.ts`, `herdr.d.ts`. 규약: 같은 폴더의 `AGENTS.md`.
- `model.js`, `office.js`, `panel.js`, `top.js`, `git-view.js`는 `import`로 `gpui-kit`·`gpui-base`·같은 폴더 파일만 쓴다.
  `model.js`는 아무것도 import하지 않는 순수 ES 모듈이다(Node 테스트에서도 그대로 불러온다).
- `feed.mjs`는 Node 18+ 표준 라이브러리만 쓴다. 쓰기 작업을 하지 않는다(읽기 전용).

## 1. feed.mjs (Node CLI)

```
node feed.mjs <프로젝트 폴더> [--limit N] [--agent <주소>:<앱>:<PID>]...     # N 기본 40, 1..200. 앱: claude-code|codex|antigravity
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
    "files": [" M .gitignore", "?? herdr-hq/"], // Git 상태 앞 20개(전체 수는 changes의 합), XY + 공백 + 저장소 맨 위 폴더 기준 경로(이름 변경·복사는 새 경로)
    "commits": [{ "hash": "…", "short": "…", "parents": [], "refs": [], "author": "…", "ms": 0, "subject": "…" }] // git log 최근 40개
  },
  "agents": {                         // --agent로 받은 주소별. 세션 기록을 못 찾거나 형식이 바뀌었으면 null(미확인)
    "t3g": {
      "model": "gpt-x",               // 못 읽으면 null
      "source": "session",            // "session"(세션 기록) | "log"(agy 로그의 표시 이름, 추정)
      "activity_ms": 0,               // 기록 파일 mtime
      "usage": { "input": 0, "cached": 0, "output": 0, "context_window": null } | null, // 마지막 응답 1회. input은 캐시 포함. 값 없음은 null, 0과 다르다
      "limits": [{ "window_minutes": 300, "used_percent": 24, "resets_ms": 0 }]          // codex만
    }
  },
  "team": {                           // .hc/team.json. .hc가 없으면 null
    "settings": { "mode", "workers", "verification", "review", "roles": { "<역할>": { "label", "prompt", "on", "ai", "model", "effort" } } } | null, // 검증을 통과한 값. 파일이 없거나 잘못되면 null
    "error": null,                    // 잘못됐을 때 이유
    "names": { "<역할>": "이름" },      // 사용자가 지은 이름과 추가한 역할의 이름. 기본 이름이면 없다
    "canLang": true, "canRoles": true, // 이 프로젝트의 템플릿이 답변 언어·추가한 역할(동시 위임 3 이상 포함)을 아는지
    "uncommitted": false              // 커밋하지 않은 변경이 있으면 true(기동 스크립트가 멈춘다). git이 없으면 null
  },
  "suite": { "status": "pass", "ms": 0 } | null, // results.jsonl의 마지막 통합 검사(작업 ID 없는 scope full). status 값은 아래 check와 같다. 지금 소스와 맞는지는 판정하지 않는다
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
        "verdict": null,              // done 보고 요약의 "판정: 통과|조건부|불합격". 없거나 애매하면("통과하지 못함" 등) null
        "ms": 1796910000000,          // mtime
        "summary": "…"                // "## 요약" 다음 첫 비어있지 않은 줄, 없으면 첫 줄 다음 첫 내용 줄. 200자 자름
      },
      "closed": null,                 // tasks/<id>.verified.json → {"type":"verified","ms","note"}, released.json → {"type":"released","ms","note":reason}
      "check": null,                  // {"status","verified"}. verified:true는 verify 때 저장된 증거(PASS·PARTIAL·MANUAL, 증거 없이 확정했으면 NONE),
                                      // false는 results.jsonl의 마지막 실행(pass·fail·timeout·cancelled·unfinished·unknown, 검사 도중 소스가 바뀌었거나 계획한 명령을 다 돌리지 않은 통과도 unknown). 지금 소스와 맞는지는 판정하지 않는다
      "state": "done",                // released > verified > report.status > (env 있고 PENDING=1이 아님 ? "working" : "pending")
      "last_ms": 1796910000000        // sent_ms, report.ms, closed.ms 중 최대
    }
  ],
  "open_tasks": [],                   // tasks 한도 밖의 working·pending·blocked와 닫지 않은 불합격·조건부 검토 전체(같은 항목 형식과 정렬, tasks와 중복 없음)
  "events": [                         // 모든 task에서 만든 이벤트, ms 내림차순, 최대 60개
    { "ms": 1796900000000, "type": "assign", "id": "rv1124-a1", "from": "t2",  "to": "t1f", "text": "<goal>" },
    { "ms": 1796910000000, "type": "report", "id": "rv1124-a1", "from": "t1f", "to": "t2",  "status": "done", "text": "<summary>" },
    { "ms": 1796920000000, "type": "verify", "id": "rv1124-a1", "from": "t2",  "to": null, "text": "<note>" }
  ]
}
```

- `kind:"claim"`(PM 직접 작업 예약)은 `from`을 scope.json target으로, 빈 `goal`을 `"직접 작업: <scope>"`로 채우고 assign 이벤트를 만들지 않는다. 상대가 받았는지 확인하지 못한 첫 전송(`PENDING=1`)도 확인될 때까지 만들지 않는다.
- 이벤트 `type`: `assign`(일반 지시), `fix`(fix_of가 있는 재작업 지시), `qa`(browser가 true인 지시),
  `report`(보고 도착), `verify`(verified.json), `release`(released.json). 우선순위 fix > qa > assign.
- 파일은 BOM을 제거하고 CRLF·LF 모두 읽는다. 깨진 JSON·없는 파일은 그 항목만 건너뛴다.
- 세션 기록에서는 모델명·숫자·시각만 꺼낸다. 대화 본문은 출력하지 않는다.
- 프로젝트 폴더의 스크립트(`.hc/scope.mjs` 등)를 실행하지 않는다. Workspace를 여는 것만으로 그 프로젝트의 코드가 실행되지 않게 하기 위해서다.
- Codex·agy는 프로세스 그룹이 열어 둔 기록 파일을 `lsof`로 찾는다. 둘 이상이면 미확인이다. Windows에는 `lsof`가 없어 항상 미확인이다.
- `*.scope.json`·`*.verified.json`·`*.released.json`은 프로젝트 밖 기록 폴더(`team.mjs`의 `recordsDir`)에서 읽는다. 이 폴더는 감시하지 않으므로 예약·확정은 최대 30초 뒤에 보인다.
- `tasks/*.body.txt`, `*.scope.json` 내용 중 baseline 등 큰 필드는 출력하지 않는다.

## 2. roles.json (역할 설정, 동적)

```jsonc
{
  "roles": [
    { "key": "pm", "label": "PM · 총괄", "color": "#F59E0B",
      "zone": "pm", "seat": true, "match": { "lead": true } },
    { "key": "dev1", "label": "풀스택 1", "color": "#22C55E",
      "zone": "dev1", "seat": true, "match": { "suffix": "-dev1" } }
  ],
  "fallback": { "key": "guest", "label": "게스트", "agent": "기타", "color": "#94A3B8", "species": "sheep", "zone": "lounge", "seat": false }
}
```

- `match`: `{lead:true}`는 팀 리더(아래 3절), `{suffix}`는 터미널 `name`이 그 문자열로 끝남, `{app}`은 에이전트 `app`과 같음.
  위에서부터 첫 일치. 아무것도 안 맞는 팀원은 `fallback`.
- `seat: true`인 역할은 터미널이 없어도 빈 자리(`OFFLINE`)로 그린다. 역할 개수는 정해져 있지 않다.
- `zone`: `pm` `dev1` `dev2` `qa` `art` `lounge` `server` 중 하나. 화면의 방은 PM 전용 사무실(`pm`)·서버실(`server`)·개발실(나머지 모두) 셋과 사람이 없는 Git 작업실이다. `dev1`·`dev2`·`qa`는 개발실의 자기 열에, 그 밖은 남는 책상에 앉는다. `qa`는 테스트 중 판정에도 쓴다.
- `species`: duck.js의 `crab` `bot` `arch` `penguin` `pi` `sheep` `herald`. 몸 색은 `color`로 칠한다.

## 3. model.js (순수 함수)

```js
export const STATES = ["OFFLINE","ERROR","BLOCKED","ASKING","COMMUNICATING","TESTING","WORKING","WAITING","COMPLETED","IDLE"];
export const UNSUPPORTED = [ /* 아래 4절 표의 미지원 항목 문자열 */ ];
export function buildModel({ terminals, spaces, activeSpace, roles, feed, now, since }) → Model
```

입력:
- `terminals`: herdr `terminals()` 그대로(각 항목 `address`, `name`, `parent`, `state`("live"|"exited"…),
  `exit_code`, `status`("working"|"blocked"|"done"|"idle"|"error"|null), `report`(`{app,msg,state}`|null), `labels`,
  `foreground`(`{name,cwd,argv}`|null), `cwd`, `created_ms`, `status_ms`, `finished_ms`, `program`(`{key,name}`)).
- `spaces`: herdr `spaces()`. `activeSpace`: 보여 줄 space id(없으면 `spaces`의 active).
- `roles`: roles.json 객체. `feed`: 1절 JSON 또는 null(아직 없음·실패). `now`: ms. `since`: 주소→상태가 바뀐 시각 Map(선택, 없으면 `status_ms`).

팀 고르기:
1. 리더 후보 = `labels["herdr.space"] === activeSpace`이고 `status`가 있는(에이전트) live 터미널.
2. 후보 중 live 자식(다른 터미널의 `parent`가 자기 주소)이 가장 많은 것이 리더. 동률이면 `status_ms`가 큰 것. 후보가 없으면 리더 없음.
3. 팀원 = 리더 + `parent === 리더`인 터미널(live 또는 종료 시각이 10분 이내). 종료 시각은 `finished_ms`를 우선하고 없으면 `status_ms`를 쓴다. 리더 없으면 후보 전부를 팀원으로(역할 매칭은 동일).

상태 판정(위에서부터 첫 해당, 팀원 m, m의 "현재 작업" = feed.tasks와 feed.open_tasks에서 target===m.address인 것 중 가장 나중에 맡긴 것(sent_ms)):

| 상태 | 조건 (실제 데이터만) |
|---|---|
| OFFLINE | 터미널 없음(seat 빈 자리) 또는 state가 live가 아님(exit_code 0) |
| ERROR | state가 live가 아니고 exit_code가 0이 아님, status==="error", 또는 닫지 않은 현재 작업 report.status==="failed"이고 그 보고가 10분 이내이고 m이 working이 아님 |
| BLOCKED | status==="blocked"(권한·신뢰 창) |
| ASKING | 닫지 않은 현재 작업 report.status==="blocked"(10분 이내, working 아님). 보고로 답을 기다린다. 알림은 그 작업을 닫을 때까지 남는다 |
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
  "team": <feed.team> | null,
  "suite": <feed.suite> | null,         // 마지막 통합 검사. 지금 화면은 쓰지 않는다. 색은 model.js suiteLight: 통과 초록, 통과 뒤 새 커밋·중단·확인 불가 노랑, 실패·시간 초과 빨강
  "board": { "pending": [], "working": [], "review": [], "closed": [] }, // 작업 네 칸(feed task 항목). 지금 화면은 쓰지 않는다. review는 보고가 왔지만 닫지 않은 것, closed는 24시간 안에 닫은 것
  "members": [{
    "id": "t3g" | "seat:qa",            // 주소, 빈 자리면 "seat:<role.key>"(운영 설정에서 끈 역할의 빈 자리는 넣지 않는다)
    "address": "t3g" | null,
    "role": { /* roles.json 항목 그대로 */ },
    "lead": false,
    "name": "herdr-agent-team-dev1",   // 터미널 name, 없으면 role.agent
    "state": "WORKING",
    "status": "working" | null,         // herdr 원본
    "since_ms": 0 | null,               // since, 없으면 status_ms
    "uptime_ms": 0 | null,              // now - created_ms
    "app": "codex" | null, "ai": "codex" | null,   // 실행 중인 앱 / 설정에서 그 역할이 쓰는 AI
    "program": "Codex" | null,          // program.name
    "model": { "name", "source", "configured", "mismatch" }, // source: session|log|launch(실행 인자)|null. configured는 team.settings.roles[role.key].model.
                                        // mismatch: log가 아니고, 같거나 "<설정>-"로 시작하거나 '-' 조각에 설정값(별칭)이 있지 않을 때
    "activity_ms": 0 | null, "usage": {…} | null, "limits": [],   // feed.agents 그대로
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
                                         // 순서: BLOCKED → ERROR·feed 실패 → working인데 max(since, activity) 이후 10분 이상 무활동(활동 시각을 모르면 판정 안 함)
                                         // → working 30분 이상(무활동과 겹치면 무활동만) → 보고 누락 의심(열린 작업인데 대상이 idle이고 sent 5분 경과)·닫지 않은 불합격·조건부 검토 → 모델 불일치. 모두 안내만 한다
  "unsupported": [ … ]
}
```

## 4. 정보 지원 범위

| 항목 | 출처 | 지원 |
|---|---|---|
| 현재 프로젝트·Workspace | 리더 cwd, `spaces()` | 지원 |
| 담당 업무·진행 상태 | feed.tasks, report.msg | 지원 |
| 실행 시간 | created_ms, status_ms | 지원 |
| 사용 AI 엔진 | app·program.name | 지원 |
| 실제 모델 | feed.agents, 없으면 실행 인자 `--model` | Claude·Codex 지원, agy는 로그 추정, Windows의 Codex·agy는 실행 인자만 |
| 브랜치·Worktree | feed.git | 지원 |
| 에이전트 간 메시지 | feed.events (.hc 작업·보고 파일) | 지원 |
| 테스트 결과 | 보고 상태·요약, verified 메모 | 부분(테스트 로그 파싱 미지원). `check`는 증거·실행 기록 표시 |
| Git 변경 | feed.git | 지원 |
| 오류·승인 요청 | blocked 상태, failed 보고, 종료 코드 | 지원(승인 창 내용은 터미널에서 확인) |
| 토큰 사용량·한도 | feed.agents | 마지막 응답 1회만(Claude·Codex), 계정 한도는 Codex만. 누적·청구액 미지원 |
| THINKING 상태 | — | 미지원 |

## 5. 공유 상태 (mod 복사본끼리)

- `shared("agent-hq.feed")`: 1절 feed JSON + `dir`. main.js의 loader 복사본만 쓴다.
  각 화면 복사본은 render마다 `buildModel`을 직접 불러 Model을 만든다(터미널 상태는 Herdr 실시간 데이터).
- 운영 설정 저장: 사용자가 설정 화면에서 누를 때만 main.js가 설치된 `team.mjs set <항목> <값> --root <프로젝트>`를 실행한다. 이 파일은 `.hc/team.mjs`의 사본이며(테스트가 같은지 확인), 프로젝트 폴더의 스크립트는 실행하지 않는다. 예외는 "적용"뿐이다: apply.mjs가 커밋된 `.hc/*.mjs`를 사용자 설정 폴더(`hc-agents/apply-*`, 끝나면 삭제)에 꺼내 그 사본을 실행하고, 권한 파일은 그 사본이 커밋된 내용과 원래 바이트로 비교한다. 커밋은 필터·hook·서명 프로그램을 거치지 않게 만든다. feed.mjs는 계속 읽기 전용이다.
- `shared("agent-hq.roles")`: roles.json 내용. loader가 시작할 때 한 번 쓴다.
- `shared("agent-hq.selected")`: 선택한 member id 또는 null. 화면들이 쓴다.
- `layoutOptions().animate` (switch, 기본 true): false면 `.loop()`·`.frames()` 같은 움직임을 쓰지 않는다.
- 화면 전환: 레이아웃 stack `center`의 자식 `office` / `dev` / `git`. `run("layout.select", {stack:"center", child})`.
- 선택(`onSelect`, 한 번 클릭): `shared("agent-hq.selected")` 갱신만. 열기(`onOpen`, 더블 클릭 `click_count>=2`·"터미널 열기"): `run("terminal.peek", {terminal})` — 모든 봇 같은 팝업(하단 터미널 블록 없음).
- 모델 입력의 `status_ms`는 원본 그대로(리더 선출용). 화면의 `since_ms`만 main.js가 `agents().since`로 바꾼다.
- Dock 배지(`setBadge`, macOS만): loader가 모든 Workspace의 `blocked` 터미널 수를 표시한다. 다른 mod가 배지를 쓰면 마지막 값이 이긴다.
- feed 실패는 팀원이 있으면 `ok:true` + `alerts`의 error로 바꿔 터미널 상태를 계속 그린다. Core 연결은 `machines()`로 판단한다.

## 6. 화면 함수

```js
// office.js
export function officeView(model, { width, height, selected, animate, theme, onSelect, onOpen }) → Element
// panel.js
export function panelView(model, { width, height, selected, theme, more, onToggleMore, onSelect, onOpen }) → Element
export function settingsView(model, { theme, catalog, limits, edit, onSet, onMenu, onEditModel, onSaveModel, onCancelModel, onRetry, onRefreshLimits, onApply }) → Element
// top.js
export function topView(model, { width, theme, view, onSelectView, onToggleView, onSelect }) → Element
// git-view.js
export function gitView(model, { width, height, theme, selectedCommit, detail, loadingDetail, selectedFile, fileDiff, loadingFile, onSelectCommit, onSelectFile, onRefresh }) → Element
```

- `onSelect(memberId, cx)`, `onOpen(memberId, cx)`, `onSelectView(child, cx)`, `onToggleView(cx)`, `onSelectCommit(hash, cx)`, `onSelectFile(fileInfo, cx)`, `onRefresh(cx)`는 main.js가 넘긴다.
  화면 함수는 `run`·`setShared`·`exec`를 직접 부르지 않는다.
- 모든 화면은 model.ok가 false이거나 members가 비어도 깨지지 않고 안내 문구를 보인다.
- 글자는 한국어로 쓰고 영어는 `i18n.js`에 둔다. 색은 역할 `color`와 `theme()` 이름을 쓴다(다크 테마 기준).
