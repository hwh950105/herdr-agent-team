# Role prompts

| File | Role | When it applies |
|---|---|---|
| `pm.md` | PM | `CLAUDE.md` loads it when a Claude session starts. Codex and Antigravity read it because of section 1 of `.hc/AGENTS.md` |
| `dev.md` | Full-stack 1, 2 | The task script adds a line to every task telling the agent to read it |
| `qa.md`, `art.md` | QA, art | Same as above |
| `investigator.md` | Root-cause investigation | Tasks with `Mode: investigate` |
| `project.md` | All roles | Once it has real content, every task tells the agent to read it too. It belongs to the project, and updates never touch it |

- Put project rules in `project.md`, not in the role files. If you edit a role file, `init.mjs --update` can no longer replace it with a newer version.
- Commit after editing, or the launch script will not run. Open terminals pick up the change from the next task.
- Check with `node .hc/prompts.mjs validate` (required sections, size) and `node .hc/prompts.mjs show dev1` (what is really applied). The built-in roles are `ROLES` in `.hc/team.mjs`; a project adds more in `.hc/team.json` (`.hc/docs/lead.md`).
