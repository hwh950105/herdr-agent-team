# Agent HQ — herdr-agent-team 관제실 레이아웃

![사용 중인 Agent HQ 관제실](../docs/images/agent-hq.png)

Herdr Desktop용 커스텀 레이아웃이다. herdr-agent-team의 에이전트(Claude·Codex·Antigravity·QA·art)를
픽셀아트 개발 회사 사무실에 배치하고, Herdr Core의 실제 상태와 `.hc/` 작업·보고 파일로 움직인다.
Pixel HQ(bnhan2710/pixel-hq, MIT)의 그림 코드(`duck.js`, `scene.js`)를 가져와 고쳐 썼다. 자세한 고지: `mods/agent-hq/NOTICE.md`.

## 화면

| 위치 | 내용 |
|---|---|
| 상단 | 팀 상태 칩(상태별 인원), 알림 1개, 사무실·개발 화면·Git 히스토리·운영 관리 전환 버튼, 애니메이션 켬/끔 |
| 좌측 | 프로젝트·Workspace 목록(Herdr 기본 `spaces` mod) |
| 중앙 | 픽셀 사무실(PM실·Git 작업실·서버실·개발실(백엔드·프론트·QA 좌석 6개)·휴게실) ↔ 개발 화면(탭·pane) ↔ Git 히스토리(커밋 목록·상세 diff, 작업 중 변경 파일 클릭 시 인라인 diff) ↔ 운영 관리(AI 사용량·작업 타임라인·장애 관리) |
| 우측 | 선택한 에이전트 상세, 작업 현황, 최근 메시지, Git 변경, 미지원 항목 |

- 캐릭터 한 번 클릭: 선택(오른쪽 상세가 그 에이전트로 바뀜). 더블 클릭 또는 오른쪽 "터미널 열기": 실제 터미널을 팝업(`terminal.peek`)으로 띄운다.
- 명령 팔레트: `Agent HQ: 사무실 ↔ 개발 화면 전환`, `Agent HQ: 작업 현황 새로 읽기`, `Agent HQ 레이아웃으로 전환`.
- 설정 > Look의 레이아웃 옵션: 캐릭터 애니메이션, 우측 작업 현황.

## 상태 표현 (실제 데이터만)

판정 규칙은 `CONTRACT.md` 3절. Herdr가 알려 주는 `working·blocked·done·idle`, 터미널 종료 코드,
`.hc/tasks`·`.hc/reports`·`verified.json`의 시각과 상태로만 정한다. THINKING은 Herdr가 working과
구분해 주지 않아 표시하지 않는다.

## 역할 추가·제거

`mods/agent-hq/roles.json`만 고친다. 예: QA 에이전트를 `<접두사>-qa` 이름의 하위 터미널로 띄우면
`{"suffix":"-qa"}` 역할(보라색)로 QA 공간에 앉는다. `seat:true` 역할은 터미널이 없으면 빈 자리로 보인다.
역할 수에 제한은 없고, 맞는 역할이 없는 팀원은 `fallback`(게스트)으로 휴게실에 앉는다.

방 배치: PM은 늘 PM실. 다른 팀원은 작업·테스트·소통·승인 필요·오류 상태면 개발실의 자기 팀 열 좌석(소통은 점선 연결·말풍선으로 표시)에 남고, 대기·완료(1분 후 휴식)·휴식 상태면 휴게실로 이동한다. Git 작업실은 사람 대신 실제 저장소의 브랜치, 원격과의 차이(↑앞섬 ↓뒤처짐), 변경 파일 수(수정·추가·삭제·미추적·충돌)와 지금 수정 중인 파일 목록(상태·경로)을 칠판에 보여 준다. 서버·인프라실의 "토토"는 그림만 있는 장식 봇으로 실제 상태와 연동되지 않는다.
Git 히스토리 화면은 상단 바의 「Git 히스토리」 버튼으로 열며, 최근 커밋 목록·통계·diff 미리보기와 함께 「작업 중 변경」에서 파일 경로를 클릭하면 바로 아래에 인라인 diff가 펼쳐진다.

## 운영 관리

상단 바의 「운영 관리」 버튼으로 연다. 사무실 그래픽은 그대로이며 탭 3개로 나뉜다. 데이터 형식·판정 규칙은 `CONTRACT.md` 7절.

**AI 사용량.** 각 CLI가 로컬에 남기는 공식 기록만 읽는다(AI 요청·로그인·설정 변경 없음). 없는 값은 꾸미지 않고 「미지원 — 사유」로 보인다.

| 항목 | Claude Code | Codex | Antigravity |
|---|---|---|---|
| 모델 | 세션 기록 `message.model` | `turn_context.model` | CLI 로그의 모델 라벨 |
| 세션 토큰(입력·출력·캐시) | 지원(`message.usage`, 메시지 ID별 한 번) | 지원(`token_count`) | 미지원 |
| 구독 한도·남은 양·초기화 시각 | 미지원(로컬 기록 없음. statusLine 연동은 전역 설정 변경이라 하지 않음) | 지원(5시간·7일 `rate_limits`, 진행 바) | 미지원 |
| 비용 | 세션 기록의 `cost-state.totalCostUSD`가 있을 때만, 어느 세션 값인지 함께 표시 | 미지원(크레딧 잔액·요금제만) | 미지원 |

