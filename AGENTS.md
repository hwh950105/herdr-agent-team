# 프로젝트 지침 (모든 에이전트 공통)

<!-- herdr-agent-team:agents start — 이 블록은 init.mjs가 관리한다. 프로젝트 규칙은 블록 밖에 적는다. -->
## 에이전트 팀 규칙

Claude·Codex·Antigravity·QA가 이 폴더에서 함께 작업한다. **작업을 시작하기 전에 `.hc/AGENTS.md`를 끝까지 읽고 따른다**(Claude Code는 `CLAUDE.md`가 자동으로 불러온다).

- 모든 응답은 한국어로 쓴다. 코드·명령어·경로·식별자는 원문 그대로 둔다.
- 지시문의 `담당 파일:` 밖은 고치지 않는다.
- 사용자 승인 없이 배포, git push, 파일·데이터 삭제, 권한 우회를 하지 않는다.
- 이 파일의 프로젝트 규칙이 팀 규칙과 다르면 프로젝트 규칙을 따른다. 단, 위 안전 규칙과 파일 소유 경계는 완화하지 않는다.
<!-- herdr-agent-team:agents end -->

## 5. 프로젝트별 설정

프로젝트마다 이 절을 채운다. 비어 있으면 `.hc/AGENTS.md` 1절의 일반 분담을 따른다.

| 항목 | 값 |
|---|---|
| 기술 스택 | (예: 프론트 React, 백엔드 Workers, DB Neon, 스토리지 R2, 인증 Better Auth) |
| Claude 담당 구체 영역 | (예: Better Auth·OAuth, Neon 스키마·마이그레이션, 공통 API 타입·오류 규격) |
| Codex 담당 구체 영역 | (예: Workers 기능 API, 비즈니스 로직, Neon·R2 연동, 백엔드 테스트) |
| Antigravity 담당 구체 영역 | (예: 화면·컴포넌트, 폼, API 연결, 로딩·오류 처리) |
| 계약 파일 위치 | (예: `packages/shared/api.ts`) |
| 개발 서버 명령·준비 문구 | (예: `npm run dev` / `Ready on`) |
| 테스트 명령 | (예: `npm test`, `npm run lint`, `npm run typecheck`) |
| Codex 권한 우회 승인 기록 | 없음 (승인하면 날짜와 함께 적고 `.hc/local.env`에 `CODEX_MODE=bypass`) |
| Antigravity 권한 우회 승인 기록 | 2026-12-09 사용자 승인 (`.hc/local.env`에 `AGY_MODE=bypass` → `--dangerously-skip-permissions`) |
