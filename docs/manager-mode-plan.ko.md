# Manager 모드 전환 기획

작성: 2026-12-23. 상태: **구현 완료(2026-12-25). 기록용이며 지금 규칙은 `.hc/AGENTS.md`와 `.hc/docs/`를 따른다.** 기준 문서: `paseo-harness/manager-kit/DESIGN.md`(이하 원본).

## 1. 결론

Herdr와 `hc`는 그대로 두고 원본의 **운영 방식**만 옮긴다. Paseo 플러그인 코드(React 화면, 생성 훅, RPC)는 Herdr에서 돌지 않으므로 이식하지 않는다.

이 저장소에는 역할 프롬프트, 작업 ID, 파일 범위 예약, 재작업 한도, 픽셀 사무실이 이미 있다. 부족한 것은 네 가지다.

1. **검증 증거**: 지금 `verify`는 지휘자가 쓴 메모만 믿는다. 테스트를 실제로 돌렸는지 확인하지 않는다.
2. **운영 설정**: 작업 방식, 동시 위임 수, 검증 수준, 역할별 모델을 정하는 곳이 없다.
3. **실제 모델·사용량 관측**: Agent HQ가 "미지원"으로 표시한다.
4. **강제 수준 구분**: 무엇이 실제로 막히고 무엇이 프롬프트 부탁인지 한눈에 볼 표가 없다.

가장 먼저 할 일은 1번이다. 나머지 화면과 설정은 믿을 수 있는 검증 상태가 있어야 의미가 있다.

## 2. 원본과 현재의 대응

| 원본 | 현재 | 판단 |
|---|---|---|
| Manager·Worker·Reviewer 프로필 | `.hc/prompts/`의 pm·codex·agy·qa | 있음 |
| Investigator | 없음 | 추가(4.2절) |
| `manager-kit:<role> task=<ID>` 표식 | `[hc-task] id=` + 프롬프트 머리줄 | 있음 |
| 생성 판정(`limits.ts`) | `scope.mjs start`: ID 중복, 범위 겹침, 수정 3회 | 위임 수·작업 방식 판정만 추가 |
| 하니스(`verify --quick/--full`) | 없음 | **추가** |
| 검증 상태(PASS·STALE 등) | `verified`, `verified*`(이후 변경됨) | **증거 기반으로 확장** |
| 호스트·프로젝트·대화 설정 | `AGENTS.md` 5절(사람이 읽는 표) | **`.hc/team.json` 추가** |
| 역할별 모델 슬롯 | 없음(각 CLI 기본값) | **추가** |
| 권한 축소(`sandbox-exec`) | QA는 허용·금지 목록, Codex는 자체 샌드박스 | 1차는 유지 |
| Manager 현황판 | Agent HQ 사무실 | 있음 |
| Git 현황 | Agent HQ Git 화면 | 있음(원본보다 자세함) |
| 알림 | 오류·막힘·보고 누락 5분 | 무활동·장시간·Dock 배지 추가 |
| 모델 사용량 | 미지원 표시 | Claude·Codex만 추가 |
| 독립 Worktree | 공유 폴더 + 파일 범위 예약 | 보류(5절) |

## 3. 목표 구조

```mermaid
flowchart TB
    U["사용자"] --> PM["PM (Claude)"]
    S[".hc/team.json<br/>방식 · 위임 수 · 검증 · 모델"] --> G
    S --> UP["up.sh / up.ps1<br/>역할별 모델로 기동"]
    PM -->|"task send"| G{"scope.mjs start<br/>범위 · 방식 · 위임 수 판정"}
    G -->|거부 6| PM
    G -->|허용| W["Codex · agy · QA"]
    UP --> W
    W -->|"task test"| H["harness.mjs"]
    PM -->|"task test --full"| H
    H --> R[".hc/results.jsonl"]
    R --> V{"task verify<br/>증거 판정"}
    V -->|부족 9| PM
    R --> F["feed.mjs"]
    L["Claude·Codex 세션 기록<br/>모델 · 토큰 숫자만"] --> F
    F --> HQ["Agent HQ"]
```

`scope.mjs`는 macOS와 Windows 스크립트가 함께 부르므로 판정을 여기 한 곳에만 넣는다.

## 4. 설계

### 4.1 검증 증거

**설정 `.hc/harness.json`** (원본 `harness.json`과 같은 모양, `dev`는 `hc run --bg`가 맡으므로 제외)

```json
{ "requires": ["package.json"], "quick": [["npm", "test"]], "full": [["npm", "run", "build"]] }
```

