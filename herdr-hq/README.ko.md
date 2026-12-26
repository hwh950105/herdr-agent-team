# Agent HQ — herdr-agent-team 관제실 레이아웃

[English](README.md) | **한국어** · [README로](../README.ko.md)

![예시 데이터로 그린 Agent HQ 사무실](../docs/images/agent-hq.png)

Herdr Desktop용 커스텀 레이아웃이다. herdr-agent-team의 팀(PM·풀스택 1·2·QA·아트)을
픽셀아트 개발 회사 사무실에 배치하고, Herdr Core의 실제 상태와 `.hc/` 작업·보고 파일로 움직인다.
Pixel HQ(bnhan2710/pixel-hq, MIT)의 그림 코드(`duck.js`)를 가져와 고쳐 썼다. 자세한 고지: `mods/agent-hq/NOTICE.md`.

## 화면

| 위치 | 내용 |
|---|---|
| 상단 | 팀 상태 칩(상태별 인원), 알림 1개, 사무실·개발 화면·Git 히스토리·설정 전환 버튼 |
| 좌측 | Herdr 기본 레이아웃의 왼쪽 구성 그대로(공간·에이전트 목록, 하단의 컴퓨터 선택·Herdr 설정 버튼, `sheet-side` mod). 그 위에 AI별 사용 한도(쓴 비율, `5h` 5시간·`wk` 주간)를 더했다. 누르면 설정이 열린다 |
| 중앙 | 픽셀 사무실(벽의 작업 현황·검사 배지·Git, PM 스튜디오, 아트 아틀리에, 개발 · QA 아일랜드, 서버·인프라실, 카페 라운지) ↔ 개발 화면(탭·pane) ↔ Git 히스토리(커밋 목록·상세 diff, 작업 중 변경 파일 클릭 시 인라인 diff) ↔ 설정 |
| 우측 | 확인 필요 알림(승인 → 오류 → 10분 무활동 → 30분 이상 실행 → 보고 누락·불합격 검토), 선택한 팀원(모델·상태 유지 시간·현재 작업·터미널 열기), 최근 작업 5개, 최근 메시지 5개. "자세히 보기"를 누르면 설정 모델·실행 시간·프롬프트 파일·마지막 보고·최근 사용량이 더 나온다 |

- 캐릭터 한 번 클릭: 선택(오른쪽 상세가 그 에이전트로 바뀜). 더블 클릭 또는 오른쪽 "터미널 열기": 실제 터미널을 팝업(`terminal.peek`)으로 띄운다.
- 명령 팔레트: `Agent HQ: 사무실 ↔ 개발 화면 전환`, `Agent HQ: 작업 현황 새로 읽기`, `Agent HQ: AI별 남은 한도 새로 읽기`, `Agent HQ 레이아웃으로 전환`.
- 설정 > Look의 레이아웃 옵션: 캐릭터 애니메이션, 우측 작업 현황.

## 설정

맨 위에서 언어를 고른다. **화면** 언어(한국어·English)는 이 컴퓨터에만 저장하고, **에이전트 답변** 언어는 프로젝트의 `.hc/team.json`(`lang`)에 저장하고, 적용 결과 같은 스크립트 글도 이 언어를 따른다. 옛 템플릿을 쓰는 프로젝트에서는 답변 언어를 바꿀 수 없다. 프로젝트 자료를 읽다가 난 오류 몇 가지는 영어 화면에서도 한국어로 나온다.

그 아래에 AI별 남은 한도와 초기화 시각이 나온다. 표에서는 역할마다 AI·모델·생각 깊이를 선택 상자로 고르고 사용 여부를 켜고 끈다. 아래쪽 "운영 방식"에서 작업 방식·동시 위임·검증 수준·독립 검토를 고른다. 누르면 바로 `.hc/team.json`에 저장된다.

