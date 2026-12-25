# AI별 권한 설정 (PM)

권한은 역할이 아니라 그 역할을 맡은 AI의 CLI가 정한다. 기본은 모두 샌드박스나 자동 검토이며, 우회는 사용자가 직접 승인한 프로젝트에서만 쓴다.

## 우회 승인

사용자 설정 폴더(macOS `~/.config/hc-agents/`, Windows `%APPDATA%\hc-agents\`)의 `codex-bypass.txt`·`agy-bypass.txt`에 프로젝트의 절대 경로를 한 줄로 적으면 그 AI를 우회 모드(`--dangerously-bypass-approvals-and-sandbox`, `--dangerously-skip-permissions`)로 띄운다. 프로젝트 안 파일은 에이전트가 고칠 수 있으므로 권한 판단에 쓰지 않는다(옛 `.hc/local.env`는 무시하고 경고한다). 이 파일은 **사용자가 직접** 만든다. 에이전트는 만들거나 고치지 않는다. 승인 날짜는 루트 `AGENTS.md`에 적는다.

우회 모드에서는 범위·삭제·push 규칙을 도구가 막지 않으므로 변경을 실제 파일로 확인한다. 이미 떠 있는 터미널은 닫고 다시 띄워야 바뀐다.

`up`은 권한·규칙·스크립트 파일(`.hc/`, `.claude/`, `CLAUDE.md` 등)이 커밋된 내용과 원래 바이트까지 같을 때만 띄운다(줄바꿈 CRLF 차이는 허용). 그래서 이 경로의 파일을 Git LFS나 서브모듈로 관리하면 항상 거부하므로 일반 파일로 커밋한다.

## Claude Code

- 팀원 Claude는 `--settings .hc/claude-dev-settings.json`(풀스택) 또는 `.hc/claude-qa-settings.json`(QA)으로 뜬다. 둘 다 오토 모드라 승인 창 대신 자동 검토가 판단하고, 금지 목록(commit·push·삭제·상주 프로세스·권한 파일 수정 등)은 그대로 막는다. QA는 파일 수정 명령과 증거 폴더의 코드 실행도 막는다.
- 금지 목록은 명령 문자열을 비교하므로 스크립트 안의 동작까지 막지는 못한다. 작업 기록을 바꾸는 명령(`send`·`claim`·`verify`·`release`)과 `up`은 팀원 터미널에서 부르면 스크립트도 거부한다. Claude에는 Codex 같은 OS 샌드박스가 걸려 있지 않다.
- 팀원은 `.claude/settings.local.json`(커밋하지 않는 개인 설정)을 읽지 않는다(`--setting-sources user,project`). 다른 에이전트가 거기에 적은 허용이 팀원에게 번지지 않게 하기 위해서다. 팀원에게 필요한 허용·금지·MCP 승인은 커밋되는 설정이나 사용자 설정 `~/.claude/settings.json`에 둔다.
- PM 세션은 이 파일을 그대로 읽는다. hook 등 명령을 실행하는 항목이 있으면 `up`이 멈추지만 허용 목록은 막지 않으므로, 직접 넣지 않은 허용이 있는지 가끔 확인한다.
- QA를 Codex나 Antigravity가 맡으면 이 금지 목록이 없고 읽기 전용은 지침으로만 지켜진다. 검토 뒤 `task check`로 바뀐 파일이 없는지 확인한다.

## Codex

- 기본은 샌드박스(`-s workspace-write -a never`, 네트워크 허용, `--no-daemon`). 샌드박스에서는 `.agents/`, `.codex/`, `.git/`이 읽기 전용이다.
  - macOS: `~/.local/state/herdr-core` 쓰기 허용, `HC_TERMINAL_ID`/`HC_TERMINAL_SOCKET`을 `-c shell_environment_policy.set...`으로 주입한다.
  - Windows: `HC_TERMINAL_SOCKET`이 파일 경로이면 그 폴더를 `--add-dir`로 쓰기 허용에 넣는다. 실제 Windows에서는 named pipe(`\\.\pipe\herdr-core-...`)여서 붙지 않았다. npm 설치 `codex.cmd`는 `up`이 실제 경로를 찾아 넘긴다. 실제 정책이 `workspace-write`인 Codex에서는 named pipe 접근이 거부돼(오류 5) 보고 `hc send`가 실패한다(2026-11-22 확인. 2026-11-21의 "동작함" 기록은 전역 설정 때문에 실제로는 Full Access였던 것으로 보인다). 보고 메시지는 오지 않지만 `wait`가 보고 파일로 완료를 판정한다.
  - Windows 샌드박스 Codex에서는 `node --test`가 테스트 파일마다 하위 프로세스를 띄우다 `spawn EPERM`으로 실패한다. Codex에게 보내는 검증 명령은 `node --test --test-isolation=none <파일>`로 적는다(Node 22.8+).
  - Windows Codex의 PowerShell은 실행 정책 때문에 `npm`(`npm.ps1`)이 막힐 수 있다. 지시문의 명령은 `npm.cmd test`처럼 `.cmd`로 적는다.
  - Windows 샌드박스 Codex에서는 pytest의 `tmp_path`·`--basetemp`가 접근 거부로 실패했다(2026-11-25, Python 3.12). pytest가 임시 폴더를 `mode=0o700`으로 만들면 최근 Windows Python은 현재 사용자 전용 권한을 붙이는데, 샌드박스 사용자가 그 폴더를 열지 못하는 것으로 보인다(원인 추정). Codex가 우회 스크립트로 통과시키며 `test-results/`와 잘못된 이름의 폴더를 남겼다. pytest 검증은 PM이 직접 다시 돌려 확인하고, Codex 지시문에는 `tmp_path`가 실패하면 우회하지 말고 결과를 보고하라고 적는다.
- 샌드박스 Codex가 첫 실행 권한 선택 창에서 Full Access로 바뀌면 사실상 우회 모드다. 인자는 `-s workspace-write`로 남아 있어도 실제 세션 정책은 `danger-full-access`가 된다. `up`은 Codex 화면 기록(최근 3000줄)에서 마지막 `• Permission selection requested:` 값이 정확히 `Full Access`이면 경고하고 멈추고, 화면을 읽지 못해도 멈춘다. 그 줄이 3000줄 밖으로 밀려난 오래된 세션은 찾지 못한다. Windows는 권한 창의 선택이 전역 `%USERPROFILE%\.codex\config.toml`의 `sandbox_mode`에 저장된 사례가 있으니, 이 경고가 나오면 그 값도 사용자가 확인한다. 실제 정책은 `~/.codex/sessions/.../rollout-*.jsonl`의 마지막 `turn_context`에 있는 `sandbox_policy`로 확인한다. 새 폴더에서 처음 띄우면 폴더 신뢰 창 뒤에 권한 선택 창이 이어서 뜬다. 2026-11-25 Windows에서 이 창을 거친 Codex가 `Full Access`로 기록돼 경고가 났고, 작업을 보내기 전이라 `hc kill` 뒤 다시 띄우자 권한 창 없이 샌드박스로 정상 기동했다(전역 `sandbox_mode`는 `workspace-write` 그대로).

## Antigravity

- 기동 스크립트가 `agy --settings .hc/agy-settings.<mac|win>.json`으로 이 세션에만 허용 목록을 넘긴다. 목록을 바꾸면 agy를 다시 띄워야 적용된다.
  - macOS 기본: `command(hc send)`만 허용한다.
  - Windows 기본: `command(regex:hc send .*)`만 허용한다. 이 규칙은 맞는다: agy는 규칙을 실행 직전에 붙이는 PowerShell 래퍼(출력 인코딩 설정 코드)가 아니라 원래 명령(`CommandLine`)에 맞추고, 정규식은 앞부분을 고정해 비교한다. 다만 Windows agy 샌드박스는 Herdr named pipe를 막으므로 보고 `hc send`는 매번 샌드박스 안에서 실패한 뒤 `BypassSandbox`로 다시 실행되고, 이 재시도는 allow 규칙 때문에 사람 승인 창 없이 실행된다(2026-11-22, agy 1.5.14 확인). `command(regex:.*hc send .*)`처럼 앞을 열면 `다른명령; hc send ...`까지 허용되므로 쓰지 않는다.
  - 두 OS 공통 `ask`: `rm`, `git push|reset|clean`, `npm publish`, `sudo`, `hc kill`, `hc server`(Windows는 `Remove-Item`·`del`·`rmdir` 추가). macOS에서는 Auto 모드에서도 이 명령이 사람 승인 창을 띄운다(agy 1.5.14에서 `&&`로 이은 명령까지 확인). **Windows에서는 `command(rm)` 같은 평문 형식이 PowerShell 명령에 맞지 않는다(`unknown_command`로 분류)**: `rm`·`Remove-Item`·`git clean`·`hc kill`이 승인 창 없이 실행됐다(2026-11-22, agy 1.5.14). `command(regex:(?i)(.*[;&|]\s*)?Remove-Item\b.*)`처럼 앞부분 고정 정규식으로 쓰면 단독·`;`로 이은 명령은 대소문자와 관계없이(`(?i)`) 검토 에이전트가 안전하다고 봐도 승인 창을 띄우고, 따옴표 안의 단어에는 걸리지 않았다(같은 날 시험 터미널에서 확인). 다만 보고 `hc send`의 요약에 `; RM …`처럼 구분자 뒤 명령이 들어가면 보고도 걸려 승인 창이 2번 뜬다(실제 발생). 그래서 Windows 필수 마무리는 요약에 `;`·`|`·`&`와 실행한 명령을 쓰지 않게 한다(이 문구의 효과는 미검증). 그래서 `.hc/agy-settings.win.json`의 `ask`는 이 형식으로 쓴다(`git\s+(push|reset|clean)`, `hc\s+(kill|server)`처럼 묶음). Windows 사용자 설정 파일에도 같은 형식을 넣는다. `regex:.*Remove-Item.*`처럼 앞을 열면 그 단어가 든 보고 `hc send`까지 걸려 무인 작업이 멈춘다. 정규식은 별칭(`ri`·`erase`)·`cmd /c`·스크립트 안 삭제는 잡지 못하므로, 어느 형식이든 삭제·push·초기화는 지시문 규칙과 결과 확인(`check`·실제 파일)에도 의존한다. 배포 명령은 프로젝트마다 스택에 맞춰 추가한다. 사용자 설정 파일을 쓰면 이 `ask` 목록이 적용되지 않으므로 그 파일에도 같은 항목을 넣는다.
- **본인 환경에서 넓히기:** 기동 스크립트는 사용자 설정 폴더의 `hc-agents/agy-settings.<mac|win>.json`(macOS `~/.config/hc-agents/`, Windows `%APPDATA%\hc-agents\`)이 있으면 공개 기본값 대신 그 파일을 쓰고, 쓴다는 사실을 화면에 알린다. 프로젝트 밖에 두는 이유는 샌드박스 에이전트가 프로젝트 안 파일을 고쳐 권한을 넓힐 수 있기 때문이다. `command(*)`나 `regex:.*` 같은 전체 허용이 있으면 쓰지 않는다. 예: macOS `command(hc send)`, `command(ego-browser)`, `read_file(/Applications/ego lite.app)` / Windows `command(regex:hc send .*)`, `command(regex:node .*)`. 바꾸면 agy를 다시 띄운다. 에이전트에게 이 파일을 만들거나 고치게 하지 않는다.
- 브라우저/Node 명령은 기본 자동 허용하지 않는다. 승인 창이 나오면 사용자에게 알리고 직접 선택하게 한다. 반복 검증을 위해 필요한 항목은 사용자가 직접 위의 프로젝트 밖 설정 파일에 추가한다. Windows의 `command(regex:node .*)`는 임의 Node 코드 실행을 허용하므로 신뢰할 수 있는 프로젝트·검사한 스크립트에만 선택한다. macOS의 `command(ego-browser)`는 로그인된 실제 브라우저에 접근하며, 앱 읽기 경로도 자기 설치 위치를 확인해 필요한 범위만 추가한다. `command(*)`·권한 우회 옵션·전역 설정 자동 변경은 금지한다.
- 허용 항목은 명령 이름과 하위 명령까지만 좁혀진다(`command(node <경로>)`처럼 파일 경로로는 안 된다). 허용 규칙은 샌드박스 밖 재시도에도 적용된다.
- agy는 기본 모드가 Auto다(`--mode` 없이 띄운 세션). Auto는 파일 수정과 샌드박스 안 명령을 묻지 않고 실행하고, 샌드박스 밖이 필요한 명령(`BypassSandbox`)은 allow 규칙에 맞거나 **사람이 아니라 별도 검토 에이전트**가 승인하면 그대로 실행한다. `hc send`(두 OS)와 macOS `ego-browser`는 샌드박스 안에서 막혀 이 경로로 실행된다. 그래서 허용 목록을 유일한 보호 장치로 보지 않고, 꼭 사람이 확인할 명령은 `ask`에 넣는다. 우회 여부는 `~/.gemini/antigravity-cli/log/cli-<시작시각>.log`에서 `BypassSandbox`·`Surfacing tool confirmation`으로 확인한다.
- 다른 조합은 무인 작업에 맞지 않는다(2026-11-22, agy 1.5.14 macOS 시험). `--mode accept-edits`와 `toolPermission: proceed-in-sandbox`를 함께 써도 허용 목록 밖 명령마다 승인 창이 뜨고, 기본 모드와 `proceed-in-sandbox`를 함께 쓰면 파일 수정마다 승인 창이 뜬다.
- `hc send` 허용도 다른 로컬 터미널에 메시지를 보낼 수 있는 권한이다. 지시문의 `from=` 대상만 사용하고 개인 터미널에는 보내지 않는다. 공개 파일에 키를 넣거나 로그인된 브라우저 프로필을 복사하지 않는다.
- 승인 창의 "always allow (Persist to settings.json)"은 전역 설정에 명령을 글자 그대로 저장한다. 고르지 않는다. 전역 설정(`~/.gemini/antigravity-cli/settings.json`)은 건드리지 않는다.
- Windows에서 agy에게 명령 실행을 시킬 때는 지시문에 `node <스크립트> [인자]`처럼 **단독 명령**으로 적는다. 기본 허용 목록에는 `node`가 없으므로 실행 승인이 필요할 수 있다. 사용자가 선택한 확장 허용 목록에서도 `$env:X='...'; node ...` 형식은 `node` 규칙에 맞지 않는다. agy 샌드박스는 프로젝트 밖 경로(예: 다른 폴더의 `node_modules\playwright`)와 `localhost` 접속을 막아, Playwright 검증 스크립트는 샌드박스 안에서 `EPERM`으로 실패한 뒤 밖에서 다시 실행된다. 이때 Auto 검토 에이전트가 판단하지 못하거나 데이터를 쓰는 요청이라며 **매 실행마다 사람 승인 창**을 띄웠다(2026-11-25, agy 1.5.14, 스크립트 수정 후 재실행 포함 2회). 승인 창은 사용자가 직접 처리한다. 창의 명령이 지시문 명령과 같은지 사용자에게 함께 알린다. 반복 실행이 예상되면 사용자가 창의 "이 대화에서만 허용"을 고를 수 있다(Persist는 고르지 않는다).
