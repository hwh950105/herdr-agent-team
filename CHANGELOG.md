# Changelog

**English** | [한국어](CHANGELOG.ko.md)

## Unreleased

- **Security (Windows, Antigravity):** the default allow rule now accepts only a single quoted report. Before, a command joined to `hc send` could also run outside the sandbox without asking. If you have your own `%APPDATA%\hc-agents\agy-settings.win.json`, replace `command(regex:hc send .*)` there yourself. Not yet tried with Antigravity on Windows.
- **Security:** `task` refuses to run when the scripts in `.hc/` or `harness.json` differ from the committed version. To try your own change before committing it, use `task --changed-ok <command>`. It checks again after waiting, and without git only `doctor` runs.
- `check` and `verify` point out changed files that may hold check settings (linter, tests, types, `package.json`, CI), so that checks are not loosened unnoticed. They also point out new lines that skip checks (`.skip`, `eslint-disable` and similar), deleted test files, and values shaped like secret keys, without showing the value.
- Agent HQ no longer looks better than it is: a task verified without checks says "No check evidence", a closed review keeps its verdict instead of "Released", and a check during which the source changed does not count as passed.
- Agent HQ separates a permission dialog ("Needs approval") from a member who reported being blocked ("Needs an answer"), and keeps reminding you until that task is closed.
- `doctor` also checks the `full` commands in `harness.json`, and `status` says so when a project has no check commands. The independent review setting now reads "Required (guidance)", because the tools do not enforce it.
- The PM keeps a handover note in `.hc/reports/handoff.md`: what works with evidence, what did not work and why, decisions and next steps. `handoff` can no longer be a task ID, because its report would overwrite the note.
- Changing the prompt of a role now restarts its Claude terminal when you apply the settings.
- QA must show the line, the trigger and the callers it read before reporting a problem, may report none, and has a longer security list.
- When the same mistake comes up twice, the PM proposes a one-line rule for `project.md` and adds it only after you agree.
- Settings in Agent HQ shows usage limits as the share used, like the bottom left.
- Review verdicts are read strictly: only a line that says just "pass" counts as a pass (comments go on the next line), when verdict lines disagree the worst one counts (also in implementation and investigation reports), and a conditional review stays open until you deal with it, like a failed one.
- Reservations made at the same moment wait for each other. Before, two tasks could reserve the same file or exceed the task limit.
- A finished read-only task closes even if someone else changed files meanwhile, and names those files.
- Fewer false notes about skipped checks and secrets: moved lines and renamed test files are not reported, and lines that may have been there before the task say so. More patterns are found (`fdescribe`, `test.fixme`, Stripe, Supabase, npm and GitLab keys).
- `init.mjs` deletes files that left the template only with `--update`. The update stops when task records are unreadable or broken, or when a task starts or a file changes after the plan is shown.
- Changing a setting and changing it back gives the same `team.json` as a new install, so the team starts again.
- In a sandbox, `status` and `doctor` say that the records cannot be read instead of crashing. `status` shows the project check result even with no reservations.
- Agent HQ finds every member whose model or effort differs from the settings, no longer shows a closed task as the current one, and does not count notes in `.hc/tasks` as tasks. It shows the real number of uncommitted files, including those in new folders, and opens new files when the project is a subfolder of the repository.
- When the PM chosen in Settings differs from the one running, Agent HQ shows the steps to switch. Apply does not close the PM.
- When git has no author name and email, Apply says how to set them. Before, only the git error was shown.

## v0.1.0 (2026-12-26)

First public release. It is an early version: commands and settings may still change.

### What is in it

- **Team by role.** A PM, two full-stack engineers, QA and an optional artist. Pick Claude Code, Codex or Antigravity for each role, with model and effort. Add, rename or remove roles, and hand out up to 8 tasks at once.
- **Work that does not collide.** Each task reserves its files. Overlapping tasks are refused and changes outside the reserved files are reported.
- **Evidence before "done".** Code tasks close only after the checks in `.hc/harness.json` pass. After three failed fix requests the task stops.
- **Narrow default permissions.** Codex and Antigravity run sandboxed. Claude members cannot push, delete or change permission files. This is not a complete security boundary.
- **One-command setup.** `init.mjs` installs into a new or existing project, asks before changing anything, commits only the team files and can start the PM. `--update` replaces only files you have not edited.
- **Agent HQ.** An optional control room for the Herdr app: a pixel office, tasks and messages, Git history with diffs, usage limits and team settings.
- **English and Korean** for agent replies, command output and the control room.

### Known limits

- Not tried: a Codex or Antigravity PM on Windows, image work next to development, and a full install on a clean computer.
- On Windows the start-up tests are skipped in the automatic checks, and the latest Agent HQ screens have not been looked at there.
- The PM follows a written procedure. It is not a scheduler that runs on its own.

What was tested, and how: [reference](docs/reference.md#what-has-been-tested).

### Install or update

Install: [README](README.md#install). To update a project, run `git pull` in the template folder, then `node ~/herdr-agent-team/init.mjs <project> --update`. If you use Agent HQ, run its install script again.
