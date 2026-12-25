# 자동화 개선 검증 기록

2026-11-21, Windows 11·PowerShell 5.1·Node 26·Herdr `hc 0.1.21`에서 확인했다. Claude가 사용량 한도로 중단한 `automation-improvements` 브랜치를 사용자 지시로 Codex `t4`가 이어받았다. 별도 Todo 테스트 폴더(예: `C:\Users\<사용자>\herdr-todo-test`)와 기존 에이전트 `t7`(Codex), `t8`(Antigravity), 서버 `t10`을 재사용했다. Claude의 응답이나 새 기동에 의존하지 않았다. 사용자별 절대 경로는 공개 문서에서 일반화했다.

기준 구현은 `f5c9f34`이며, 이번에는 문서와 핵심 방어 로직을 보완했다. 배포·push·전역 권한 변경·기존 터미널 종료는 하지 않았다. 원래 프로젝트의 미추적 `package.json`, `package-lock.json`도 수정하지 않았다.

## 판정 기준

- 실제 에이전트 작업, 실제 파일시스템 검사, 모의 의존성, 의도적 실패 주입, 미실행을 구분한다.
- `wait` 0은 보고 수신이며 테스트 성공이 아니다. failed 보고도 수신 자체는 0이다.
- 실제 파일·diff·명령 재실행·스크린샷을 확인한 뒤 별도 verified 기록을 남겼다. 보고 첫 줄은 기존 `done|failed|blocked`를 유지한다.

## 요구사항 시나리오

| 번호 | 결과·방식 | 근거 |
|---|---|---|
| 1 작은 작업 단독 | 절차 구현, 원래 Claude 단독 시나리오는 미실행 | Claude 한도로 이번 지휘는 사용자 지정 Codex가 수행. 일반 단독/위임 기준은 `lead.md`에 명시 |
| 2 백엔드 Codex 배정·검증 | 실제 실행 | `automation-backend-failure`→`automation-backend-fix`, `automation-final-review`. 실제 health GET과 테스트 추가. 최종 `npm.cmd test` 43/43 |
| 3 UI 배정·브라우저 | 실제 실행 + 쓰기 응답 모의 | `automation-ui`, `automation-ui-integration`. 입력 오류 연결·main 접근성 이름 추가. 실제 페이지/GET, 브라우저 route로 POST만 모의. 데스크톱·모바일 통과 |
| 4 독립 병렬·통합 | 실제 실행 | t7의 백엔드 테스트 보강·코어 리뷰와 t8의 UI 보강·E2E가 동시 working인 목록을 보존. 지휘 측에서도 최종 백엔드 43/43와 E2E를 병렬 재실행해 통과 |
| 5 실패 후 수정 재지시 | 실제 에이전트 + 통제된 기대값 오류 주입 | 첫 health 테스트를 의도적으로 `{ok:false}`와 비교해 pass0/fail1, failed 보고. 새 ID와 `--fix-of`로 `{ok:true}`로 수정, pass1/fail0 및 전체 테스트 통과. 제품 자체의 장애를 발견한 사례는 아님 |
| 6 수정 3회 후 중단 | 모의 CLI 테스트 | 원래 작업 이후 수정 1~3회 허용, 4회째 코드6. 옛 부모에서 분기해 회차를 초기화하는 우회도 거부. 실제 에이전트에 4번 실패시키지는 않음 |
| 7 소유 충돌·통합 중단 | 실제 예약/파일 검사 + 통제된 파일 주입 | 실제 활성 작업의 파일 중복 claim 코드6. `automation-boundary`에서 미소유 marker를 주입해 check7·verify7, verified 파일 미생성 확인. 인수 사유/별도 예약 후 재검사0. 다른 에이전트가 실제로 규칙을 위반한 사례는 아님 |
| 8 이미지 대기 중 독립 작업 | 미실행 | 이미지별 Codex/Antigravity 사용자 선택을 요청했으나 이번 실행에서 선택이 확정되지 않았다. 이미지 생성·art 기동 없음 |
| 9 보고 누락 재촉 | 모의 hc + 실제 task.ps1 실행 | 누락 wait2, nudge 2회 성공·3회 거부, timeout3, blocked4, failed 보고 수신0, 보고 존재+blocked4를 확인. 실제 에이전트의 보고를 일부러 누락시키지는 않음 |
| 10 실제 검증 후 보고 | 실제 실행 | 지휘 측 테스트/E2E 재실행, 실제 diff, 두 화면 직접 확인, scope check/verify 기록. macOS·이미지 미실행도 구분 |

