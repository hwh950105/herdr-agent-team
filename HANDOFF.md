# 인수인계 (macOS → Windows PC N100, herdr)

작성: 2026-12-03, Claude (지휘 담당)

## 1. 이 저장소가 하는 일

Claude Code·Codex·Antigravity(agy) 세 에이전트가 Herdr 앱의 `hc` 명령으로 협업하는 공동 작업 설정 템플릿이다. 새 프로젝트에 `AGENTS.md`, `CLAUDE.md`, `.hc/`를 복사해 쓴다.

- 규칙: `AGENTS.md`(공동), `CLAUDE.md`(Claude 전용), `.hc/docs/lead.md`(지휘 절차), `.hc/docs/scope.md`, `.hc/docs/maintenance.md`, `.hc/docs/browser-qa.md`
- 스크립트: macOS `.hc/up.sh`·`.hc/task.sh`, Windows `.hc\up.ps1`·`.hc\task.ps1`(공용 함수 `.hc\hc.ps1`), 범위 검사 `.hc/scope.mjs`
- agy 허용 목록: `.hc/agy-settings.mac.json`, `.hc/agy-settings.win.json`

## 2. 현재 상태

- 브랜치 `main`, 작업 트리 깨끗함. 최근 반영:
  - Windows agy `ask` 규칙을 앞부분 고정 정규식 `command(regex:(?i)(.*[;&|]\s*)?<cmd>\b.*)` 형식으로 변경
  - agy 로그 카운터를 사람 승인 창 / 샌드박스 안 / 창 없이 샌드박스 밖으로 나눠 세도록 수정
  - `.hc/docs/maintenance.md`(기존 프로젝트 수정 절차) 병합
- Windows agy 권한 시험은 종료했다(결과는 `lead.md` 5절). 더 시험하지 않기로 했다.
- Mac 쪽 사용자 환경 정리(저장소와 무관): oh-my-codex(OMX) 제거, 세 에이전트에 공통 스킬·플러그인 설치(5절).

## 3. 다음 할 일

1. Windows에서 `git pull` 후 Herdr 앱 안의 Claude Code에서 `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\up.ps1` 실행
2. 첫 실행 때 뜨는 폴더 신뢰 창과 Codex 권한 선택 창은 사용자가 직접 고른 뒤 다시 실행한다. Full Access는 고르지 않는다.
3. 5절의 공통 스킬·플러그인을 Windows의 세 에이전트에도 설치한다(사용자 전역 설정이므로 사용자 지시로 진행).
4. 선택 사항: README 셋업 표에 권장 스킬 설치 단계 추가(아직 하지 않음). OmniRoute를 에이전트에 연결할지는 미정.

## 4. 실행·테스트

- 테스트: `node --test .hc/task.test.mjs`(마지막 결과 42 통과, 1 건너뜀)
- Windows 샌드박스 Codex에게 시킬 때는 `node --test --test-isolation=none <파일>`, npm은 `npm.cmd`로 적는다.
- 기동: Windows `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\up.ps1` (macOS `.hc/up.sh`)
- 지시: `.hc\task.ps1 send|wait|check|verify|claim|status` (사용법은 `lead.md` 3절)

## 5. Windows 준비물

- Herdr 앱(`hc` CLI). 기동과 지시는 Herdr 앱 안에서 한다(`HC_TERMINAL_ID`가 있어야 함).
- Node.js 22.8 이상(`--test-isolation=none` 때문), Git, PowerShell 5+, `uv`(graphify 설치용)
- Claude Code, Codex CLI(npm 설치, Mac은 0.173.0. `up.ps1`이 `codex.cmd`의 실제 경로를 찾음), Antigravity CLI `agy`(1.5.14에서 확인)
- 환경변수: Herdr가 주입하는 `HC_TERMINAL_ID`, `HC_TERMINAL_SOCKET`. 저장소가 요구하는 비밀값은 없다. 각 CLI의 로그인은 각자 한다.
- 선택: `.hc\local.env`(git 제외)는 `CODEX_MODE=bypass` 승인 때만 만든다. 개인 허용 목록은 `%APPDATA%\hc-agents\agy-settings.win.json`에 둔다. 에이전트에게 만들게 하지 않는다.
- 공통 스킬·플러그인(Mac 설치 기준, 샌드박스 Codex는 `~/.codex`에 못 쓰므로 사용자 셸에서 설치):

| 항목 | Claude | Codex | agy |
|---|---|---|---|
| ponytail (`DietrichGebert/ponytail`) | `/plugin marketplace add DietrichGebert/ponytail` 후 `/plugin install ponytail@ponytail` | `codex plugin marketplace add`로 등록 후 `codex plugin add ponytail@ponytail` | `agy plugin install https://github.com/DietrichGebert/ponytail.git` |
| graphify (PyPI `graphifyy`, y 두 개) | `uv tool install graphifyy` 후 `graphify install` | `graphify install --platform codex` | `graphify install --platform antigravity-windows` |
| agent-skills (`addyosmani/agent-skills`) | 마켓플레이스 `addyosmani/agent-skills`에서 `agent-skills` 설치 | `codex plugin marketplace add addyosmani/agent-skills` 후 `codex plugin add agent-skills@agent-skills` | `agy plugin install https://github.com/addyosmani/agent-skills.git` |
| context7 | 공식 플러그인 `context7@claude-plugins-official` | `codex mcp add context7 --url https://mcp.context7.com/mcp` | `agy mcp add context7 https://mcp.context7.com/mcp` |

- OmniRoute(`npm install -g omniroute`)는 Mac에 CLI만 설치했고 어느 에이전트에도 연결하지 않았다. agy는 MITM 방식만 지원하므로 연결하지 않는다.
- ponytail은 Claude·Codex에서 매 차례 Node 훅을 실행하고 기본값으로 `~/.config/ponytail/band/`에 기록을 쓴다.

## 6. 팀 구성

| 담당 | 맡는 일 |
|---|---|
| Claude | 지휘, 설계·분배·통합 리뷰, 스키마·인증·계약 등 핵심 코드, `.hc/` 스크립트·문서 |
| Codex (`<접두사>-codex`) | 명세가 정해진 백엔드, 테스트, 리팩터링·저장소 분석 |
| Antigravity (`<접두사>-agy`) | UI·환경 설정, 실제 브라우저 검증 |
| art (`<접두사>-art`) | 필요할 때만 이미지 생성 |
| pi | 사용자 개인용. 작업을 보내지 않는다 |