구독 한도(사용 %), 토큰 수, 비용은 따로 보여 주며 단가로 계산한 추정치는 쓰지 않는다. 읽은 위치는 파일별로 캐시(`%TEMP%/agent-hq/`)해 늘어난 부분만 다시 읽고, 화면이 열려 있으면 60초·아니면 300초마다 갱신한다.

**작업 타임라인.** 가로는 시간, 세로는 에이전트(역할 색)다. 대기(할당→실제 시작)·작업(시작→보고)·검증(보고→verified)·오류(failed·blocked 보고)를 구분하고, 두 작업 이상이 겹친 시간대는 위쪽 띠로 보인다. 막대를 누르면 할당·시작·보고·검증 시각, 소요·대기 시간, 재작업·보고 재요청 횟수가 나온다. 기간(오늘·24시간·7일·전체)과 프로젝트(Workspace별)를 고른다. 실제 시작 시각은 작업 스크립트가 대상의 차례 시작을 확인할 때 `.hc/tasks/<ID>.env`의 `STARTED_MS`로 남기며, 그 전 작업은 「시작 시각 기록 없음」으로 보인다.

**장애 관리.** Herdr 터미널 상태(종료 코드·신호), Core 연결, 작업·보고 파일, 사용량 기록에서 장애를 판정해 「확인된 장애」와 「의심 상태」로 나눈다. 오래 걸리는 작업은 의심으로만 보인다. 항목마다 터미널 열기·상태 다시 확인·보고 재요청·작업 재시도 요청·에이전트 재시작 요청·PM에게 장애 보고 버튼이 있다. 실행은 `mods/agent-hq/ops-control.mjs`가 기존 `.hc/task.*`·`.hc/up.*` 스크립트를 불러서 하므로 보고 재요청 2회·재작업 3회 한도, 창 감지, 권한 파일 검사가 그대로 적용된다. 재시작은 두 번 눌러야 하고 작업 중이거나 보고하지 않은 작업이 있는 터미널은 거부한다. 승인 창은 누르지 않는다. 모든 동작과 장애 열림·해소는 `.hc/ops/history.jsonl`(git 제외)에 덧붙인다.

## 설치

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch
```

- `%USERPROFILE%\.config\herdr-app\layouts\agent-hq.json`과 `mods\agent-hq\`만 복사한다.
  같은 이름이 이미 있으면 `%USERPROFILE%\herdr-app-backups\agent-hq-<시각>\`로 옮긴 뒤 설치한다.
- 이름이 `agent-hq`라 Pixel HQ(`pixel-hq`, `company-*`)나 Herdr 기본 레이아웃 업데이트에 덮어써지지 않는다.
  이 mod에는 자동 업데이트 기능이 없다.
- 필요: Herdr Desktop 0.1.21+, herdr-core 0.1.23+, Node.js(작업·메시지 현황용. 없으면 터미널 상태만 표시).

## 복구

| 상황 | 방법 |
|---|---|
| 원래 레이아웃으로 | `ctrl-shift-l` 또는 `herdr-app do layout.switch --name main` |
| 화면이 깨져 조작 불가 | `ctrl-alt-shift-escape` (Herdr 비상 복구: main 레이아웃으로) |
| 제거 | `install.ps1 -Uninstall` (파일을 백업 폴더로 옮김, 삭제하지 않음) |
| 설치 전 상태 전체 | `%USERPROFILE%\herdr-app-backups\2026-12-11-before-agent-hq\` (설치 전 설정 폴더 사본) |

## 운영(24시간)

- 다시 그리기: 시간 의존 상태(소통 중 20초·연결선 60초)가 있을 때만 5초마다, 그 밖에는 30초마다. 창이 숨겨지면 멈춘다.
- `.hc/` 읽기: 폴더 감시(`watchFolder`) 신호가 올 때와 30초마다 한 번, 동시에 하나만. 내용이 같으면 공유 상태를 바꾸지 않는다.
- 움직임은 Herdr 네이티브 `.loop()`라 스크립트 타이머를 쓰지 않는다. 애니메이션을 끄면 모두 정지 그림.
- Herdr Core 연결이 끊기면 안내 문구를 보이고, 복구되면 자동으로 다시 그린다. 터미널·에이전트 세션은 건드리지 않는다
  (자동으로는 쓰기 명령을 쓰지 않음. 읽기: `terminals()`, `node feed.mjs`, `node usage.mjs`, `git status`. 쓰기는 사용자가 운영 관리에서 누른 복구 동작과 장애 이력 기록뿐이며 `ops-control.mjs` 하나가 맡는다).

## 원본 Pixel HQ

`vendor/pixel-hq/`에 원본을 보관만 한다(Herdr에 설치하지 않음). 원본의 `company-agents` mod는 처음 표시될 때
`~/.claude/settings.json`·`~/.gemini/antigravity-cli/settings.json`의 statusLine 추가, `~/.codex`에 파일 복사,
GitHub 자동 업데이트를 하고, music mod는 외부 텔레메트리를 보낸다. 2026-12-11 사용자 결정으로 설치하지 않았다.

## 파일

`CONTRACT.md`(데이터 계약), `layouts/agent-hq.json`, `mods/agent-hq/`(main·model·feed·office·panel·top·git-view·ops-view·ops-model·usage·ops-control·duck·scene·roles),
`test/`(feed·model·usage·ops-model·ops-control 테스트), `fixtures/model.sample.json`(화면 개발용 예시), `install.ps1`, `vendor/pixel-hq/`.