- 모델은 `agy models`와 Codex CLI가 저장한 목록(`~/.codex/models_cache.json`)에서 고르거나 직접 입력한다. Claude Code는 목록 명령이 없어 별칭(`opus`·`sonnet` 등)만 보여 준다. AI를 바꾸면 모델과 생각 깊이는 기본값으로 돌아간다.
- 한도는 각 CLI의 조회 명령(`claude -p "/usage"`, `codex app-server`의 `account/rateLimits/read`, `agy usage --json`)으로 5분마다 읽는다. 모델을 부르지 않아 토큰을 쓰지 않는다. CLI가 없거나 로그인하지 않았으면 그 AI에만 이유를 표시한다. Claude 출력은 사람이 읽는 글이라 CLI가 바뀌면 읽지 못할 수 있다.
- 바꾼 값은 **"적용"을 눌러야** 봇에 반영된다. `.hc/team.json`만 지금 브랜치에 커밋하고(git hook은 실행하지 않음), PM 아래에서 프로젝트의 `up --apply`를 실행해 설정이 바뀐 봇만 닫고 새로 띄운다. 닫은 봇의 대화는 사라진다.
- 작업 중이거나 아직 보고하지 않은 봇은 그대로 두고 알려 준다. 끝난 뒤 다시 누른다. 안 떠 있던 봇은 띄우지 않는다. 권한 파일이 커밋된 내용과 다르면 봇을 건드리지 않는다.
- PM은 사용자가 여는 터미널이라 적용 버튼이 건드리지 않고, `node .hc/up.mjs pm`으로 시작할 때 적용된다.

## 상태 표현 (실제 데이터만)

판정 규칙은 `CONTRACT.md` 3절. Herdr가 알려 주는 `working·blocked·done·idle`, 터미널 종료 코드,
`.hc/tasks`·`.hc/reports`·`verified.json`의 시각과 상태로만 정한다. THINKING은 Herdr가 working과
구분해 주지 않아 표시하지 않는다.

검증 배지는 `검증 PASS`처럼 확정된 증거와 `검사 통과 기록`처럼 실행 기록만 있는 상태를 구분한다. 지금 소스에도 유효한지는 `.hc/task.sh status`로 확인한다.
모델과 사용량은 Claude·Codex가 쓰는 세션 기록에서 읽는다. 공개 형식이 아니므로 CLI가 바뀌면 "미확인"으로 표시될 수 있다. 사용량은 마지막 응답 1회 값이며 누적·청구액이 아니다.
macOS에서는 승인 대기 터미널 수(모든 Workspace)를 Dock 배지로 보여 준다.

## 역할 추가·제거

"설정"의 팀 구성에서 `+ 개발자`·`+ QA`로 추가하고 ✎로 이름을 바꾸고 ✕로 뺀다(`.hc/team.json`). 추가한 역할은 개발 · QA 아일랜드에 책상을 얻는다. 새 봇은 PM이 `.hc/up.sh`를 실행할 때 뜨고, 뺀 역할의 봇은 "적용"을 누르면 쉬고 있을 때 닫힌다.

모든 프로젝트에 쓰는 색·자리·기본 이름은 `mods/agent-hq/roles.json`에서 고친다. 예: QA 에이전트를 `<접두사>-qa` 이름의 하위 터미널로 띄우면
`{"suffix":"-qa"}` 역할(보라색)로 QA 공간에 앉는다. `seat:true` 역할은 터미널이 없으면 빈 자리로 보인다.
역할 수에 제한은 없고, 맞는 역할이 없는 팀원은 `fallback`(게스트)으로 라운지에 앉는다.

자리: PM은 늘 PM 스튜디오의 책상에 있다. 다른 팀원은 작업·테스트·소통·승인 필요·오류 상태면 자기 책상(개발 · QA 아일랜드, 아트 아틀리에)에 앉고, 대기·완료(1분 후 휴식)·휴식 상태면 카페 라운지 소파로 간다. 승인이 필요한 자리는 빨간 테두리로 감싼다. 소통은 날아가는 서류와 말풍선으로 보인다(지시 파랑·재지시 주황·검증 보라·보고 초록·실패 빨강). 아트를 쓰지 않으면 아틀리에는 서재가 된다.