## 핵심 코드 교차 리뷰와 수정

Codex `t7`의 `automation-core-review`, `automation-final-review`를 실제 파일·독립 재현 근거로 검토했다. 이번 보완 내용은 다음과 같다.

- 해석 불가 범위는 check/verify 8로 중단하며 verified를 만들지 않는다.
- 수정은 마지막 작업에서만 이어간다. 최종 보고 전 분기, 형제 분기로 회차 한도 우회, 다른 범위로 ID 재사용을 막는다. 미전송 재개는 원래 기준선을 보존한다.
- 부모 예약은 자식 전송 기록이 생긴 뒤 내부 sent 단계에서 해제한다. 실패 시 부모와 pending 자식을 남기며, 전달 여부를 확인하기 전 자동 중복 전송하지 않는다.
- 병렬 작업을 순서대로 verify해도 정상 변경을 오탐하지 않는다. 완료된 작업의 면제는 검증/해제 시점의 정확한 파일 해시에 한정해 이후 변경을 숨기지 않는다.
- verified 이후 디렉터리 파일 추가·삭제도 변경 표시한다. 보고의 작업 ID도 일치해야 한다.
- 경로 별칭을 정규화하고 링크·하드 링크·Unicode/대소문자 이름 충돌은 안전하게 중단한다. 원본 파일명 키를 보존해 정규화 충돌에 따른 해시 덮어쓰기를 막는다.
- 읽기 실패·손상된 기록을 무시하지 않는다. 큰 파일도 고정 크기 버퍼로 전체 내용 해시를 계산한다. verify 판정과 기록은 같은 스냅샷을 사용한다.

초기 추가 회귀 검사에서는 7건 실패를 실제 관측한 뒤 수정했다. Unicode 이름 충돌도 별도 실패 테스트를 먼저 확인했다. 최종 핵심 테스트는 **27개 통과, 실패0, 건너뜀0**이다. 읽기 오류는 mock 주입이며 실제 ACL 변경은 하지 않았다. 링크·하드 링크·Unicode 이름 충돌은 Windows의 독립 임시 파일로 확인했다.

최종 `automation-review-closure`에서 Codex가 수정 차이와 27개 테스트를 다시 확인했다. 단일 지휘자·순차 예약 전제 안에서 새로 확인된 차단 결함은 없었다. 검토된 SHA-256은 `scope.mjs`=`69cf71b6f9b85c49210f83e49348dfbc5a132738d4b30ad291cc7ff1348ba1ba`, `scope.test.mjs`=`95033bf0cc1d57c68a1848ec3058164f17b7dc5ca17e5daaf72c44660f920b60`이다. 동시 예약 경쟁은 제거됐다고 판정하지 않았다.

## 실행 명령과 증거

| 실행 위치·명령 | 결과 |
|---|---|
| 템플릿: `node --test .hc/scope.test.mjs` | 27/27, 실패0 |
| 템플릿: PowerShell Parser의 `ParseFile`로 `.hc/task.ps1` 확인 | 문법 오류0 |
| 템플릿: Git Bash `bash -n .hc/task.sh` | 종료0, 문법 검사만 |
| 템플릿: `node .hc/qa/automation-final/protocol-regression.mjs` | 실제 task.ps1 + 모의 hc 의존성, 예상 종료 코드 11개와 art 주소/브라우저 머리말 단언 통과 |
| 템플릿: `node .hc/qa/automation-final/wrapper-send-failure.mjs` | 모의 전송 실패 후 부모 예약 보존·자식 pending 확인 |
| 템플릿: `node .hc/qa/automation-final/live-boundary.mjs` | 실제 Todo 작업 기록/파일 검사, 중복6·미소유7·verify 거부7·사유 있는 인수 후0 |
| Todo: `npm.cmd test` | 지휘 측 최종 재실행 43/43, 실패0 |
| Todo: `node e2e/automation.e2e.mjs` | 지휘 측 최종 재실행 종료0. 1280×800, 390×844, main/입력 접근성·오류·목록·남은 개수·가로 넘침 단언 통과 |
| 템플릿: `git diff --check` | 공백 오류 없음 |

