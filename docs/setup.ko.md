# 설치 안내

[English](setup.md) | **한국어** · [README로](../README.ko.md)

짧은 순서는 [README의 설치](../README.ko.md#설치)에 있습니다. 이 문서는 막혔을 때와 자세한 내용이 필요할 때 봅니다.

## 무엇이 배치되나

| 무엇이 배치되나 | 내용 |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | 팀 규칙을 불러오는 관리 블록. 이미 있는 파일이면 끝에 블록만 덧붙이고 원래 내용은 그대로 둠 |
| `.hc/harness.json` | `package.json`·`go.mod`·`Cargo.toml`·pytest 설정에서 찾은 검사 명령(없을 때만 만듦. 못 찾으면 알림) |
| `.hc/` | 팀 규칙(`.hc/AGENTS.md`), 기동·지시 스크립트(macOS·Windows), 범위 검사, 권한 기본값, 절차 문서 |
| `.claude/skills/hc-qa-review/` | QA 검증 절차 |
| `.gitignore` | 없으면 템플릿 전체, 있으면 실행 기록·로컬 설정 제외 줄만 덧붙임 |

- 터미널에서 실행하면 언어를 고르고, 바뀔 내용을 보여 준 뒤 적용할지 묻습니다. 이어서 설치되지 않은 AI 바꾸기, 팀 파일 커밋, PM 시작(Herdr 앱 안일 때)을 하나씩 묻습니다. `--yes`를 쓰거나 터미널이 아닌 곳에서 실행하면 파일 배치만 합니다.
- 같은 파일에 커밋하지 않은 변경이 이미 있었으면 커밋을 묻지 않습니다. 그 밖의 변경은 스테이징해 둔 것도 커밋에 넣지 않습니다.
- **이미 있는 파일은 덮어쓰지 않습니다.** 내용이 다르면 "건너뜀"으로 알려 줍니다. 다시 실행해도 안전합니다.
- 실행 기록(`.hc/tasks`·`reports`·`qa`), 로컬 설정(`.hc/local.env`), Agent HQ(`herdr-hq/`), 이 README는 배치하지 않습니다.

## 에이전트에게 셋팅 맡기기

Herdr 앱을 설치하고, 템플릿을 넣은 프로젝트 폴더에서 **Herdr 앱 안의 터미널**로 Claude Code(`claude`)를 켠 뒤 아래 문장을 붙여 넣습니다. Herdr와 Claude Code 설치·로그인은 사람이 직접 합니다.

```text
~/herdr-agent-team/docs/setup.ko.md의 "에이전트용 셋팅 절차"에서 지금 OS에 맞는 표를 위에서부터 차례대로 실행해서 이 폴더의 멀티 에이전트 환경을 셋팅해 줘.
각 단계는 확인 명령부터 돌리고, 이미 되어 있으면 건너뛰어. "사용자 확인" 표시가 있는 단계는 실행 전에 나에게 물어봐.
끝나면 단계별 결과(완료/건너뜀/사용자 조치 필요)를 표로 정리해 줘.
```

## 에이전트용 셋팅 절차

> 이 절은 셋팅을 맡은 에이전트(Claude Code)가 읽고 실행하는 절차다. 각 단계는 **확인 → (없으면) 조치 → 재확인** 순서로 진행한다. 한 단계가 실패하면 다음으로 넘어가지 말고 원인과 출력을 사용자에게 보고한다.
>
> 에이전트가 대신 하면 안 되는 것: 대화형 로그인(`claude`/`codex`/`agy` 첫 로그인), 신뢰·권한 대화창의 키 입력, `sudo`·관리자 권한 명령, 권한 우회 모드 승인. 이런 단계에서는 멈추고 필요한 조치를 정확한 명령과 함께 알려 준다. 사용자가 직접 실행할 명령은 프롬프트에 `! <명령>`으로 입력하라고 안내한다.

### macOS

| # | 단계 | 확인 명령 (통과 조건) | 조치 (확인 실패 시) |
|---|---|---|---|
| 1 | Herdr.app 안인지 | `echo "$HC_TERMINAL_ID"` (비어 있지 않음) | **중단.** Herdr.app 안의 터미널에서 `claude`를 다시 켜 달라고 한다 |
| 2 | herdr-core(`hc`) | `hc --version` | **사용자 확인** 후 `curl -fsSL https://releases.herdr.dev/core/install.sh \| sh`. 맨 `hc`는 실행하지 않는다 |
| 3 | 옛 `herdr` CLI가 없는지 | `command -v herdr` (출력 없음이 정상) | **사용자 확인.** 옛 CLI는 앱과 다른 서버를 쓰므로 macOS에서는 지우는 것을 권한다 |
| 4a | Node.js·Claude Code | `node --version`, `claude --version` | 위 공식 설치 안내를 따른다. Node 지원 중인 LTS를 권장하며 로그인은 사용자 조치 |
| 5 | Codex CLI | `command -v codex` | `npm i -g @openai/codex@latest` (`EACCES`면 사용자가 `sudo chown -R "$(id -u):$(id -g)" ~/.npm` 실행 후 재시도) |
| 6 | Antigravity CLI | `agy --version` | **사용자 조치.** Antigravity 앱을 설치하고 앱 안내에 따라 `agy`를 PATH에 등록. 없으면 `export PATH="$HOME/.local/bin:$PATH"` 후 재확인 |
| 7 | ego lite | `ego-browser --version` | **사용자 조치.** ego lite 앱을 설치하고 첫 실행 안내를 마친다 |
| 8 | 로그인 | `agy models` (모델 목록). Codex는 사용자에게 묻는다 | **사용자 조치.** 별도 터미널에서 `codex`, `agy`를 한 번씩 실행해 로그인 |
| 9 | Codex 권한 모드 | 조치 없음 | 기본은 샌드박스다. 우회는 **사용자가 원할 때만** 직접 설정한다([권한 모드](reference.ko.md#권한)). 에이전트가 대신 만들지 않는다 |
| 10 | 하위 터미널 기동 | `.hc/up.sh; echo "exit=$?"` (`exit=0`, 모두 `idle`) | 아래 "문제 해결". **첫 실행은** Codex·agy가 폴더 신뢰 창이나 hook 확인 창을 띄워 `exit=1`로 끝나는 것이 정상이다. 사용자가 그 터미널에서 직접 고른 뒤 다시 실행한다 |
| 11 | 통신 확인 | 풀스택 담당에게 `담당 파일: 없음`인 짧은 읽기 작업을 보내고 보고 파일·상태를 `wait`로 확인한다 | 승인 창이 뜨면 사용자에게 알리고 직접 선택하게 한다 |
| 12 | 브라우저 확인 | 풀스택이나 QA 담당에게 `브라우저: 필요`, `대상 URL: https://example.com`(읽기 전용)으로 페이지 제목(`page.title()`이 `Example Domain`)을 확인하고 스크린샷을 `.hc/qa/<작업ID>/`에 저장하게 한다 | 실패하면 화면을 사용자에게 보고 |
| 13 | (선택) bercail 테마 | `test -f ~/.config/herdr-app/layouts/bercail.json` | **사용자 확인.** 원하면 [레이아웃 절](reference.ko.md#레이아웃) 안내 |

### Windows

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
| 9 | Codex 권한 모드 | 조치 없음 | macOS 9단계와 같다 |
| 10 | 하위 터미널 기동 | `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\up.ps1; "exit=$LASTEXITCODE"` (`exit=0`, 모두 `idle`) | 아래 "문제 해결". **첫 실행은** 폴더 신뢰 창 때문에 `exit=1`이 정상이다. 샌드박스 모드의 Codex는 이어서 권한 선택 창(`Update Model Permissions`)을 띄우는데, 상태가 `idle`로 보여도 스크립트가 화면 문구로 감지해 멈춘다. 사용자가 직접 고른다. |
| 11 | 통신 확인 | 풀스택 담당에게 `task.ps1 send`로 `담당 파일: 없음`인 짧은 작업(예: `$env:HC_TERMINAL_ID` 출력)을 보내고(`.hc/docs/lead.md` 3절) `task.ps1 wait`가 0인지 본다 | `hc read <이름> --lines 100`으로 화면을 보고 사용자에게 보고. 승인 창이 뜨면 사용자에게 알린다. 반복 허용이 필요하면 사용자가 프로젝트 밖 `%APPDATA%\hc-agents\agy-settings.win.json`에 직접 추가한다(`.hc/docs/permissions.md`) |
| 12 | 브라우저 확인 | 풀스택이나 QA 담당에게 `브라우저: 필요`, `대상 URL: https://example.com`으로 Playwright 스크립트를 `.hc/qa/<작업ID>/`에 만들어 `page.title()`이 `Example Domain`인지 확인하고 스크린샷을 저장하게 한다. 본문에는 그 문구가 없을 수 있으므로 제목으로 판정한다 | 실패하면 화면을 사용자에게 보고 |

### 기동 스크립트 문제 해결 (공통)

`up.sh`/`up.ps1`이 경고하고 `exit 1`로 끝나면 경고에 나온 대상의 화면을 `hc read <이름> --lines 60`으로 읽는다(두 OS 같음).

| 화면 | 처리 |
|---|---|
| `Trust this folder?` 같은 폴더 신뢰 창, Codex `Hooks need review` 창, Codex `Update Model Permissions` 권한 선택 창 | 키를 대신 누르지 않는다. 사용자가 그 터미널에서 직접 고른 뒤 스크립트를 다시 실행한다 |
| 명령 실행 권한 창 | 키를 대신 누르지 않는다. 사용자에게 고르게 한다 |
| 로그인 화면 | 로그인 단계로 돌아가 사용자에게 요청한다 |
| 업데이트 안내처럼 무해한 창 | `esc`로 넘긴 뒤 스크립트를 다시 실행한다 |
| `필요한 명령 없음: <명령>` | 해당 설치 단계로 돌아간다 |
| `하위 터미널이 여러 개입니다` | 자기가 만든 것인지 확인하고, 사용자 확인 후 하나만 남긴다 |
| `역할 불일치`·`작업 폴더 불일치` | 같은 이름을 다른 용도로 쓰고 있는 것이다. 사용자에게 보고한다 |
| 그 밖의 오류 | 화면 내용을 그대로 사용자에게 보고한다 |

## 업데이트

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

## 답변 언어

기본은 한국어입니다. 영어로 바꾸려면 `.hc/task.sh team set lang en`(Windows `.hc\task.ps1 team set lang en`)을 실행하고 커밋합니다. PM의 다음 세션과 새 지시부터 적용됩니다. 관제실의 **설정 → 언어**에서도 고를 수 있고, 화면 언어는 따로 바꿉니다. 스크립트 출력은 바로 바뀝니다.

`.hc/`의 규칙 문서는 두 언어 모두 영문 한 벌을 씁니다. 답변 언어와는 상관없습니다. 스크립트가 읽는 표시는 어느 설정에서나 두 언어를 모두 알아듣습니다(`담당 파일:`과 `Files:`, `판정: 통과`와 `Verdict: pass`). 전체 표는 [`.hc/AGENTS.md`](../.hc/AGENTS.md)에 있습니다.