위쪽 벽이 실제 상태를 보여 준다.

- 작업 현황: 대기·진행·검토(보고가 왔지만 닫지 않음)·완료(24시간 안에 닫음). 칸마다 최신 2개를 보이고, 승인 대기·불합격·실패·막힘은 빨간 카드다.
- 통합 검사 배지: 마지막 통합 검사가 통과면 초록, 실패·시간 초과면 빨강, 통과 뒤에 새 커밋이 있거나 중단됐으면 노랑, 기록이 없으면 회색. 커밋하지 않은 수정은 알아채지 못한다.
- Git: 브랜치, 원격과의 차이(↑앞섬 ↓뒤처짐), 변경 파일 수와 목록.

서버실의 "토토"는 장식 봇으로 실제 상태와 연동되지 않는다(눌러서 이름을 바꿀 수 있다).
Git 히스토리 화면은 상단 바의 「Git 히스토리」 버튼으로 열며, 최근 커밋 목록·통계·diff 미리보기와 함께 「작업 중 변경」에서 파일 경로를 클릭하면 바로 아래에 인라인 diff가 펼쳐진다.

## 설치

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch
```

macOS·Linux는 `herdr-hq/install.sh --switch`(제거 `--uninstall`). 경로는 `~/.config/herdr-app`, 백업은 `~/herdr-app-backups/`이고 동작은 아래와 같다.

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

- 다시 그리기: 시간 의존 상태(소통 중 20초·서류 60초)가 있을 때만 5초마다, 그 밖에는 30초마다. 창이 숨겨지면 멈춘다.
- `.hc/` 읽기: 폴더 감시(`watchFolder`) 신호가 올 때와 30초마다 한 번, 동시에 하나만. 내용이 같으면 공유 상태를 바꾸지 않는다.
- 움직임은 Herdr 네이티브 `.loop()`·`.transition()`이라 스크립트 타이머를 쓰지 않는다. 애니메이션을 끄면 모두 정지 그림.
- Herdr Core 연결이 끊기면 안내 문구를 보이고, 복구되면 자동으로 다시 그린다. 터미널·에이전트 세션은 건드리지 않는다
  ("적용"을 누를 때만 예외. 그 밖에는 `hc send`·`kill` 등 쓰기 명령을 쓰지 않음. 읽기: `terminals()`, `hc get`, `node feed.mjs`, `git status`, 5분마다 한도 조회).
- 프로젝트에 쓰는 것은 사용자가 "설정"에서 값을 바꿀 때의 `.hc/team.json` 하나뿐이고, "적용"을 누르면 그 파일만 커밋한다. 커밋해야 기동 스크립트가 터미널을 띄운다.

## 원본 Pixel HQ

`vendor/pixel-hq/`에 원본을 보관만 한다(Herdr에 설치하지 않음). 원본의 `company-agents` mod는 처음 표시될 때
`~/.claude/settings.json`·`~/.gemini/antigravity-cli/settings.json`의 statusLine 추가, `~/.codex`에 파일 복사,
GitHub 자동 업데이트를 하고, music mod는 외부 텔레메트리를 보낸다. 2026-12-11 사용자 결정으로 설치하지 않았다.

## 파일

`CONTRACT.md`(데이터 계약), `layouts/agent-hq.json`, `mods/agent-hq/`(main·model·feed·session·team·messages·catalog·limits·limits-view·office·office-art·panel·top·git-view·settings·duck·scene·roles),
`test/`(feed·model 테스트), `fixtures/model.sample.json`(화면 개발용 예시), `install.ps1`, `vendor/pixel-hq/`.
