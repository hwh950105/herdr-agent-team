# AI별 권한 설정 (PM)

권한은 역할이 아니라 그 역할을 맡은 AI의 CLI가 정한다. 기본은 모두 샌드박스나 자동 검토이며, 우회는 사용자가 직접 승인한 프로젝트에서만 쓴다. 규칙의 근거가 된 시험 기록은 템플릿 저장소의 `docs/automation-validation.md`에 있다.

## 우회 승인

사용자 설정 폴더(macOS `~/.config/hc-agents/`, Windows `%APPDATA%\hc-agents\`)의 `codex-bypass.txt`·`agy-bypass.txt`에 프로젝트의 절대 경로를 한 줄로 적으면 그 AI를 우회 모드(`--dangerously-bypass-approvals-and-sandbox`, `--dangerously-skip-permissions`)로 띄운다. 프로젝트 안 파일은 에이전트가 고칠 수 있으므로 권한 판단에 쓰지 않는다(옛 `.hc/local.env`는 무시하고 경고한다). 이 파일은 **사용자가 직접** 만든다. 에이전트는 만들거나 고치지 않는다. 승인 날짜는 루트 `AGENTS.md`에 적는다.

우회 모드에서는 범위·삭제·push 규칙을 도구가 막지 않으므로 변경을 실제 파일로 확인한다. 이미 떠 있는 터미널은 닫고 다시 띄워야 바뀐다.

`up`은 권한·규칙·스크립트 파일(`.hc/`, `.claude/`, `CLAUDE.md` 등)이 커밋된 내용과 원래 바이트까지 같을 때만 띄운다(줄바꿈 CRLF 차이는 허용). 그래서 이 경로의 파일을 Git LFS나 서브모듈로 관리하면 항상 거부하므로 일반 파일로 커밋한다.

## Claude Code

- 팀원 Claude는 `--settings .hc/claude-dev-settings.json`(풀스택) 또는 `.hc/claude-qa-settings.json`(QA)으로 뜬다. 둘 다 오토 모드라 승인 창 대신 자동 검토가 판단하고, 금지 목록(commit·push·삭제·상주 프로세스·권한 파일 수정 등)은 그대로 막는다. QA는 파일 수정 명령과 증거 폴더의 코드 실행도 막는다.
- 금지 목록은 명령 문자열을 비교하므로 스크립트 안의 동작까지 막지는 못한다. 작업 기록을 바꾸는 명령(`send`·`claim`·`verify`·`release`)과 `up`은 팀원 터미널에서 부르면 스크립트도 거부한다. Claude에는 Codex 같은 OS 샌드박스가 걸려 있지 않다.
- 팀원과 `up pm`으로 연 PM은 `.claude/settings.local.json`(커밋하지 않는 개인 설정)을 읽지 않는다(`--setting-sources user,project`). 다른 에이전트가 거기에 적은 허용이 번지지 않게 하기 위해서다. 승인 창의 "항상 허용"도 이 파일에 저장되므로 다음 세션에는 적용되지 않는다. 계속 필요한 허용·금지·MCP 승인은 커밋되는 설정이나 사용자 설정 `~/.claude/settings.json`에 둔다.
- `claude`를 직접 실행한 PM 세션은 이 파일을 그대로 읽고, 위의 기동 전 확인도 거치지 않는다. 되도록 `node .hc/up.mjs pm`으로 연다.
- QA를 Codex나 Antigravity가 맡으면 이 금지 목록이 없고 읽기 전용은 지침으로만 지켜진다. 검토 뒤 `task check`로 바뀐 파일이 없는지 확인한다.

## Codex

- 기본은 샌드박스(`-s workspace-write -a never`, 네트워크 허용, `--no-daemon`). 샌드박스에서는 `.agents/`, `.codex/`, `.git/`이 읽기 전용이다.
  - macOS: `~/.local/state/herdr-core` 쓰기 허용, `HC_TERMINAL_ID`/`HC_TERMINAL_SOCKET`을 `-c shell_environment_policy.set...`으로 주입한다.
  - Windows: 샌드박스 Codex는 Herdr named pipe에 접근하지 못해 보고 `hc send`가 실패한다. 메시지는 오지 않지만 `wait`가 보고 파일로 완료를 판정한다. npm 설치 `codex.cmd`는 `up`이 실제 경로를 찾아 넘긴다.
  - Windows 샌드박스 Codex에서는 `node --test`가 테스트 파일마다 하위 프로세스를 띄우다 `spawn EPERM`으로 실패한다. Codex에게 보내는 검증 명령은 `node --test --test-isolation=none <파일>`로 적는다(Node 22.8+).
  - Windows Codex의 PowerShell은 실행 정책 때문에 `npm`(`npm.ps1`)이 막힐 수 있다. 지시문의 명령은 `npm.cmd test`처럼 `.cmd`로 적는다.
  - Windows 샌드박스 Codex에서는 pytest의 `tmp_path`·`--basetemp`가 접근 거부로 실패한다. pytest 검증은 PM이 직접 다시 돌리고, Codex 지시문에는 `tmp_path`가 실패하면 우회하지 말고 결과를 보고하라고 적는다.
- 샌드박스 Codex가 첫 실행 권한 선택 창에서 Full Access로 바뀌면 사실상 우회 모드다. 인자는 `-s workspace-write`로 남아 있어도 실제 세션 정책은 `danger-full-access`가 된다. `up`은 Codex 화면 기록(최근 3000줄)에서 마지막 `• Permission selection requested:` 값이 정확히 `Full Access`이면 경고하고 멈추고, 화면을 읽지 못해도 멈춘다. 그 줄이 3000줄 밖으로 밀려난 오래된 세션은 찾지 못한다. 이 경고가 나오면 작업을 보내기 전에 그 터미널을 닫고 다시 띄운다. Windows는 전역 `%USERPROFILE%\.codex\config.toml`의 `sandbox_mode`에 선택이 저장될 수 있으니 그 값도 사용자가 확인한다. 실제 정책은 `~/.codex/sessions/.../rollout-*.jsonl`의 마지막 `turn_context`에 있는 `sandbox_policy`로 확인한다.

## Antigravity

- 기동 스크립트가 `agy --settings .hc/agy-settings.<mac|win>.json`으로 이 세션에만 허용 목록을 넘긴다. 목록을 바꾸면 agy를 다시 띄워야 적용된다.
  - macOS 기본: `command(hc send)`만 허용한다.
  - Windows 기본: `command(regex:hc send .*)`만 허용한다. agy는 PowerShell 래퍼가 아니라 원래 명령에 규칙을 맞추고 정규식은 앞부분을 고정해 비교한다. `command(regex:.*hc send .*)`처럼 앞을 열면 `다른명령; hc send ...`까지 허용되므로 쓰지 않는다. 보고 `hc send`는 샌드박스 안에서 실패한 뒤 `BypassSandbox`로 다시 실행되며, allow 규칙 때문에 사람 승인 창 없이 실행된다.
  - 두 OS 공통 `ask`: `rm`, `git push|reset|clean`, `npm publish`, `sudo`, `hc kill`, `hc server`(Windows는 `Remove-Item`·`del`·`rmdir` 추가). Auto 모드에서도 사람 승인 창을 띄운다.
  - Windows의 `ask`는 `command(regex:(?i)(.*[;&|]\s*)?Remove-Item\b.*)`처럼 앞부분을 고정한 정규식으로 쓴다. `command(rm)` 같은 평문 형식은 PowerShell 명령에 맞지 않아 **승인 창 없이 실행되고**, `regex:.*Remove-Item.*`처럼 앞을 열면 그 단어가 든 보고 `hc send`까지 걸린다. 같은 이유로 보고 요약에는 `;`·`|`·`&`와 실행한 명령을 쓰지 않는다.
  - 정규식은 별칭(`ri`·`erase`)·`cmd /c`·스크립트 안 삭제를 잡지 못한다. 삭제·push·초기화는 지시문 규칙과 결과 확인(`check`·실제 파일)에도 의존한다. 배포 명령은 프로젝트마다 스택에 맞춰 추가한다.
- **본인 환경에서 넓히기:** 기동 스크립트는 사용자 설정 폴더의 `hc-agents/agy-settings.<mac|win>.json`(macOS `~/.config/hc-agents/`, Windows `%APPDATA%\hc-agents\`)이 있으면 공개 기본값 대신 그 파일을 쓰고, 쓴다는 사실을 화면에 알린다. 이때 기본 `ask` 목록도 적용되지 않으므로(두 OS 공통) 그 파일에 같은 항목을 넣는다. 프로젝트 밖에 두는 이유는 샌드박스 에이전트가 프로젝트 안 파일을 고쳐 권한을 넓힐 수 있기 때문이다. `command(*)`나 `regex:.*` 같은 전체 허용이 있으면 쓰지 않는다. 예: macOS `command(hc send)`, `command(ego-browser)`, `read_file(/Applications/ego lite.app)` / Windows `command(regex:hc send .*)`, `command(regex:node .*)`. 바꾸면 agy를 다시 띄운다. 에이전트에게 이 파일을 만들거나 고치게 하지 않는다.
- 브라우저/Node 명령은 기본 자동 허용하지 않는다. 승인 창이 나오면 사용자에게 알리고 직접 선택하게 한다. 반복 검증을 위해 필요한 항목은 사용자가 직접 위의 프로젝트 밖 설정 파일에 추가한다. Windows의 `command(regex:node .*)`는 임의 Node 코드 실행을 허용하므로 신뢰할 수 있는 프로젝트·검사한 스크립트에만 선택한다. macOS의 `command(ego-browser)`는 로그인된 실제 브라우저에 접근하며, 앱 읽기 경로도 자기 설치 위치를 확인해 필요한 범위만 추가한다. `command(*)`·권한 우회 옵션·전역 설정 자동 변경은 금지한다.
- 허용 항목은 명령 이름과 하위 명령까지만 좁혀진다(`command(node <경로>)`처럼 파일 경로로는 안 된다). 허용 규칙은 샌드박스 밖 재시도에도 적용된다.
- agy는 기본 모드가 Auto다(`--mode` 없이 띄운 세션). Auto는 파일 수정과 샌드박스 안 명령을 묻지 않고 실행하고, 샌드박스 밖이 필요한 명령(`BypassSandbox`)은 allow 규칙에 맞거나 **사람이 아니라 별도 검토 에이전트**가 승인하면 그대로 실행한다. `hc send`(두 OS)와 macOS `ego-browser`는 샌드박스 안에서 막혀 이 경로로 실행된다. 그래서 허용 목록을 유일한 보호 장치로 보지 않고, 꼭 사람이 확인할 명령은 `ask`에 넣는다. 우회 여부는 `~/.gemini/antigravity-cli/log/cli-<시작시각>.log`에서 `BypassSandbox`·`Surfacing tool confirmation`으로 확인한다.
- `--mode accept-edits`나 `toolPermission: proceed-in-sandbox`는 명령이나 파일 수정마다 승인 창이 떠 무인 작업에 맞지 않는다.
- `hc send` 허용도 다른 로컬 터미널에 메시지를 보낼 수 있는 권한이다. 지시문의 `from=` 대상만 사용하고 개인 터미널에는 보내지 않는다. 공개 파일에 키를 넣거나 로그인된 브라우저 프로필을 복사하지 않는다.
- 승인 창의 "always allow (Persist to settings.json)"은 전역 설정에 명령을 글자 그대로 저장한다. 고르지 않는다. 전역 설정(`~/.gemini/antigravity-cli/settings.json`)은 건드리지 않는다.
- Windows에서 agy에게 명령 실행을 시킬 때는 지시문에 `node <스크립트> [인자]`처럼 **단독 명령**으로 적는다. `$env:X='...'; node ...` 형식은 `node` 규칙에 맞지 않는다. agy 샌드박스는 프로젝트 밖 경로와 `localhost` 접속을 막아, Playwright 검증은 실행할 때마다 사람 승인 창이 뜰 수 있다. 승인 창은 사용자가 직접 처리하고, 창의 명령이 지시문과 같은지 함께 알린다. 반복 실행이 예상되면 사용자가 창의 "이 대화에서만 허용"을 고를 수 있다(Persist는 고르지 않는다).
