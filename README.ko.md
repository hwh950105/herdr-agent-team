# Herdr Agent Team: Claude · Codex · Antigravity 멀티 에이전트 셋팅

[English](README.md) | **한국어**

![사용 중인 Agent HQ 관제실: PM 사무실, Git 작업실, 서버·인프라실, 작업 중인 Codex가 앉은 개발실, 휴게 공간, 팀원·작업 현황 패널](docs/images/agent-hq.png)

*Herdr 앱용 선택 레이아웃 Agent HQ([herdr-hq/](herdr-hq/README.md)). 봇은 실제 에이전트 상태에 따라 방을 옮겨 다닙니다.*

> **Work in Progress · 개발 진행 중**
>
> 현재 활발하게 개발·개선 중인 공개 프로젝트이며 안정화 릴리스가 아닙니다. 일부 흐름은 실제 Windows·macOS에서 검증했지만, 일부 자동화는 구현 또는 검증을 진행 중입니다. 환경과 도구 버전에 따라 문제가 발생할 수 있습니다. 실사용 전에 권한 설정과 기동·작업 스크립트를 확인하세요. 검증·미검증 항목은 아래 [검증 범위](#검증-범위)에서 구분합니다.

[Herdr](https://herdr.dev) 안에서 **Claude Code가 지휘관 겸 핵심 코드 담당**이 되어 **Codex**(백엔드 구현)와 **Antigravity**(`agy`, UI 구현·브라우저 검증)를 옆 터미널로 띄우고, 정해진 형식의 메시지로 작업을 주고받는 공동 작업 폴더 템플릿입니다. 프로젝트 이름에 의존하지 않으므로 새 프로젝트에 파일을 그대로 복사해 씁니다. **macOS와 Windows**를 모두 지원합니다.

```
사용자 ──▶ Claude (지휘 + 스키마·인증·공통 타입·통합)
             ├─ [hc-task] ─▶ Codex       (<접두사>-codex)  백엔드 API·로직·연동·테스트
             └─ [hc-task] ─▶ Antigravity (<접두사>-agy)    화면·폼·API 연결 + 브라우저 E2E
                 ◀─ [hc-report] ─┘
pi: 사용자 개인용 (개발 분담 제외)
```

## 역할

| 담당 | 직접 작성 | 책임 |
|---|---|---|
| **Claude** | DB 스키마·마이그레이션, 인증·보안, 공통 타입·API 계약·오류 형식, 통합 코드 | 설계, 작업 분배, 통합 리뷰 |
| **Codex** | 명세가 정해진 기능 API·서비스 로직, 외부 연동, 백엔드 테스트, 대규모 리팩터링 | API 동작·데이터 정합성 검증 |
| **Antigravity** | 화면·컴포넌트·폼, 상태 바인딩, API 연결, 로딩·오류 처리, 환경 설정·빌드 스크립트 | 브라우저에서 사용자 흐름 검증 |
| **art** | 이미지 생성. 필요할 때만 `<접두사>-art-codex`·`<접두사>-art-agy` 터미널을 띄우고(둘 동시 가능), 이미지마다 Codex·Antigravity 중 무엇으로 만들지 사용자에게 묻는다 | 지정한 경로에 이미지 파일만 만든다 |
| **pi** | 개인 작업 | 개발 분담에서 제외 |

공통 규칙(역할·소유 경계, 보고, 안전)은 [`.hc/AGENTS.md`](.hc/AGENTS.md), Claude의 지휘 절차는 [`.hc/docs/lead.md`](.hc/docs/lead.md), 브라우저 검증 규칙은 [`.hc/docs/browser-qa.md`](.hc/docs/browser-qa.md)에 있습니다.

## macOS와 Windows의 차이

| | macOS | Windows |
|---|---|---|
| Herdr | **Herdr 앱** + herdr-core(`hc`) | **Herdr 앱** + herdr-core(`hc`) |
| 에이전트 통신 명령 | `hc send` / `hc wait` / `hc read` | 같음 |
| 자기 주소 | `$HC_TERMINAL_ID` (예: `t2c`) | `$env:HC_TERMINAL_ID` |
| 스크립트 | `.hc/up.sh`, `.hc/task.sh` (bash, `jq` 필요) | `.hc\up.ps1`, `.hc\task.ps1`, `.hc\hc.ps1` (PowerShell) |
| 레이아웃 | bercail (선택) | 기본 레이아웃 |
| 브라우저 검증 | ego lite (`ego-browser`) | Playwright |

두 OS 모두 같은 Herdr 앱과 `hc` 명령을 씁니다. 메시지 형식(`[hc-task]`/`[hc-report]`)과 역할·규칙도 같고, 다른 것은 스크립트 언어·레이아웃·브라우저 도구뿐입니다.

## 파일 구성

| 파일 | 내용 |
|---|---|
| `init.mjs` | 퀵 셋팅 설치 명령. 프로젝트 폴더에 아래 협업 파일을 배치하고(덮어쓰지 않음), `--update`로 갱신한다. 시험은 `init.test.mjs` |
| `AGENTS.md` | 프로젝트 지침. 팀 규칙을 읽게 하는 관리 블록과 프로젝트별 설정 칸(5절) |
| `.hc/AGENTS.md` | 모든 에이전트의 팀 규칙. 역할·소유 경계, 보고 원칙, 안전 규칙. 템플릿이 관리한다 |
| `CLAUDE.md` | Claude Code 전용 메모. 관리 블록이 `@AGENTS.md`, `@.hc/AGENTS.md`, `@.hc/prompts/pm.md`를 불러온다 |
| `.hc/docs/lead.md` | Claude 전용 지휘 절차: 기동, 지시·대기·종료 코드, `hc` 명령, OS별 명령, Codex·agy 권한 설정 |
| `.hc/docs/scope.md` | 범위 예약·검사·`verify`·수정 재지시 세부 규칙(Claude가 해당 명령을 쓸 때만 읽음) |
| `.hc/docs/maintenance.md` | 기존 코드의 기능 수정·추가 절차: 브랜치, 현황 파악, 기준선, 회귀 확인(Claude가 읽음) |
| `~/.config/hc-agents/agy-settings.mac.json`, `%APPDATA%\hc-agents\agy-settings.win.json` | (선택, 프로젝트 밖) 본인 환경에서만 넓힌 agy 허용 목록. 있으면 기동 스크립트가 알리고 기본값 대신 쓴다. 에이전트가 고칠 수 없도록 프로젝트 밖에 둔다 |
| `.hc/docs/browser-qa.md` | 브라우저 검증 규칙. `브라우저: 필요` 지시에는 작업 스크립트가 필독 문구를 자동으로 붙인다 |
| `.hc/up.sh` | macOS: Codex·Antigravity 하위 터미널을 띄우거나 검사 |
| `.hc/up.ps1` | Windows: `up.sh`와 같은 일을 PowerShell로 한다 |
| `.hc/hc.ps1` | Windows: `up.ps1`·`task.ps1`이 함께 쓰는 공용 함수(직접 실행하지 않음) |
| `.hc/agy-settings.mac.json`, `.hc/agy-settings.win.json` | Antigravity 세션 전용 허용 목록. 기본은 보고용 통신만 허용하며 브라우저·Node 실행은 승인이 필요할 수 있다 |
| `.hc/task.sh`, `.hc/task.ps1` | 작업 지시 보내기·기다리기·보고 확인. 보고 메시지가 빠져도 보고 파일로 완료를 판단하고, 누락이면 이어서 하라고 다시 보낸다 |
| `.hc/prompts/` | 에이전트별 프롬프트(`pm`·`codex`·`agy`·`qa`·`investigator`·`art-*`)와 프로젝트 공통 맥락 `project.md`. 작업 스크립트가 지시 맨 앞에 자기 파일을 먼저 읽으라는 줄을 붙인다. 공동 규칙은 `.hc/AGENTS.md` |
| `.hc/tasks/` | 보낸 지시 원문과 대기 기록(git 제외) |
| `.hc/scope.mjs`, `.hc/scope.test.mjs` | Node 18+ 공통 소유 범위 예약·변경 검사·수정 지시 한도·verified 기록과 모의 테스트(외부 패키지 없음) |
| `.hc/harness.mjs`, `.hc/harness.example.json` | 프로젝트 검사 명령 실행과 증거 판정. 예시를 `.hc/harness.json`으로 복사해 명령을 적으면 `verify`가 검사 증거를 요구한다 |
| `.hc/team.json`, `.hc/team.mjs` | 팀 운영 설정: 작업 방식(단독·자동·병렬), 동시 위임 수, 검증 수준, 독립 검토, 에이전트 켜고 끄기(끄면 대신 맡을 담당 지정), 역할별 모델. `task.sh team`으로 확인, Agent HQ 화면이나 `task.sh team set`으로 변경 |
| `.hc/task.test.mjs` | macOS `task.sh`의 전송·대기·보고 검사·agy 로그 요약 회귀 테스트(모의 `hc`) |
| `.hc/local.env` | 이 작업 환경 전용 설정(git 제외). `CODEX_MODE=bypass`가 있으면 Codex를 권한 우회 모드로 띄운다 |
| `.hc/reports/` | 에이전트 보고서(git 제외) |
| `.hc/art/` | art가 만든 이미지의 기본 저장 위치(git 제외) |
| `.hc/qa/` | 브라우저 검증 스크린샷·증거(git 제외) |
| `docs/windows-setup-issues.md` | Windows 실환경 셋팅 기록과 문제점·해결 |
| `docs/automation-validation.md` | 자동화의 실제·모의·미실행 검증 기록 |
| `docs/public-readiness.md` | 공개 파일·이력 점검, 권한 기본값 변경, 남은 한계 |
| `LICENSE` | 이 저장소 코드·문서에 적용되는 MIT 라이선스 |

## 퀵 셋팅: 새 프로젝트에 가져오기

이 저장소는 **프로젝트를 시작할 때 가져다 쓰는 템플릿**입니다. 템플릿은 한 번만 받아 두고, 프로젝트마다 설치 명령 하나로 협업 파일을 배치합니다. Node 18+와 Git이 필요합니다.

```bash
# 1) 템플릿 받기 (PC마다 한 번. 이후 갱신은 git pull)
git clone https://github.com/hwh950105/herdr-agent-team.git ~/herdr-agent-team

# 2) 프로젝트에 배치 (새 폴더든 기존 프로젝트든). 먼저 --dry-run 으로 무엇이 바뀌는지 볼 수 있다
node ~/herdr-agent-team/init.mjs ~/work/my-app --dry-run
node ~/herdr-agent-team/init.mjs ~/work/my-app
```

Windows PowerShell에서는 `~` 대신 `$HOME`을 씁니다: `node $HOME\herdr-agent-team\init.mjs C:\work\my-app`

| 무엇이 배치되나 | 내용 |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | 팀 규칙을 불러오는 관리 블록. 이미 있는 파일이면 끝에 블록만 덧붙이고 원래 내용은 그대로 둠 |
| `.hc/harness.json` | `package.json`·`go.mod`·`Cargo.toml`·pytest 설정에서 찾은 검사 명령(없을 때만 만듦. 못 찾으면 알림) |
| `.hc/` | 팀 규칙(`.hc/AGENTS.md`), 기동·지시 스크립트(macOS·Windows), 범위 검사, 권한 기본값, 절차 문서 |
| `.claude/agents/hc-qa.md`, `.claude/skills/hc-qa-review/` | QA 에이전트(기본으로 함께 뜸. 빼려면 `--no-qa`) |
| `.gitignore` | 없으면 템플릿 전체, 있으면 실행 기록·로컬 설정 제외 줄만 덧붙임 |

- 터미널에서 실행하면 바뀔 내용을 먼저 보여 주고 묻습니다(`--yes`면 묻지 않음). 끝나면 준비 상태를 검사해 알려 줍니다.
- **이미 있는 파일은 덮어쓰지 않습니다.** 내용이 다르면 "건너뜀"으로 알려 줍니다. 다시 실행해도 안전합니다.
- 실행 기록(`.hc/tasks`·`reports`·`qa`), 로컬 승인(`.hc/local.env`), Agent HQ(`herdr-hq/`), 이 README는 배치하지 않습니다.

배치한 뒤:

1. `.hc/prompts/project.md`에 기술 스택, 계약 파일, 개발 서버 같은 프로젝트 설명을 채우고(`AGENTS.md`를 새로 만들었으면 그 5절에 적어도 됩니다), `.hc/harness.json`의 검사 명령이 맞는지 확인한 뒤 **커밋합니다**. 커밋 전에는 기동 스크립트가 터미널을 띄우지 않습니다.
2. Herdr 앱에서 프로젝트 폴더를 열고, **앱 안 터미널**에서 `claude`를 실행합니다.
3. Claude에게 "에이전트 팀 띄워 줘"라고 합니다. Claude가 `.hc\up.ps1`(macOS `.hc/up.sh`)로 Codex·Antigravity·QA를 띄웁니다(QA를 빼려면 `--no-qa`). 첫 실행의 폴더 신뢰·권한 창은 사람이 직접 고릅니다.
4. (선택, Windows) 관제실 화면 Agent HQ: 템플릿 폴더에서 `powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch` 한 번. 모든 Workspace에 공통으로 적용되며 프로젝트마다 할 필요가 없습니다([herdr-hq/README.md](herdr-hq/README.md)).

### 업데이트

```bash
git -C ~/herdr-agent-team pull
node ~/herdr-agent-team/init.mjs ~/work/my-app --update --dry-run   # 미리보기
node ~/herdr-agent-team/init.mjs ~/work/my-app --update
```

- **고치지 않은 템플릿 파일만 바꿉니다.** 내용이 템플릿 Git 기록의 어느 버전과 같으면 고치지 않은 것으로 봅니다. 그래서 이 기능이 생기기 전에 설치한 프로젝트도 업데이트할 수 있고, 템플릿은 zip이 아니라 `git clone`으로 받아야 합니다.
- **핵심 스크립트(`.hc/`의 `.mjs`·`.sh`·`.ps1`)를 직접 고친 프로젝트는 업데이트하지 않습니다.** 일부만 새 버전이 되면 동작하지 않기 때문입니다. 고친 부분을 보여 주므로, 필요 없으면 커밋해 둔 뒤 그 파일을 지우고 다시 실행합니다.
- 그 밖에 직접 고친 파일은 그대로 두고 "건너뜀"으로 알립니다. 템플릿에서 없어진 파일은 고치지 않은 것만 지웁니다.
- `project.md`·`team.json`·`harness.json`과 `AGENTS.md`·`CLAUDE.md`의 관리 블록 밖 내용은 바꾸지 않습니다. 단, 팀 규칙이 본문에 있던 옛 `AGENTS.md`는 1~4절을 고치지 않았을 때 5절만 남기고 새 형식으로 바꿉니다.
- 끝나지 않은 작업이 있으면 업데이트하지 않습니다(보고까지 끝난 읽기 전용 작업은 제외). 업데이트한 뒤에는 `git diff`를 보고 커밋합니다.

### 일부 에이전트 없이 쓰기

설치하지 않았거나 지금 쓸 수 없는 에이전트는 대신 맡을 담당을 정해 끕니다. Agent HQ의 "운영 설정"에서도 바꿀 수 있습니다. 바꾼 뒤에는 커밋합니다.

```bash
.hc/task.sh team set agents.agy claude   # Antigravity를 끄고 Claude가 대신 (codex도 가능)
.hc/task.sh team set agents.agy on       # 다시 켜기
```

처음 쓰는 PC라 Herdr·각 CLI 설치부터 필요하면 아래 "빠른 시작"의 문장을 Claude에게 붙여 넣어 셋팅을 맡깁니다.

## 빠른 시작: 에이전트에게 셋팅 맡기기

Herdr 앱을 설치하고, 이 폴더에서 **Herdr 앱 안의 터미널**로 Claude Code(`claude`)를 켠 뒤 아래 문장을 붙여 넣습니다. Herdr와 Claude Code 설치·로그인은 사람이 직접 합니다.

```text
README.ko.md의 "에이전트용 셋팅 절차"에서 지금 OS에 맞는 표를 위에서부터 차례대로 실행해서 이 폴더의 멀티 에이전트 환경을 셋팅해 줘.
각 단계는 확인 명령부터 돌리고, 이미 되어 있으면 건너뛰어. "사용자 확인" 표시가 있는 단계는 실행 전에 나에게 물어봐.
끝나면 단계별 결과(완료/건너뜀/사용자 조치 필요)를 표로 정리해 줘.
```

### 처음 사용하는 개발자의 순서

| 단계 | 할 일 |
|---|---|
| 1. 프로그램 확인 | Git, Node(`node --version`), 셸과 각 CLI 버전을 확인한다. 범위 검사는 Node 18+가 필요하며 지원 중인 LTS와 각 도구의 요구사항을 확인한다. macOS는 Bash·jq, Windows 스크립트는 PowerShell을 사용한다 |
| 2. Herdr 설치 | [Herdr 공식 안내](https://herdr.dev/)로 앱을 설치하고 앱 안 터미널에서 `hc --version`을 확인한다 |
| 3. 에이전트 설치·로그인 | [Claude Code](https://code.claude.com/docs/en/setup), [Codex CLI](https://developers.openai.com/codex/cli/), [Antigravity](https://antigravity.google/download) 공식 안내를 따른다. `claude --version`, `codex --version`, `agy --version`을 확인하고 로그인은 직접 한다. PowerShell이 npm/Codex 스크립트를 막으면 `npm.cmd`/`codex.cmd`를 쓴다 |
| 4. 프로젝트 설정 | [퀵 셋팅](#퀵-셋팅-새-프로젝트에-가져오기)의 `node <템플릿>/init.mjs <프로젝트>`로 배치한다(손으로 복사할 때는 깨끗한 checkout의 추적 파일과 추적된 `.hc/` 파일만 복사한다). 기존 작업 폴더의 `.git`, 로컬 설정, 에이전트 인증정보·보고·브라우저 세션은 복사하지 않는다. 프로젝트의 기존 manifest는 유지하고 `AGENTS.md` 5절에 스택·담당 범위·계약·테스트 명령을 채운다 |
| 5. 에이전트 실행 | 프로젝트 폴더의 Herdr 터미널에서 Claude를 실행한다. 위임이 필요할 때 Claude가 OS에 맞는 기동 스크립트를 실행하며, 작은 작업은 단독 처리할 수 있다 |
| 6. 통신·권한 확인 | [지휘 절차](.hc/docs/lead.md)에 따라 `담당 파일: 없음`인 읽기 전용 작업부터 보내고 보고·터미널 상태를 확인한다. 신뢰·로그인·권한 창은 사용자가 직접 처리하고 기본 샌드박스를 유지한다 |
| 7. 작은 테스트 | `node --test .hc/scope.test.mjs .hc/task.test.mjs`(두 번째는 `hc`를 흉내 낸 macOS 작업 스크립트 테스트)로 통과·실패·건너뜀을 기록한다. 이어서 담당 경로와 검사 명령이 명확한 작은 작업을 시도한다. 브라우저 검증은 OS별 도구와 실행 승인이 필요할 수 있다 |
| 8. 실제 개발 | 공유 계약을 먼저 정하고 독립 범위를 위임한다. 실제 변경과 테스트 결과를 확인한 뒤 검증을 기록한다. `wait` 성공만으로 기능 완료를 판단하지 않는다 |

OS별 확인·조치는 아래 기존 표를 사용합니다. 설치 명령은 예시이므로 내려받을 스크립트를 확인하고 최신 공식 안내를 따르세요. 한 PC의 성공을 모든 환경·버전의 호환성으로 보장하지 않습니다.

### 에이전트용 셋팅 절차

> 이 절은 셋팅을 맡은 에이전트(Claude Code)가 읽고 실행하는 절차다. 각 단계는 **확인 → (없으면) 조치 → 재확인** 순서로 진행한다. 한 단계가 실패하면 다음으로 넘어가지 말고 원인과 출력을 사용자에게 보고한다.
>
> 에이전트가 대신 하면 안 되는 것: 대화형 로그인(`claude`/`codex`/`agy` 첫 로그인), 신뢰·권한 대화창의 키 입력, `sudo`·관리자 권한 명령, 권한 우회 모드 승인. 이런 단계에서는 멈추고 필요한 조치를 정확한 명령과 함께 알려 준다. 사용자가 직접 실행할 명령은 프롬프트에 `! <명령>`으로 입력하라고 안내한다.

#### macOS

| # | 단계 | 확인 명령 (통과 조건) | 조치 (확인 실패 시) |
|---|---|---|---|
| 1 | Herdr.app 안인지 | `echo "$HC_TERMINAL_ID"` (비어 있지 않음) | **중단.** Herdr.app 안의 터미널에서 `claude`를 다시 켜 달라고 한다 |
| 2 | herdr-core(`hc`) | `hc --version` | **사용자 확인** 후 `curl -fsSL https://releases.herdr.dev/core/install.sh \| sh`. 맨 `hc`는 실행하지 않는다 |
| 3 | 옛 `herdr` CLI가 없는지 | `command -v herdr` (출력 없음이 정상) | **사용자 확인.** 옛 CLI는 앱과 다른 서버를 쓰므로 macOS에서는 지우는 것을 권한다 |
| 4 | jq | `command -v jq` | `brew install jq` |
| 4a | Node.js·Claude Code | `node --version`, `claude --version` | 위 공식 설치 안내를 따른다. Node 지원 중인 LTS를 권장하며 로그인은 사용자 조치 |
| 5 | Codex CLI | `command -v codex` | `npm i -g @openai/codex@latest` (`EACCES`면 사용자가 `sudo chown -R "$(id -u):$(id -g)" ~/.npm` 실행 후 재시도) |
| 6 | Antigravity CLI | `agy --version` | **사용자 조치.** Antigravity 앱을 설치하고 앱 안내에 따라 `agy`를 PATH에 등록. 없으면 `export PATH="$HOME/.local/bin:$PATH"` 후 재확인 |
| 7 | ego lite | `ego-browser --version` | **사용자 조치.** ego lite 앱을 설치하고 첫 실행 안내를 마친다 |
| 8 | 로그인 | `agy models` (모델 목록). Codex는 사용자에게 묻는다 | **사용자 조치.** 별도 터미널에서 `codex`, `agy`를 한 번씩 실행해 로그인 |
| 9 | Codex 권한 모드 | `cat .hc/local.env 2>/dev/null` | 기본은 샌드박스라 조치 없음. **사용자가 원할 때만** 승인 후 `CODEX_MODE=bypass`를 적고 `AGENTS.md` 5절에 승인 기록을 남긴다 |
| 10 | 하위 터미널 기동 | `.hc/up.sh; echo "exit=$?"` (`exit=0`, 둘 다 `idle`) | 아래 "문제 해결". **첫 실행은** Codex·agy가 폴더 신뢰 창을 띄워 `exit=1`로 끝나는 것이 정상이다. 사용자가 두 터미널에서 직접 고른 뒤 다시 실행한다 |
| 11 | 통신 확인 | Antigravity에게 `담당 파일: 없음`인 짧은 읽기 작업을 보내고 보고 파일·상태를 `wait`로 확인한다 | 기본 허용 목록은 `hc send`뿐이다. 승인 창이 뜨면 사용자에게 알리고 직접 선택하게 한다 |
| 12 | 브라우저 확인 | Antigravity에게 `브라우저: 필요`, `대상 URL: https://example.com`(읽기 전용)으로 페이지 제목(`page.title()`이 `Example Domain`)을 확인하고 스크린샷을 `.hc/qa/<작업ID>/`에 저장하게 한다 | 실패하면 화면을 사용자에게 보고 |
| 13 | (선택) bercail 테마 | `test -f ~/.config/herdr-app/layouts/bercail.json` | **사용자 확인.** 원하면 [레이아웃 절](#레이아웃-macos-bercail-windows-기본) 안내 |

#### Windows

PowerShell 기준입니다. Claude Code는 **Herdr 앱 안의 터미널**에서 실행해야 합니다. 레이아웃은 기본 레이아웃을 씁니다.

| # | 단계 | 확인 명령 (통과 조건) | 조치 (확인 실패 시) |
|---|---|---|---|
| 1 | Herdr 앱 안인지 | `$env:HC_TERMINAL_ID` (비어 있지 않음) | **중단.** Herdr 앱 안의 터미널에서 `claude`를 다시 켜 달라고 한다 |
| 2 | herdr-core(`hc`) | `hc --version` | **사용자 확인** 후 Herdr 앱 설치(`powershell -c "irm https://releases.herdr.dev/app/install.ps1 \| iex"`, herdr-core 포함). `hc`만 없으면 `powershell -c "irm https://releases.herdr.dev/core/install.ps1 \| iex"`. 맨 `hc`는 실행하지 않는다 |
| 3 | 옛 `herdr` TUI가 없는지 | `Get-Command herdr -ErrorAction SilentlyContinue` (출력 없음이 정상) | **사용자 확인.** 앱과 다른 서버를 쓰므로 쓰지 않는다. 지울지는 사용자가 정한다 |
| 4 | Node.js | `node --version` | **사용자 조치.** `winget install OpenJS.NodeJS.LTS` |
| 4a | Claude Code | `claude --version` | 위 공식 설치 안내를 따른다. 로그인은 사용자 조치 |
| 5 | Codex CLI | `Get-Command codex` | `npm.cmd i -g @openai/codex@latest` |
| 6 | Antigravity CLI | `agy --version` | **사용자 조치.** Antigravity 앱을 설치하고 앱 안내에 따라 `agy`를 PATH에 등록 |
| 7 | Playwright | `npx.cmd --no-install playwright --version` (없으면 설치를 묻지 않고 실패한다) | 브라우저 검증이 필요할 때 프로젝트 폴더에서 `npm.cmd i -D playwright` 후 `npx.cmd playwright install chromium` |
| 8 | 로그인 | `agy models` (모델 목록). Codex는 사용자에게 묻는다 | **사용자 조치.** 별도 터미널에서 `codex`, `agy`를 한 번씩 실행해 로그인 |
| 9 | Codex 권한 모드 | `Get-Content .hc\local.env -ErrorAction SilentlyContinue` | macOS 9단계와 같다. 사용자가 승인했으면 `Set-Content -Encoding ASCII .hc\local.env 'CODEX_MODE=bypass'` |
| 10 | 하위 터미널 기동 | `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\up.ps1; "exit=$LASTEXITCODE"` (`exit=0`, 둘 다 `idle`) | 아래 "문제 해결". **첫 실행은** 폴더 신뢰 창 때문에 `exit=1`이 정상이다. 샌드박스 모드의 Codex는 이어서 권한 선택 창(`Update Model Permissions`)을 띄우는데, 상태가 `idle`로 보여도 스크립트가 화면 문구로 감지해 멈춘다. 사용자가 직접 고른다. Full Access를 고를 거라면 처음부터 9단계의 `CODEX_MODE=bypass`로 띄운다 |
| 11 | 통신 확인 | Antigravity에게 `task.ps1 send`로 `$env:HC_TERMINAL_ID` 출력 같은 짧은 작업을 보내고(`.hc/docs/lead.md` 3절) `task.ps1 wait`가 0인지 본다 | `hc read <접두사>-agy --lines 100`으로 화면을 보고 사용자에게 보고. 승인 창이 뜨면 사용자에게 알린다. 반복 허용이 필요하면 사용자가 프로젝트 밖 `%APPDATA%\hc-agents\agy-settings.win.json`에 직접 추가한다(`.hc/docs/lead.md` 5절) |
| 12 | 브라우저 확인 | Antigravity에게 `브라우저: 필요`, `대상 URL: https://example.com`으로 Playwright 스크립트를 `.hc/qa/<작업ID>/`에 만들어 `page.title()`이 `Example Domain`인지 확인하고 스크린샷을 저장하게 한다. 본문에는 그 문구가 없을 수 있으므로 제목으로 판정한다 | 실패하면 화면을 사용자에게 보고 |

#### 기동 스크립트 문제 해결 (공통)

`up.sh`/`up.ps1`이 경고하고 `exit 1`로 끝나면 경고에 나온 대상의 화면을 `hc read <이름> --lines 60`으로 읽는다(두 OS 같음).

| 화면 | 처리 |
|---|---|
| `Trust this folder?` 같은 폴더 신뢰 창, Codex `Update Model Permissions` 권한 선택 창 | 키를 대신 누르지 않는다. 사용자가 그 터미널에서 직접 고른 뒤 스크립트를 다시 실행한다 |
| 명령 실행 권한 창 | 키를 대신 누르지 않는다. 사용자에게 고르게 한다 |
| 로그인 화면 | 로그인 단계로 돌아가 사용자에게 요청한다 |
| 업데이트 안내처럼 무해한 창 | `esc`로 넘긴 뒤 스크립트를 다시 실행한다 |
| `필요한 명령 없음: <명령>` | 해당 설치 단계로 돌아간다 |
| `하위 터미널이 여러 개입니다` | 자기가 만든 것인지 확인하고, 사용자 확인 후 하나만 남긴다 |
| `역할 불일치`·`작업 폴더 불일치` | 같은 이름을 다른 용도로 쓰고 있는 것이다. 사용자에게 보고한다 |
| 그 밖의 오류 | 화면 내용을 그대로 사용자에게 보고한다 |

## 사용법

1. 이 폴더에서 **Herdr 앱 안의 터미널**로 Claude Code를 실행한다.
2. Claude에게 일을 시키면 Claude가 설계·계약을 정하고, 필요할 때 기동 스크립트로 Codex·Antigravity를 띄워 `[hc-task]`로 나눠 맡긴다.
3. "Codex에게 시켜", "Antigravity한테 화면 만들고 브라우저로 확인시켜"처럼 말해도 된다. 작은 작업은 단독 처리하고, 독립 범위는 병렬로 맡긴다. 보고 후 실제 파일·테스트·스크린샷을 확인하며 실패 시 같은 작업 계열에 수정 지시를 최대 3회 보낸다. 범위 검사와 `check`/`verify` 사용법은 [지휘 절차](.hc/docs/lead.md)를 따른다. `wait` 성공만으로 기능 완료를 판정하지 않는다.
4. 새 프로젝트에 복사했으면 `AGENTS.md` 5절 "프로젝트별 설정"에 기술 스택과 담당 영역을 채운다.

상태 확인:

```bash
# macOS
hc ls | jq -r --arg me "$HC_TERMINAL_ID" '.terminals[] | select(.parent==$me) | "\(.address) \(.name) \(.agent) \(.status // "-")"'
```

```powershell
# Windows
hc ls --json | ConvertFrom-Json | ForEach-Object terminals | Where-Object parent -eq $env:HC_TERMINAL_ID
```

## 레이아웃 (macOS: bercail, Windows: 기본)

macOS의 Herdr.app에서는 커뮤니티 레이아웃 **bercail**(작성자 simoncrypta)을 쓸 수 있습니다. Windows의 Herdr 앱은 기본 레이아웃을 그대로 씁니다. 레이아웃은 협업 기능에 영향이 없습니다.

1. Herdr.app을 연다.
2. <https://herdr.dev/layouts>에서 **bercail**의 복사 버튼으로 설치 문장을 복사해 Herdr 안의 에이전트에게 붙여 넣는다. `~/.config/herdr-app/layouts/bercail.json`과 mod가 추가된다.
3. `ctrl-shift-l`로 bercail을 고른다. 다크 모드는 `~/.config/herdr-app/settings.json`에 `"appearance": "dark"`.

되돌리기: `ctrl-shift-l`로 원래 레이아웃을 고른다. 화면이 깨지면 `ctrl-alt-shift-escape`로 기본 레이아웃으로 복구한다.

## ⚠️ Codex 권한 모드

기동 스크립트는 Codex를 **기본으로 샌드박스 모드**(`-s workspace-write -a never`, 네트워크 허용, herdr-core 소켓 폴더 쓰기 허용)로 띄웁니다. 샌드박스에서는 `.git/` 등이 읽기 전용이므로 공유 파일은 `.hc/`에 둡니다.

권한 우회 모드(`--dangerously-bypass-approvals-and-sandbox`)는 git에 올리지 않는 `.hc/local.env`에 `CODEX_MODE=bypass` 한 줄이 있을 때만 씁니다. 이 모드에서는 `AGENTS.md`의 담당 파일·삭제 금지 규칙이 **에이전트의 약속일 뿐 도구로 막히지 않습니다.** 프로젝트마다 따로 판단해서 켭니다.

우회 모드는 사용자 명시적 승인과 `AGENTS.md` 5절 기록이 필요합니다. `.hc/local.env`를 커밋하거나 전역 권한을 넓히지 않습니다. Antigravity 기본 허용 목록은 `hc send`뿐이며, 폭넓은 Node·브라우저 실행은 스크립트와 브라우저 접근 범위를 확인한 뒤 사용자가 선택할 때만 추가합니다([권한 설정](.hc/docs/lead.md#5-권한-설정)). 승인 창이 생길 수 있으며 허용 목록 자체가 완전한 보안 경계는 아닙니다.

API 키·인증 파일·`.env`·브라우저 프로필·민감 로그는 Git에 넣지 않습니다. `.gitignore`가 허용하는 `.env.example`·`.env.sample`·`.env.template`에는 예시 값만 쓰세요. ignore는 이미 추적된 파일이나 과거 이력을 지우지 않으므로 공개 전에 `git status`와 staged diff를 확인합니다. 이번 점검 범위와 한계는 [공개 준비 점검](docs/public-readiness.md)에 기록합니다.

## 검증 범위

- `.hc/up.sh`(macOS)는 가짜 `hc`로 재사용·불일치·중복·주입값·대기 시간 초과 등을 모의 검사했고, 실제 Herdr.app에서 Codex·Antigravity 기동, `hc` 보고, ego lite 브라우저 검증을 확인했습니다.
- `.hc/up.ps1`·`.hc/task.ps1`(Windows)은 Windows 11 + PowerShell 5.1 + Herdr 앱에서 기동, Codex 백엔드 작업, Antigravity 화면 구현과 Playwright 검증, 보고 파일과 `hc send` 보고를 확인했습니다. 진행 기록과 문제점·해결은 [`docs/windows-setup-issues.md`](docs/windows-setup-issues.md)에 있습니다. Windows의 `HC_TERMINAL_SOCKET`은 named pipe입니다.
- blocked 대기 구분은 Todo 테스트 프로젝트에서 확인했습니다([기록](docs/windows-setup-issues.md)). 실제 정책이 `workspace-write`인 Windows Codex는 named pipe 접근이 거부돼 보고 `hc send`가 실패하며, `wait`가 보고 파일로 완료를 판정합니다(2026-11-22). Windows agy의 `ask` 규칙은 평문 형식이 맞지 않아, 앞부분 고정 정규식으로 바꿔 시험 터미널에서 승인 창을 확인했습니다(`.hc/docs/lead.md` 5절). 새 자동화의 실제/모의/미실행 구분은 [자동화 검증 기록](docs/automation-validation.md)에 따로 남깁니다. 이번 Windows 검증이 macOS 실제 실행을 대신하지 않습니다.
- 기록된 Windows 환경에서 핵심 테스트 27개·백엔드 43개·브라우저 두 뷰포트가 통과했습니다. 특정 환경의 결과이며 버전 간 호환성을 보장하지 않습니다. macOS에서도 실제 Codex로 범위 예약·`check`(범위 밖 변경 7)·`verify`·겹침 거부(6)·수정 재지시 3회 한도를 확인했습니다(2026-11-22, [기록](docs/automation-validation.md)). 이미지 생성 병렬 시나리오는 미실행입니다.
- 과거 브라우저 실행은 확장 허용 목록에서 확인했습니다. 현재 축소한 기본값으로 브라우저 무인 실행을 검증한 것은 아니며 승인이 필요할 수 있습니다.

## 작업 분배와 검증

작은 작업은 지휘자가 단독 처리하고 독립 범위는 병렬로 맡깁니다. Node 18+가 있으면 전송 전에 쓰기 범위를 예약·비교합니다. `wait`는 보고 수신이며 실파일 확인 후 `check`, `test`(`.hc/harness.json`의 검사 실행), `verify`로 검증을 기록합니다. 실패 수정은 `--fix-of`로 같은 계열에 최대 3회 지시합니다. 경로 문법과 한계는 [지휘 절차](.hc/docs/lead.md)를 따릅니다. 예약 명령은 지휘자 한 명이 순차로 실행해야 하며 공유 폴더 검사로 변경자를 식별하거나 동시 예약 경쟁을 안전하게 조정할 수는 없습니다.

## 템플릿 발전 방향

장기 목표는 Windows·macOS에서 자신의 프로젝트에 재사용할 수 있는 오픈소스 개발팀 템플릿입니다. 프로젝트별 스택·계약·역할은 `AGENTS.md` 5절에서 설정하고 `.hc/` 구조와 `[hc-task]`/`[hc-report]` 프로토콜을 유지합니다.

- **현재 구현:** 역할별 분배, 보고 복구, 소유 범위 검사, 작업 계열별 수정 제한, 별도 검증 기록. Claude가 문서 절차를 수행하는 방식이며 상주 자율 스케줄러는 아닙니다.
- **개발·검증 중:** 버전별 설치 호환성, 최신 macOS task 실행, 권한 선택, 재현 가능한 통합 검증.
- **장기 방향:** Claude 중심 선택적 분배, Codex·Antigravity 협업, 피드백·재시도, 통합 검증, 파일 소유 관리, 이미지·개발 병렬 흐름 개선. 모든 시나리오가 완성되거나 안정적으로 작동한다는 뜻은 아닙니다.

## 라이선스와 외부 도구

이 저장소의 코드·문서는 [MIT 라이선스](LICENSE)를 따릅니다. Herdr·Claude Code·Codex·Antigravity·ego lite 등 외부 도구는 각자의 라이선스·서비스 약관을 따르며 이 저장소에서 재배포하지 않습니다. 선택 레이아웃 bercail은 위에서 작성자를 명시하며 파일 자체는 포함하지 않습니다. 외부 코드·에셋을 기여할 때는 출처와 라이선스 호환성을 먼저 확인하세요.
