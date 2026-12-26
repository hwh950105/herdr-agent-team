# 참고 자료

[English](reference.md) | **한국어** · [README로](../README.ko.md)

## macOS와 Windows의 차이

| | macOS | Windows |
|---|---|---|
| Herdr | **Herdr 앱** + herdr-core(`hc`) | **Herdr 앱** + herdr-core(`hc`) |
| 에이전트 통신 명령 | `hc send` / `hc wait` / `hc read` | 같음 |
| 자기 주소 | `$HC_TERMINAL_ID` (예: `t2c`) | `$env:HC_TERMINAL_ID` |
| 스크립트 | `.hc/up.sh`, `.hc/task.sh` (bash) | `.hc\up.ps1`, `.hc\task.ps1` (PowerShell). 둘 다 같은 `.hc/*.mjs`를 부른다 |
| 레이아웃 | bercail (선택) | 기본 레이아웃 |
| 브라우저 검증 | ego lite (`ego-browser`) | Playwright |

두 OS 모두 같은 Herdr 앱과 `hc` 명령을 씁니다. 메시지 형식(`[hc-task]`/`[hc-report]`)과 역할·규칙도 같고, 다른 것은 스크립트 언어·레이아웃·브라우저 도구뿐입니다.

## 파일 구성

| 파일 | 내용 |
|---|---|
| `init.mjs` | 퀵 셋팅 설치 명령. 프로젝트 폴더에 아래 협업 파일을 배치하고(덮어쓰지 않음), `--update`로 갱신한다. 시험은 `init.test.mjs` |
| `AGENTS.md` | 프로젝트 지침. 팀 규칙을 읽게 하는 관리 블록과 프로젝트 규칙·승인 기록(5절) |
| `.hc/AGENTS.md` | 모든 에이전트의 팀 규칙. 역할·소유 경계, 보고 원칙, 안전 규칙. 템플릿이 관리한다 |
| `CLAUDE.md` | Claude Code 전용 메모. 관리 블록이 `@AGENTS.md`, `@.hc/AGENTS.md`, `@.hc/prompts/pm.md`를 불러온다 |
| `.hc/docs/lead.md` | PM 진행 절차: 기동, 지시·대기·종료 코드, `hc` 명령, 이미지 작업 |
| `.hc/docs/permissions.md` | AI별 권한·샌드박스·우회 승인 |
| `.hc/docs/scope.md` | 범위 예약·검사·`verify`·수정 재지시 세부 규칙(PM이 해당 명령을 쓸 때만 읽음) |
| `.hc/docs/maintenance.md` | 기존 코드의 기능 수정·추가 절차: 브랜치, 현황 파악, 기준선, 회귀 확인(PM이 읽음) |
| `~/.config/hc-agents/agy-settings.mac.json`, `%APPDATA%\hc-agents\agy-settings.win.json` | (선택, 프로젝트 밖) 본인 환경에서만 넓힌 agy 허용 목록. 있으면 기동 스크립트가 알리고 기본값 대신 쓴다. 에이전트가 고칠 수 없도록 프로젝트 밖에 둔다 |
| `.hc/docs/browser-qa.md` | 브라우저 검증 규칙. `브라우저: 필요` 지시에는 작업 스크립트가 필독 문구를 자동으로 붙인다 |
| `.hc/up.mjs` | 팀원 터미널을 띄우거나 검사. `up pm`은 지금 터미널에서 설정된 AI로 PM을 시작. macOS는 `up.sh`, Windows는 `up.ps1`로 부른다 |
| `.hc/hc.mjs` | `up.mjs`·`task.mjs`가 함께 쓰는 `hc` 호출 함수(직접 실행하지 않음) |
| `.hc/agy-settings.*.json`, `.hc/claude-*-settings.json` | Antigravity 세션 전용 허용 목록(기본은 보고용 통신만)과 Claude 풀스택·QA의 금지 목록 |
| `.hc/task.mjs` (`task.sh`, `task.ps1`) | 작업 지시 보내기·기다리기·보고 확인. 보고 메시지가 빠져도 보고 파일로 완료를 판단하고, 누락이면 이어서 하라고 다시 보낸다 |
| `.hc/prompts/` | 역할별 프롬프트(`pm`·`dev`·`qa`·`art`), 조사 모드(`investigator`), 프로젝트 설명 `project.md`. 작업 스크립트가 지시 맨 앞에 자기 파일을 먼저 읽으라는 줄을 붙인다 |
| `.hc/tasks/` | 보낸 지시 원문과 대기 기록(git 제외). 예약·검증 기록은 프로젝트 밖 `~/.local/state/hc-agents/`(Windows `%LOCALAPPDATA%\hc-agents\`)에 둔다 |
| `.hc/scope.mjs`, `.hc/scope.test.mjs` | Node 18+ 공통 소유 범위 예약·변경 검사·수정 지시 한도·verified 기록과 모의 테스트(외부 패키지 없음) |
| `.hc/harness.mjs`, `.hc/harness.example.json` | 프로젝트 검사 명령 실행과 증거 판정. 예시를 `.hc/harness.json`으로 복사해 명령을 적으면 `verify`가 검사 증거를 요구한다 |
| `.hc/team.json`, `.hc/team.mjs` | 팀 설정: 역할별 사용 여부·AI·모델·생각 깊이, 작업 방식(단독·자동·병렬), 동시 위임 수, 검증 수준, 독립 검토, 언어 |
| `.hc/messages.mjs` | 스크립트 출력의 영어 글, 지시·보고 표시의 두 언어 이름 |
| `.hc/task.test.mjs` | `task.mjs`의 전송·대기·보고 검사·agy 로그 요약 회귀 테스트(모의 `hc`) |
| `~/.config/hc-agents/<codex\|agy>-bypass.txt` | (선택, 프로젝트 밖) 권한 우회를 승인한 프로젝트의 절대 경로 목록. 사용자가 직접 만든다 |
| `.hc/reports/` | 에이전트 보고서(git 제외) |
| `.hc/art/` | art가 만든 이미지의 기본 저장 위치(git 제외) |
| `.hc/qa/` | 브라우저 검증 스크린샷·증거(git 제외) |
| `.github/workflows/test.yml` | macOS·Windows에서 통합 검사를 돌리는 GitHub Actions |
| `docs/windows-setup-issues.md` | Windows 실환경 셋팅 기록과 문제점·해결 |
| `docs/automation-validation.md` | 자동화의 실제·모의·미실행 검증 기록 |
| `docs/public-readiness.md` | 공개 파일·이력 점검, 권한 기본값 변경, 남은 한계 |
| `LICENSE` | 이 저장소 코드·문서에 적용되는 MIT 라이선스 |

## 작업 분배와 검증

작은 작업은 PM이 단독 처리하고 독립 범위는 병렬로 맡깁니다. Node 18+가 있으면 전송 전에 쓰기 범위를 예약·비교합니다. `wait`는 보고 수신이며 실파일 확인 후 `check`, `test`(`.hc/harness.json`의 검사 실행), `verify`로 검증을 기록합니다. 실패 수정은 `--fix-of`로 같은 계열에 최대 3회 지시합니다. 경로 문법과 한계는 [지휘 절차](../.hc/docs/lead.md)를 따릅니다. 예약 명령은 PM 한 명이 순차로 실행해야 하며 공유 폴더 검사로 변경자를 식별하거나 동시 예약 경쟁을 안전하게 조정할 수는 없습니다.

상태 확인:

```bash
# macOS
hc ls --table
```

```powershell
# Windows
hc ls --json | ConvertFrom-Json | ForEach-Object terminals | Where-Object parent -eq $env:HC_TERMINAL_ID
```

## 권한

기본값은 AI마다 다릅니다. 자세한 내용은 [권한 문서](../.hc/docs/permissions.md)에 있습니다.

| AI | 기본값 |
|---|---|
| Codex | 샌드박스(`-s workspace-write -a never`, 네트워크 허용, herdr-core 소켓 폴더 쓰기 허용) |
| Claude (풀스택·QA) | 오토 모드 + 금지 목록(commit·push·삭제·권한 파일 수정 등). OS 샌드박스는 없습니다 |
| Antigravity | 샌드박스 + `hc send`만 자동 허용. 다른 명령은 승인 창이 뜰 수 있습니다 |

**권한 우회 모드**는 사용자가 프로젝트 **밖**의 파일에 이 프로젝트의 절대 경로를 직접 적었을 때만 씁니다. 프로젝트 안의 파일은 에이전트가 고칠 수 있으므로 인정하지 않습니다(예전 `.hc/local.env`의 `CODEX_MODE`·`AGY_MODE`는 무시하고 경고).

- macOS: `~/.config/hc-agents/codex-bypass.txt`, `agy-bypass.txt`
- Windows: `%APPDATA%\hc-agents\codex-bypass.txt`, `agy-bypass.txt`

우회 모드에서는 담당 파일·삭제 금지 규칙이 **에이전트의 약속일 뿐 도구로 막히지 않습니다.** 허용·금지 목록도 완전한 보안 경계는 아닙니다.

API 키·인증 파일·`.env`·브라우저 프로필·민감 로그는 Git에 넣지 않습니다. `.gitignore`가 허용하는 `.env.example`·`.env.sample`·`.env.template`에는 예시 값만 쓰세요. ignore는 이미 추적된 파일이나 과거 이력을 지우지 않으므로 공개 전에 `git status`와 staged diff를 확인합니다. 이번 점검 범위와 한계는 [공개 준비 점검](public-readiness.md)에 기록합니다.

## 레이아웃

macOS의 Herdr.app에서는 커뮤니티 레이아웃 **bercail**(작성자 simoncrypta)을 쓸 수 있습니다. Windows의 Herdr 앱은 기본 레이아웃을 그대로 씁니다. 레이아웃은 협업 기능에 영향이 없습니다.

이 저장소의 관제실 화면 **Agent HQ**는 두 OS에서 모두 쓸 수 있습니다. 설치 방법은 [herdr-hq/README.md](../herdr-hq/README.md#설치)를 보세요.

1. Herdr.app을 연다.
2. <https://herdr.dev/layouts>에서 **bercail**의 복사 버튼으로 설치 문장을 복사해 Herdr 안의 에이전트에게 붙여 넣는다. `~/.config/herdr-app/layouts/bercail.json`과 mod가 추가된다.
3. `ctrl-shift-l`로 bercail을 고른다. 다크 모드는 `~/.config/herdr-app/settings.json`에 `"appearance": "dark"`.

되돌리기: `ctrl-shift-l`로 원래 레이아웃을 고른다. 화면이 깨지면 `ctrl-alt-shift-escape`로 기본 레이아웃으로 복구한다.

## 검증 범위

- **자동 검사:** GitHub Actions가 macOS와 Windows에서 통합 검사를 돌립니다. `hc`와 AI CLI를 흉내 내는 시험이라 실제 앱 연동을 확인하지는 않습니다. Windows에서는 가짜 `hc`가 bash 스크립트라 기동 시험을 건너뜁니다.
- **macOS 실제 실행(2026-12):** Claude·Codex·Antigravity 팀원으로 지시·보고를 주고받았고 Agent HQ를 썼습니다.
- **Windows 실제 실행(2026-12):** 저장소 관리자가 새 역할 구조를 써 보고 문제가 없었다고 확인했습니다. 단계별 기록은 없고, 그 뒤에 바꾼 Agent HQ 화면은 확인하지 않았습니다.
- **AI 조합 (macOS, 2026-12-26):** 작은 영어 프로젝트 두 개에서 PM이 팀을 띄우고, 구현을 맡기고, 독립 검토와 통합 검사를 거쳐 커밋하기까지 전 과정을 돌렸습니다. 지시와 보고 파일은 모두 영어로 나왔습니다.

  | PM | 풀스택 | QA | 결과 | 사람이 한 일 |
  |---|---|---|---|---|
  | Codex | Claude | Antigravity | 통과 | AI마다 폴더 신뢰 창 한 번, PM의 git 명령 승인 3번(브랜치 1, 커밋 2) |
  | Antigravity | Codex | Claude | 통과 | AI마다 폴더 신뢰 창 한 번 |

  조합마다 작은 작업 하나로 한 번씩만 돌렸습니다. Antigravity PM은 `.hc/` 명령을 대부분 두 번 실행해(샌드박스에서 거부된 뒤 밖에서 다시) 더 느립니다.
- **아직 확인하지 않은 것:** Windows에서 PM을 Codex나 Antigravity로 쓰는 경우, 이미지 작업과 개발의 동시 진행, 깨끗한 새 컴퓨터에서의 전체 설치.

아래는 역할을 AI로 고정하던 이전 구조(2026-11)의 기록입니다.

- `.hc/up.sh`(macOS)는 가짜 `hc`로 재사용·불일치·중복·주입값·대기 시간 초과 등을 모의 검사했고, 실제 Herdr.app에서 Codex·Antigravity 기동, `hc` 보고, ego lite 브라우저 검증을 확인했습니다.
- `.hc/up.ps1`·`.hc/task.ps1`(Windows)은 Windows 11 + PowerShell 5.1 + Herdr 앱에서 기동, Codex 백엔드 작업, Antigravity 화면 구현과 Playwright 검증, 보고 파일과 `hc send` 보고를 확인했습니다. 진행 기록과 문제점·해결은 [`docs/windows-setup-issues.md`](windows-setup-issues.md)에 있습니다. Windows의 `HC_TERMINAL_SOCKET`은 named pipe입니다.
- blocked 대기 구분은 Todo 테스트 프로젝트에서 확인했습니다([기록](windows-setup-issues.md)). 실제 정책이 `workspace-write`인 Windows Codex는 named pipe 접근이 거부돼 보고 `hc send`가 실패하며, `wait`가 보고 파일로 완료를 판정합니다(2026-11-22). Windows agy의 `ask` 규칙은 평문 형식이 맞지 않아, 앞부분 고정 정규식으로 바꿔 시험 터미널에서 승인 창을 확인했습니다(`.hc/docs/permissions.md`). 새 자동화의 실제/모의/미실행 구분은 [자동화 검증 기록](automation-validation.md)에 따로 남깁니다. 이번 Windows 검증이 macOS 실제 실행을 대신하지 않습니다.
- 기록된 Windows 환경에서 핵심 테스트 27개·백엔드 43개·브라우저 두 뷰포트가 통과했습니다. 특정 환경의 결과이며 버전 간 호환성을 보장하지 않습니다. macOS에서도 실제 Codex로 범위 예약·`check`(범위 밖 변경 7)·`verify`·겹침 거부(6)·수정 재지시 3회 한도를 확인했습니다(2026-11-22, [기록](automation-validation.md)). 이미지 생성 병렬 시나리오는 미실행입니다.
- 과거 브라우저 실행은 확장 허용 목록에서 확인했습니다. 현재 축소한 기본값으로 브라우저 무인 실행을 검증한 것은 아니며 승인이 필요할 수 있습니다.

## 발전 방향

장기 목표는 Windows·macOS에서 자신의 프로젝트에 재사용할 수 있는 오픈소스 개발팀 템플릿입니다. 프로젝트별 스택·계약은 `.hc/prompts/project.md`, 역할은 `.hc/team.json`에서 정하고 `.hc/` 구조와 `[hc-task]`/`[hc-report]` 프로토콜을 유지합니다.

- **현재 구현:** 역할별 분배, 보고 복구, 소유 범위 검사, 작업 계열별 수정 제한, 별도 검증 기록. PM이 문서 절차를 수행하는 방식이며 상주 자율 스케줄러는 아닙니다.
- **개발·검증 중:** 버전별 설치 호환성, 최신 macOS task 실행, 권한 선택, 재현 가능한 통합 검증.
- **장기 방향:** 역할별 선택적 분배, 피드백·재시도, 통합 검증, 파일 소유 관리, 이미지·개발 병렬 흐름 개선. 모든 시나리오가 완성되거나 안정적으로 작동한다는 뜻은 아닙니다.
