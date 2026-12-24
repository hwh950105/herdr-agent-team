# 에이전트별 프롬프트 관리 체계 (`.hc/prompts/`)

모든 에이전트의 역할 프롬프트를 단일 폴더 `.hc/prompts/`에서 독립된 파일과 매니페스트(`manifest.json`)로 관리합니다.
에이전트를 재기동하지 않아도 프롬프트 파일을 수정하면 다음 작업부터 즉시 반영됩니다.

## 1. 파일 구조 및 매핑

| 에이전트 ID | 대상 역할 | 프롬프트 파일 | 적용 시점 |
|---|---|---|---|
| `pm` | PM · 지휘관 (Claude 리더) | `.hc/prompts/pm.md` | `CLAUDE.md`의 `@.hc/prompts/pm.md`로 세션 시작 시 자동 로드 |
| `codex` | 백엔드 엔지니어 (`*-codex`) | `.hc/prompts/codex.md` | `[hc-task]` 전송 시 자동 주입 + 직접 대화 시 `.hc/AGENTS.md` 규칙으로 참조 |
| `agy` | 프론트·환경·검증 (`*-agy`) | `.hc/prompts/agy.md` | `[hc-task]` 전송 시 자동 주입 + 직접 대화 시 `.hc/AGENTS.md` 규칙으로 참조 |
| `qa` | 독립 QA · 리뷰 (`*-qa`) | `.hc/prompts/qa.md` | 세션 기본 `.claude/agents/hc-qa.md` + `[hc-task]` 전송 시 자동 주입 |
| `investigator` | 원인 조사 (`모드: 조사` 지시) | `.hc/prompts/investigator.md` | `모드: 조사`가 있는 `[hc-task]` 전송 시 자동 주입. 전용 터미널은 없음 |
| `art-codex` | 이미지 생성 (`*-art-codex`) | `.hc/prompts/art-codex.md` | `[hc-task]` 전송 시 자동 주입 |
| `art-agy` | 이미지 생성 (`*-art-agy`) | `.hc/prompts/art-agy.md` | `[hc-task]` 전송 시 자동 주입 |
| (공통) | 프로젝트 전용 맥락 | `.hc/prompts/project.md` | 템플릿 예시 외 실제 규칙이 작성되면 모든 지시에 함께 주입 |

## 2. 적용 우선순위

1. 사용자의 직접 지시 또는 `[hc-task]` 개별 지시문
2. 루트 `AGENTS.md`의 프로젝트 규칙 (단, 팀의 안전 규칙과 파일 소유 경계는 완화하지 않음)
3. `.hc/AGENTS.md` (전 에이전트 공통 규칙·안전 경계, 템플릿이 관리)
4. `.hc/prompts/project.md` (프로젝트별 공통 기술·검증 컨텍스트)
5. `.hc/prompts/<에이전트ID>.md` (각 에이전트 고유 역할 프롬프트)

## 3. 표준 섹션 규격 (`manifest.json` 검증 대상)

모든 에이전트 프롬프트(`pm.md`, `codex.md`, `agy.md`, `qa.md`, `investigator.md`, `art-codex.md`, `art-agy.md`)는 일관된 품질을 위해 아래 5개 섹션을 반드시 포함합니다:

- `## 역할 정의`
- `## 담당 범위`
- `## 금지 경계`
- `## 작업 및 품질 기준`
- `## 보고 및 소통 규칙`

## 4. 관리 및 검증 명령

```bash
# 전체 에이전트 프롬프트 목록·크기·토큰 추정치 조회
node .hc/prompts.mjs list

# 프롬프트 매니페스트·필수 섹션·용량 예산·관제실(roles.json) 정합성 일괄 검증
node .hc/prompts.mjs validate

# 특정 에이전트에 실제 적용되는 결합 프롬프트 확인
node .hc/prompts.mjs show agy

# 에이전트 팀 전체 헬스체크 (런타임 도구 + 프롬프트 + 권한 설정 + 미결 작업 진단)
node .hc/doctor.mjs
```
