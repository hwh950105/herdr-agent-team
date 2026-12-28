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