로컬 증거는 git 제외 경로에 보존했다.

- 템플릿 `.hc/qa/automation-final/`: 프로토콜/전송 실패/경계 검사 스크립트와 fixture, `live-boundary-results.json`, `parallel-terminals.json`, `backend-final.txt`, `browser-final.txt`.
- Todo `.hc/tasks/`: 각 작업의 원문·scope·check·verified/released 기록. 실패 작업은 후속 수정으로 인수되었다.
- Todo `.hc/reports/automation-*.md`: 실제 에이전트별 검증·교차 리뷰 보고.
- Todo `.hc/qa/automation-review/`, `.hc/qa/automation-final-review/`: 교차 리뷰의 버전별 고정 스냅샷·해시·독립 재현 결과.
- Todo `.hc/qa/automation-ui/`: 오류/생성 화면 데스크톱·모바일 PNG 4장. 지휘 측도 직접 열어 한국어 줄바꿈·겹침·오류 표시를 확인했다.
- Todo `automation-validation/`: 미소유 변경 검사에 사용한 marker 2개를 삭제하지 않고 인수 기록과 함께 보존했다.

QA 재현 파일들은 이번 작업의 로컬 증거다. 위 경로의 이전 실패 하네스도 삭제하지 않았다. 초기 프로토콜 하네스의 mock 인자 바인딩 오류는 수정 후 재실행해 통과했으며 제품 결함으로 세지 않는다.

## 지원 범위와 남은 한계

- **예약 호출은 지휘자 한 명이 순차로 실행한다.** 실제 작업 실행만 병렬화한다. 독립 리뷰가 두 Node 프로세스의 동시 start로 같은 파일을 이중 예약하는 경쟁을 재현했다. 이 경쟁은 제거되지 않았다. 잠금·별도 서버 없는 요구 범위에서 문서상 지원 전제로 제한했으며, 다중 지휘자·동시 예약 호출을 지원한다고 주장하지 않는다.
- 공유 폴더에서는 변경자를 식별할 수 없다. 다른 활성 작업 범위에 들어간 침범, 검사 사이 원복, 검사 직후 외부 변경을 모두 잡는 도구가 아니다. 제외 폴더·실행 비트·권한 변경도 내용 스냅샷으로 보장하지 않는다.
- 실행 중 SQLite 서버의 정상 GET도 `data/e2e.db-shm`을 바꿀 수 있었다. 최초 check가 7로 중단한 뒤 서버 부산물임을 확인하고 `automation-runtime`으로 `data/`를 명시적으로 예약·인수했다. 검사에서 이 경로를 몰래 제외하지 않았다. 기존 서버는 계속 실행 중이며 종료하지 않았다.
- 이번 브라우저 검증에서 실제 서버에는 GET만 전송했다. POST는 UI 반응 확인용 모의 응답이다. 실제 CRUD·영속성은 기존 41개 API 테스트의 메모리/임시 SQLite 및 이전 Todo E2E 기록과 구분한다.
- Antigravity의 Windows 샌드박스에서는 QA 쓰기/localhost 접근이 실패했고 기존 허용 규칙으로 샌드박스 밖 재시도 후 통과했다. 전역 설정이나 허용 목록을 넓히지 않았다.
- 위 브라우저 실행은 당시 `node` 자동 실행을 허용한 설정에서 확인한 기록이다. 이후 공개 템플릿 기본값은 보고용 `hc send`만 허용하도록 축소했다. 축소한 기본값으로 브라우저 무인 실행을 검증한 것은 아니며, 실행 승인이 필요할 수 있다.
- ~~새 task.sh의 macOS 실제 실행은 미실행~~ → 아래 "macOS 실제 실행 (2026-11-22)"에서 확인했다. 이미지 병렬 시나리오는 여전히 미실행이다.

## macOS 실제 실행 (2026-11-22)

환경: macOS, Herdr 앱 + `hc 0.1.21`, Node v25.9.0, 실제 Codex 하위 터미널. `node --test .hc/scope.test.mjs`: 32개 중 31 통과·1 건너뜀·0 실패.

