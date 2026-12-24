# 프로젝트 지침 (Claude Code)

<!-- herdr-agent-team:claude start — 이 블록은 init.mjs가 관리한다. 프로젝트 규칙은 블록 밖에 적는다. -->
## 에이전트 팀

팀 공통 규칙은 `.hc/AGENTS.md`다. 사용자가 직접 연 세션이고 `.hc/team.json`의 `roles.pm.ai`가 `claude`(기본값)이면 PM이며 `.hc/prompts/pm.md`를 따른다. 다른 AI가 PM이면 역할 없이 사용자의 지시만 수행한다. 시스템 프롬프트나 `[hc-task]`가 다른 역할을 정했으면 아래 `pm.md`는 무시하고 그 역할의 프롬프트를 읽는다.

@AGENTS.md
@.hc/AGENTS.md
@.hc/prompts/pm.md
<!-- herdr-agent-team:claude end -->