**명령**: `.hc/task.sh test <작업ID> [--full]`. 이미 있는 `verify`는 "지휘자의 확정"이라는 뜻을 유지한다. 원본 `harness`는 Python이지만 Windows까지 새 의존성 없이 쓰도록 Node로 옮긴다. 작업 ID를 빼면 통합 검사다. 명령당 1,800초 제한, 첫 실패에서 중단, 빈 검사 그룹은 성공이 아님, 출력 본문 미저장 규칙은 그대로 가져온다.

**판정**

| 상태 | 조건 |
|---|---|
| PASS | `--full` 통과, 이후 소스가 같음 |
| PARTIAL | quick만 통과 |
| FAIL · TIMEOUT · CANCELLED · RUNNING | 마지막 실행의 종료 상태 |
| STALE | 통과 후 소스가 바뀜 |
| NOT_VERIFIED | 기록이 불완전하거나, 검사 도중 소스가 바뀜 |
| NOT_RUN | 실행 기록 없음 |

**원본과 다르게 해야 하는 점**: 원본은 Worker마다 Worktree가 따로라 저장소 전체 식별값 하나로 STALE을 판정한다. 여기는 공유 폴더라서 그대로 옮기면 Codex가 통과한 직후 agy가 파일 하나만 고쳐도 STALE이 된다. 그래서 둘로 나눈다.

- **작업 판정**: 그 작업의 `담당 파일:` 해시만 비교한다(`scope.mjs`의 기존 범위 판정 재사용).
- **통합 판정**: 모든 작업이 끝난 뒤 PM이 돌린 `--full`을 저장소 전체 기준으로 비교한다. 사용자에게 완료를 알리는 근거는 이것뿐이다.

**`verify` 변경**: `harness.json`이 있으면 PASS 또는 PARTIAL 증거가 있어야 확정한다. 없으면 종료 코드 9로 거부한다. 문서·이미지·읽기 전용 작업은 `--manual "<사유>"`로 확정하고 "수동 확인"으로 따로 표시한다. `harness.json`이 없는 프로젝트는 지금과 똑같이 동작한다.

### 4.2 작업 방식과 운영 설정

**`.hc/team.json`** (없으면 현재 동작 그대로)

```json
{
  "mode": "auto",
  "workers": 2,
  "verification": "adaptive",
  "review": false,
  "models": { "codex": null, "agy": null, "qa": null }
}
```

| 값 | 뜻 | 적용 |
|---|---|---|
| `mode: solo` | PM 단독(원본의 순정) | `send` 거부, `claim`은 허용 |
| `mode: auto` | PM이 규모를 보고 직접 하거나 위임 | 기본 |
| `mode: parallel` | 독립 범위를 나눠 병렬 위임 | 프롬프트 지침 |
| `workers` 0~2 | 동시 진행 작업 수(PM 제외, 검토·조사 포함) | `send` 거부 |
| `verification` | adaptive · quick · full | `full`이면 `verify`에 PASS 필요 |
| `review` | 통합 전 QA 검토 필수 여부 | 프롬프트 지침 |
| `models` | 역할별 모델, `null`이면 CLI 기본값 | 기동 인자 `--model` |

- 우선순위는 지시문의 줄 > `team.json` > 코드 기본값이다. 원본의 호스트 전체 설정은 만들지 않는다. 이 저장소는 프로젝트마다 복사해 쓰는 템플릿이기 때문이다.
- 위임 수는 상태가 `working`·`pending`인 작업만 센다. 보고는 왔지만 `verify`·`release`를 안 한 예약까지 세면, 지금 남아 있는 14건 때문에 첫 지시부터 막힌다.
- 모델은 터미널을 띄울 때 정해진다. 바꾸면 해당 터미널을 다시 띄워야 하고, `up.*`의 기존 인자 검사(`check_launch_args`)가 불일치를 잡는다.

**지시 단위 방식**: 지시문에 `모드: 구현 | 검증 | 검토 | 조사` 줄을 쓴다(없으면 구현). 검증·검토·조사는 `담당 파일: 없음`이 아니면 `send`가 거부한다. `조사`는 새 `.hc/prompts/investigator.md`를 읽게 하고 기본으로 QA 터미널에 보낸다. 네 번째 상주 터미널은 만들지 않는다.

### 4.3 관측과 Agent HQ

