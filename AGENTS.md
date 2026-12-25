# Project instructions (all agents)

<!-- herdr-agent-team:agents start — init.mjs manages this block. Write project rules outside it. -->
## Agent team rules

Several AI agents work together in this folder as PM, full-stack, QA and art. **Before you start any work, read all of `.hc/AGENTS.md`, find your role there and follow it** (Claude Code loads it automatically through `CLAUDE.md`).

- Reply in the language set by `lang` in `.hc/team.json` (`en` is English; `ko` or missing is Korean), even though these rules are in English. Keep code, commands, paths and identifiers as they are.
- Do not edit anything outside the `Files:` (`담당 파일:`) line of your task.
- Do not deploy, git push, delete files or data, or bypass permissions without the user's approval.
- If a project rule in this file differs from the team rules, follow the project rule. It cannot loosen the safety rules above or file ownership.
<!-- herdr-agent-team:agents end -->

## 5. Project settings

The tech stack, folder structure, commands and contract file locations go in `.hc/prompts/project.md`. Keep only project rules that override the team rules, and approval records, here.

| Item | Value |
|---|---|
| Codex bypass approval | none |
| Antigravity bypass approval | 2026-12-09 approved by the user |

Bypass only takes effect when the user writes it in a settings file outside the project (`.hc/docs/permissions.md`). The records above are only a history.