| 시험 | 결과 |
|---|---|
| `send`(담당 파일 `scopetest/`) → `wait` | 0, 보고 파일 확인 |
| 범위 밖 파일을 일부러 만든 뒤 `check` | 7. 그 파일과 함께 Codex 플러그인 상태 파일 `.omx/state/...`도 범위 밖으로 잡힘 → `.omx/`를 스냅샷 제외에 추가 |
| 제외 추가 후 새 작업 `check` → `verify` | 0, `verified` 기록 |
| 진행 중 작업과 같은 범위로 다른 대상에 `send` | 6(범위 겹침)으로 보내지 않음 |
| `verified` 작업에 `--fix-of` | 6(새 작업으로 보내라는 안내) |
| `--fix-of` 3회 연속 | 3회 모두 보냄·완료, 4회째 6으로 거부. 부모 예약은 자식 전송 뒤 `released` |

## AI별 권한 시험 기록 (`.hc/docs/permissions.md`에서 옮긴 원문)

아래는 당시의 관찰이다. 지금 따를 규칙은 `.hc/docs/permissions.md`를 본다.

- Windows: `HC_TERMINAL_SOCKET`이 파일 경로이면 그 폴더를 `--add-dir`로 쓰기 허용에 넣는다. 실제 Windows에서는 named pipe(`\\.\pipe\herdr-core-...`)여서 붙지 않았다. npm 설치 `codex.cmd`는 `up`이 실제 경로를 찾아 넘긴다. 실제 정책이 `workspace-write`인 Codex에서는 named pipe 접근이 거부돼(오류 5) 보고 `hc send`가 실패한다(2026-11-22 확인. 2026-11-21의 "동작함" 기록은 전역 설정 때문에 실제로는 Full Access였던 것으로 보인다). 보고 메시지는 오지 않지만 `wait`가 보고 파일로 완료를 판정한다.
- Windows 샌드박스 Codex에서는 pytest의 `tmp_path`·`--basetemp`가 접근 거부로 실패했다(2026-11-25, Python 3.12). pytest가 임시 폴더를 `mode=0o700`으로 만들면 최근 Windows Python은 현재 사용자 전용 권한을 붙이는데, 샌드박스 사용자가 그 폴더를 열지 못하는 것으로 보인다(원인 추정). Codex가 우회 스크립트로 통과시키며 `test-results/`와 잘못된 이름의 폴더를 남겼다. pytest 검증은 PM이 직접 다시 돌려 확인하고, Codex 지시문에는 `tmp_path`가 실패하면 우회하지 말고 결과를 보고하라고 적는다.
- 샌드박스 Codex가 첫 실행 권한 선택 창에서 Full Access로 바뀌면 사실상 우회 모드다. 인자는 `-s workspace-write`로 남아 있어도 실제 세션 정책은 `danger-full-access`가 된다. `up`은 Codex 화면 기록(최근 3000줄)에서 마지막 `• Permission selection requested:` 값이 정확히 `Full Access`이면 경고하고 멈추고, 화면을 읽지 못해도 멈춘다. 그 줄이 3000줄 밖으로 밀려난 오래된 세션은 찾지 못한다. Windows는 권한 창의 선택이 전역 `%USERPROFILE%\.codex\config.toml`의 `sandbox_mode`에 저장된 사례가 있으니, 이 경고가 나오면 그 값도 사용자가 확인한다. 실제 정책은 `~/.codex/sessions/.../rollout-*.jsonl`의 마지막 `turn_context`에 있는 `sandbox_policy`로 확인한다. 새 폴더에서 처음 띄우면 폴더 신뢰 창 뒤에 권한 선택 창이 이어서 뜬다. 2026-11-25 Windows에서 이 창을 거친 Codex가 `Full Access`로 기록돼 경고가 났고, 작업을 보내기 전이라 `hc kill` 뒤 다시 띄우자 권한 창 없이 샌드박스로 정상 기동했다(전역 `sandbox_mode`는 `workspace-write` 그대로).
- Windows 기본: `command(regex:hc send .*)`만 허용한다. 이 규칙은 맞는다: agy는 규칙을 실행 직전에 붙이는 PowerShell 래퍼(출력 인코딩 설정 코드)가 아니라 원래 명령(`CommandLine`)에 맞추고, 정규식은 앞부분을 고정해 비교한다. 다만 Windows agy 샌드박스는 Herdr named pipe를 막으므로 보고 `hc send`는 매번 샌드박스 안에서 실패한 뒤 `BypassSandbox`로 다시 실행되고, 이 재시도는 allow 규칙 때문에 사람 승인 창 없이 실행된다(2026-11-22, agy 1.5.14 확인). `command(regex:.*hc send .*)`처럼 앞을 열면 `다른명령; hc send ...`까지 허용되므로 쓰지 않는다.
- 두 OS 공통 `ask`: `rm`, `git push|reset|clean`, `npm publish`, `sudo`, `hc kill`, `hc server`(Windows는 `Remove-Item`·`del`·`rmdir` 추가). macOS에서는 Auto 모드에서도 이 명령이 사람 승인 창을 띄운다(agy 1.5.14에서 `&&`로 이은 명령까지 확인). **Windows에서는 `command(rm)` 같은 평문 형식이 PowerShell 명령에 맞지 않는다(`unknown_command`로 분류)**: `rm`·`Remove-Item`·`git clean`·`hc kill`이 승인 창 없이 실행됐다(2026-11-22, agy 1.5.14). `command(regex:(?i)(.*[;&|]\s*)?Remove-Item\b.*)`처럼 앞부분 고정 정규식으로 쓰면 단독·`;`로 이은 명령은 대소문자와 관계없이(`(?i)`) 검토 에이전트가 안전하다고 봐도 승인 창을 띄우고, 따옴표 안의 단어에는 걸리지 않았다(같은 날 시험 터미널에서 확인). 다만 보고 `hc send`의 요약에 `; RM …`처럼 구분자 뒤 명령이 들어가면 보고도 걸려 승인 창이 2번 뜬다(실제 발생). 그래서 Windows 필수 마무리는 요약에 `;`·`|`·`&`와 실행한 명령을 쓰지 않게 한다(이 문구의 효과는 미검증). 그래서 `.hc/agy-settings.win.json`의 `ask`는 이 형식으로 쓴다(`git\s+(push|reset|clean)`, `hc\s+(kill|server)`처럼 묶음). Windows 사용자 설정 파일에도 같은 형식을 넣는다. `regex:.*Remove-Item.*`처럼 앞을 열면 그 단어가 든 보고 `hc send`까지 걸려 무인 작업이 멈춘다. 정규식은 별칭(`ri`·`erase`)·`cmd /c`·스크립트 안 삭제는 잡지 못하므로, 어느 형식이든 삭제·push·초기화는 지시문 규칙과 결과 확인(`check`·실제 파일)에도 의존한다. 배포 명령은 프로젝트마다 스택에 맞춰 추가한다. 사용자 설정 파일을 쓰면 이 `ask` 목록이 적용되지 않으므로 그 파일에도 같은 항목을 넣는다.
- 다른 조합은 무인 작업에 맞지 않는다(2026-11-22, agy 1.5.14 macOS 시험). `--mode accept-edits`와 `toolPermission: proceed-in-sandbox`를 함께 써도 허용 목록 밖 명령마다 승인 창이 뜨고, 기본 모드와 `proceed-in-sandbox`를 함께 쓰면 파일 수정마다 승인 창이 뜬다.
- Windows에서 agy에게 명령 실행을 시킬 때는 지시문에 `node <스크립트> [인자]`처럼 **단독 명령**으로 적는다. 기본 허용 목록에는 `node`가 없으므로 실행 승인이 필요할 수 있다. 사용자가 선택한 확장 허용 목록에서도 `$env:X='...'; node ...` 형식은 `node` 규칙에 맞지 않는다. agy 샌드박스는 프로젝트 밖 경로(예: 다른 폴더의 `node_modules\playwright`)와 `localhost` 접속을 막아, Playwright 검증 스크립트는 샌드박스 안에서 `EPERM`으로 실패한 뒤 밖에서 다시 실행된다. 이때 Auto 검토 에이전트가 판단하지 못하거나 데이터를 쓰는 요청이라며 **매 실행마다 사람 승인 창**을 띄웠다(2026-11-25, agy 1.5.14, 스크립트 수정 후 재실행 포함 2회). 승인 창은 사용자가 직접 처리한다. 창의 명령이 지시문 명령과 같은지 사용자에게 함께 알린다. 반복 실행이 예상되면 사용자가 창의 "이 대화에서만 허용"을 고를 수 있다(Persist는 고르지 않는다).