| 항목 | Claude | Codex | agy |
|---|---|---|---|
| 터미널 → 세션 연결 | `~/.claude/sessions/<pid>.json`의 `sessionId` | 프로세스가 열어 둔 `rollout-*.jsonl` | 없음 |
| 실제 모델 | 응답의 `message.model` | `turn_context.model` | 로그의 표시 이름만(추정) |
| 최근 사용량 | `message.usage` | `token_count` | 없음, `—` 표시 |

두 세션 기록 형식은 공개 API가 아니다. CLI가 갱신되면 깨질 수 있으므로 읽기에 실패하면 "미확인"으로 표시하고 다른 기능은 막지 않는다. `feed.mjs`는 모델명과 토큰 숫자만 꺼내고 대화 본문은 출력하지 않는다.

화면에 추가할 것:

- 좌석과 작업 목록: 검증 상태 배지, 모델과 출처(실행·설정), 설정 모델과 다르면 경고
- 알림 순서: 승인 대기 → 오류 → 10분 무활동 → 30분 이상 실행. 뒤의 둘은 안내만 하고 중단하지 않는다.
- Dock 배지: 승인 대기 건수(Herdr `setBadge`, macOS만 지원)
- 사용량 패널: "최근 보고값이며 청구액이 아님" 문구 포함
- 운영 설정(4단계): `team.json` 보기와 수정. 쓰기는 `scope.mjs`와 같은 검증을 거치는 명령 하나로만 한다.

### 4.4 강제 수준

UI와 문서는 이 표보다 강하게 말하지 않는다.

| 항목 | 목표 수준 | 한계 |
|---|---|---|
| 작업 방식, 위임 수, 범위 겹침, 수정 3회 | ENFORCED | 작업 스크립트를 거친 지시만 해당. 직접 `hc send`는 못 막는다 |
| 검증 증거 없는 확정 | ENFORCED | 쓰기 권한이 있는 에이전트는 기록을 위조할 수 있다 |
| 지정 모델 | 기동 시 ENFORCED, 이후 OBSERVED | 세션 중 사용자가 바꾸면 경고만. agy는 추정 |
| 담당 파일 밖 수정 | OBSERVED | 공유 폴더라 변경자를 알 수 없다 |
| 검토·조사의 읽기 전용 | QA는 금지 목록, 그 외 OBSERVED | agy는 현재 우회 모드라 막을 수단이 없다 |
| 배포·push·삭제 금지 | PROMPT_ONLY | 일부만 각 CLI의 금지·승인 목록이 막는다 |

## 5. 이번에 하지 않는 것

| 항목 | 이유 | 다시 볼 시점 |
|---|---|---|
| Worktree 자동 분리 | 범위 예약이 같은 파일 충돌을 이미 막는다. `.hc/tasks`가 git 제외라 예약·보고 경로를 전부 다시 설계해야 한다 | 병렬 작업이 서로의 테스트를 자주 깨뜨릴 때 |
| 검토·조사용 `sandbox-exec` | macOS 전용이고 QA 금지 목록이 이미 있다 | QA가 실제로 소스를 고친 사례가 나올 때 |
| 호스트 전체 한도, 무인 예약 실행 | 프로젝트 단위 템플릿이고 원본도 무인 실행은 기본 비활성 | 여러 프로젝트를 동시에 돌릴 때 |

## 6. 단계

각 단계는 따로 커밋하고, 앞 단계가 통과해야 다음으로 간다. 모든 단계에서 `task.ps1`·`up.ps1`도 함께 고친다.

