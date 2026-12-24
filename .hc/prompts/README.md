# 역할 프롬프트

| 파일 | 역할 | 적용되는 때 |
|---|---|---|
| `pm.md` | PM | Claude는 `CLAUDE.md`가 세션 시작 때 불러온다. Codex·Antigravity는 `.hc/AGENTS.md` 1절에 따라 읽는다 |
| `dev.md` | 풀스택 1·2 | 작업 스크립트가 지시마다 읽으라는 줄을 붙인다 |
| `qa.md`, `art.md` | QA, 아트 | 위와 같음 |
| `investigator.md` | 원인 조사 | `모드: 조사` 지시 |
| `project.md` | 모든 역할 | 예시가 아닌 내용을 적으면 지시마다 함께 읽게 한다. 업데이트가 건드리지 않는 프로젝트 파일이다 |

- 프로젝트 고유 규칙은 역할 파일이 아니라 `project.md`에 적는다. 역할 파일을 고치면 `init.mjs --update`가 새 내용으로 바꾸지 못한다.
- 고친 뒤 커밋해야 기동 스크립트가 실행된다. 떠 있는 터미널에는 다음 지시부터 적용된다.
- 확인: `node .hc/prompts.mjs validate`(필수 항목·크기), `node .hc/prompts.mjs show dev1`(실제 적용 내용). 역할 목록은 `.hc/team.mjs`의 `ROLES`에 있다.