| 단계 | 바꾸는 파일 | 완료 기준 |
|---|---|---|
| **0. 정리** (완료) | 커밋되지 않은 프롬프트 분리 작업 커밋, 끝난 예약 14건 `release` | 작업 트리 깨끗함, 기존 테스트 통과, 미해제 예약 0 |
| **1. 검증 증거** (구현됨) | 새 `.hc/harness.mjs`·테스트, `.hc/harness.json`, `scope.mjs`, `task.*` | 증거 없음·실패·STALE이면 `verify`가 9로 거부. **다른 작업의 변경은 STALE로 만들지 않음.** 설정이 없으면 기존 동작 |
| **2. 운영 설정** (구현됨) | 새 `.hc/team.json`·`investigator.md`, `scope.mjs`, `up.*`, `prompts.mjs`, `doctor.mjs`, `pm.md` | solo에서 `send` 거부, 세 번째 동시 지시 거부, 미해제 예약은 세지 않음, 모델 불일치 터미널 재사용 거부 |
| **3. 관측** (구현됨. 2026-12-24 macOS 실제 화면에서 Claude·Codex의 모델·사용량, agy 모델(로그 추정), 작업·좌석 검증 배지, 오류 알림 확인. 승인 대기·무활동·장시간 알림, Dock 배지는 실제 화면 미확인) | `CONTRACT.md`, `feed.mjs`, `model.js`, `panel.js`, `office.js` | 10분·30분 경계 테스트, 값 없음과 0 구분, 출력에 대화 본문 없음, 실제 Herdr 화면 확인 |
| **4. 설정 화면** (구현됨, 화면 클릭 저장은 미확인) | `main.js`, `panel.js`, 설정 쓰기 명령 | 화면에서 바꾼 값이 다음 `send`에 적용, 잘못된 값은 저장 거부 |
| **5. 점검 후 수정** (구현됨) | `scope.mjs`, `task.sh`, `init.mjs` | 라우트 경로·빌드 산출물·링크가 있는 프로젝트에서 예약과 검사가 동작, 새 프로젝트에는 기본 설정, 안 쓰는 코드·문서 제거 |
| **6. 쉬운 설치** (구현됨) | `init.mjs`, `.hc/AGENTS.md`, `doctor.mjs`, `prompts.mjs` | 기존 `AGENTS.md`·`CLAUDE.md`를 유지한 채 명령 한 번으로 `doctor` 정상, 검사 명령 자동 찾기, 팀 규칙 연결이 빠지면 오류 |
| **7. 업데이트** (구현됨) | `init.mjs --update` | 고치지 않은 파일만 교체, 직접 고친 파일 보존, 옛 설치본(`main`·4·5단계)에서 올리기 |
| **8. 에이전트 켜고 끄기** (구현됨. 2026-12-24 macOS 실제 화면에서 꺼짐 표시와 에이전트별 버튼 확인, 버튼 클릭 저장은 미확인) | `team.mjs`, `scope.mjs`, `task.*`, `up.*`, Agent HQ 설정 화면 | 꺼 둔 에이전트에는 `send` 거부, 기동은 나머지만, 명령이 없거나 오류 상태여도 막히지 않음 |

7단계는 설치 버전·해시 기록 파일을 따로 만들지 않는다. 템플릿의 Git 기록과 내용을 비교하면 같은 판정을 할 수 있고, 기록이 없는 옛 설치본에도 통한다.

1·2단계에서 함께 고칠 곳:

- `up.*`의 권한 파일 검사 목록에 `harness.json`과 `harness.mjs`를 넣는다. 실행할 명령이 여기 적히므로, 다른 에이전트가 몰래 바꾸면 임의 코드가 실행된다.
- `.hc/claude-qa-settings.json`: 검사 실행은 자동 허용하지 않는다(기동 뒤 바뀐 명령이 샌드박스 밖에서 실행될 수 있음). 위 두 파일과 `results.jsonl` 직접 수정 금지.
- `.hc/results.jsonl`: `.gitignore`, `init.mjs`의 제외 목록, `scope.mjs`의 스냅샷 제외에 추가. 빠뜨리면 검사 한 번마다 "범위 밖 변경"이 된다.
- 문서: `lead.md`, `scope.md`, `README.md`, `README.ko.md`.

## 7. 위험과 미확인

| 항목 | 상태 |
|---|---|
| 기준선 | 2026-12-23 macOS 테스트 97개 중 95 통과, 2 건너뜀, 실패 0 |
| Codex의 세션 연결 | 실행 중인 프로세스 1개에서 확인. Windows에는 `lsof`가 없어 다른 방법이 필요함(NOT VERIFIED) |
| Windows 샌드박스 Codex에서 하니스 실행 | NOT VERIFIED. `node --test`가 하위 프로세스 생성에서 `EPERM`으로 실패한 전례가 있음 |
| agy 실제 모델 | 로그 표시 이름만 확인. 요청 모델과의 자동 비교는 하지 않음 |
| Claude·Codex 실패 원인 분류(인증·한도) | 출처 미확인. 찾기 전까지 "원인 미확인"으로 표시 |

## 8. 결정한 것 (2026-12-24)

- **담당 분담:** Codex=백엔드, agy=프론트를 기본으로 유지하되, 지시문의 `담당 파일:`이 분명하면 반대 영역도 맡길 수 있다. DB 스키마·인증·공통 계약은 계속 Claude 전용이다. `.hc/AGENTS.md` 1절과 `codex.md`·`agy.md`에 반영했다.
- **브랜치:** `main`에 직접 커밋하지 않고 `manager-mode/<단계>-<이름>`을 앞 단계 브랜치 위에 쌓는다.
