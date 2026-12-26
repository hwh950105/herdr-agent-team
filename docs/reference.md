# Reference

**English** | [한국어](reference.ko.md) · [Back to README](../README.md)

The detailed rule documents under `.hc/` are in English.

## macOS vs Windows

| | macOS | Windows |
|---|---|---|
| Herdr | **Herdr app** + herdr-core (`hc`) | **Herdr app** + herdr-core (`hc`) |
| Messaging | `hc send` / `hc wait` / `hc read` | same |
| Own address | `$HC_TERMINAL_ID` (e.g. `t2c`) | `$env:HC_TERMINAL_ID` |
| Scripts | `.hc/up.sh`, `.hc/task.sh` (bash) | `.hc\up.ps1`, `.hc\task.ps1` (PowerShell); both call the same `.hc/*.mjs` |
| Layout | bercail (optional) | default |
| Browser QA | ego lite (`ego-browser`) | Playwright |

Both use the same Herdr app and `hc` commands; the message format (`[hc-task]` / `[hc-report]`), roles and rules are identical. Only the script language, layout and browser tool differ.

## Files

| File | Purpose |
|---|---|
| `AGENTS.md` | Project instructions: a managed block pointing agents to the team rules, plus project rules and approval records (section 5) |
| `.hc/AGENTS.md` | Team rules for every agent: roles, ownership, reporting, safety. Managed by the template |
| `CLAUDE.md` | Claude Code notes; its managed block imports `@AGENTS.md`, `@.hc/AGENTS.md` and `@.hc/prompts/pm.md` |
| `.hc/docs/lead.md` | PM procedure: start-up, dispatch/wait/exit codes, `hc` commands, image tasks |
| `.hc/docs/permissions.md` | Permissions, sandboxes and bypass approval per AI |
| `.hc/docs/scope.md` | Scope reservation/check/verify/fix-retry details (read by the PM only when using those commands) |
| `.hc/docs/maintenance.md` | Maintenance procedure for changing or adding features in an existing codebase: branch, survey, baseline, regression (read by the PM) |
| `~/.config/hc-agents/agy-settings.mac.json`, `%APPDATA%\hc-agents\agy-settings.win.json` | (Optional, outside the project) your own wider agy allow list; the launchers announce and use it instead of the default. Kept outside the project so sandboxed agents cannot edit it |
| `.hc/docs/browser-qa.md` | Browser QA rules; the task scripts add a read-this-first line to tasks marked `브라우저: 필요` |
| `.hc/up.mjs` | Starts or checks the team terminals; `up pm` starts the PM in the current terminal with the configured AI. Call it through `up.sh` (macOS) or `up.ps1` (Windows) |
| `.hc/hc.mjs` | `hc` helpers shared by `up.mjs` and `task.mjs` (not run directly) |
| `.hc/agy-settings.*.json`, `.hc/claude-*-settings.json` | Per-session allow list for Antigravity (report messaging only by default) and deny lists for Claude full-stack/QA terminals |
| `.hc/task.mjs` (`task.sh`, `task.ps1`) | Send a task, wait for it, and verify the report file; re-prompt the agent if it stopped without reporting |
| `.hc/prompts/` | Role prompts (`pm`, `dev`, `qa`, `art`), investigation mode (`investigator`) and the project description `project.md`; the task scripts tell each agent to read its own file first |
| `.hc/tasks/` | Sent task texts and wait state (git-ignored). Reservation and verification records live outside the project in `~/.local/state/hc-agents/` (Windows `%LOCALAPPDATA%\hc-agents\`) |
| `.hc/scope.mjs`, `.hc/scope.test.mjs` | Shared Node 18+ ownership reservations, change checks, retry limits, verified records and mock tests; no external packages |
| `.hc/harness.mjs`, `.hc/harness.example.json` | Runs the project's check commands and judges the evidence. Copy the example to `.hc/harness.json` and `verify` requires a passing run |
| `.hc/team.json`, `.hc/team.mjs` | Team settings: on/off, AI, model and effort per role; mode (solo/auto/parallel), concurrent delegation limit, verification level, independent review, language |
| `.hc/messages.mjs` | English text of the script output, and the task and report fields in both languages |
| `.hc/task.test.mjs` | Regression tests for `task.mjs` send/wait/report checks and agy log summary, using a mock `hc` |
| `~/.config/hc-agents/<codex\|agy>-bypass.txt` | (Optional, outside the project) absolute paths of projects where you approved bypass mode. Created by you, never by an agent |
| `.hc/reports/`, `.hc/qa/` | Agent reports and browser evidence (git-ignored) |
| `.hc/art/` | Default generated-image output (git-ignored) |
| `init.mjs` | Installs the files into a project and updates them with `--update`. Tests: `init.test.mjs` |
| `.github/workflows/test.yml` | GitHub Actions: runs the full check on macOS and Windows |
| `docs/windows-setup-issues.md` | Windows setup log, issues and fixes (Korean) |
| `docs/automation-validation.md` | Actual, mock and unexecuted automation checks (Korean) |
| `docs/public-readiness.md` | Public-repository audit, permission changes and remaining limitations (Korean) |
| `LICENSE` | MIT license for this repository's code and documentation |

## Task dispatch and verification

Small tasks can be handled by the PM alone; independent write ranges can run in parallel. With Node 18+, the task scripts reserve and compare write ranges before dispatch. `wait` means a report arrived; after reviewing files, the PM uses `check`, `test` (runs the commands in `.hc/harness.json`) and `verify`. Corrections use `--fix-of` with at most three follow-ups per task family. See the [dispatch procedure](../.hc/docs/lead.md) for path syntax and limitations. One PM must issue reservations sequentially: the shared-folder checker cannot identify who made a change or safely arbitrate concurrent reservation calls.

## Permissions

| AI | Default |
|---|---|
| Codex | Sandboxed (`-s workspace-write -a never`, network on, herdr-core socket folder writable) |
| Claude (full-stack, QA) | Auto mode plus a deny list (commit, push, delete, permission files and so on). No OS sandbox |
| Antigravity | Sandboxed; only `hc send` is pre-approved, other commands may prompt |

**Bypass mode** is used only when you have written the project's absolute path into a file **outside** the project: `codex-bypass.txt` or `agy-bypass.txt` in `~/.config/hc-agents/` (macOS) or `%APPDATA%\hc-agents\` (Windows). Files inside the project do not count because agents can edit them; the old `CODEX_MODE`/`AGY_MODE` lines in `.hc/local.env` are ignored with a warning. In bypass mode the team rules are promises, not enforced limits. Allow and deny lists are not a security boundary by themselves. Details: [permissions](../.hc/docs/permissions.md) (Korean).

Keep API keys, authentication files, `.env`, browser profiles and sensitive logs out of Git. `.gitignore` preserves `.env.example`/`.env.sample`/`.env.template` for placeholders only; it does not remove previously tracked files or history. Review `git status` and staged diffs before publishing. The [public-readiness audit](public-readiness.md) records what was checked and what remains outside its scope.

## Layout

On Herdr.app you can use the community layout **bercail** (by simoncrypta): copy its install prompt from <https://herdr.dev/layouts>, paste it to an agent inside Herdr, then pick it with `ctrl-shift-l`. On Windows the Herdr app keeps its default layout. The layout does not affect collaboration. The **Agent HQ** control room in this repository works on both OSes; see [herdr-hq/README.md](../herdr-hq/README.md) (Korean).

## What has been tested

- **Automated:** GitHub Actions runs the full check on macOS and Windows. `hc` and the AI CLIs are faked, so this does not prove the real app connection. On Windows the launcher tests are skipped, because their fake `hc` is a bash script.
- **Real use on macOS (2026-12):** Claude, Codex and Antigravity members exchanged tasks and reports, and Agent HQ was in daily use.
- **Real use on Windows (2026-12):** the maintainer tried the current role structure and reported no problems. There is no step-by-step record, and later Agent HQ screens were not checked there.
- **AI combinations (macOS, 2026-12-26):** two small English projects ran the whole flow, from the PM starting the team to an implementation task, an independent review, the full project checks and a commit. Every task and report file was in English.

  | PM | Full-stack | QA | Result | People had to |
  |---|---|---|---|---|
  | Codex | Claude | Antigravity | passed | answer one folder-trust dialog per AI, and approve 3 git commands of the PM (branch, 2 commits) |
  | Antigravity | Codex | Claude | passed | answer one folder-trust dialog per AI |

  Each combination was run once, on one small task. An Antigravity PM runs most `.hc/` commands twice (refused in the sandbox, then outside it), so it is slower.
- **Not checked yet:** a Codex or Antigravity PM on Windows, image work running next to development, and a full install on a clean computer.

The records below are from the earlier structure (2026-11), where each role was tied to one AI.

- `.hc/up.sh` (macOS) was tested against a fake `hc` and in real Herdr.app runs (agent start-up, `hc` reports, ego lite browser checks).
- `.hc/up.ps1` and `.hc/task.ps1` (Windows) were run on Windows 11 + PowerShell 5.1 + the Herdr app: start-up, a Codex backend task, an Antigravity UI task with Playwright checks, and report files plus `hc send` reports. Notes and fixes are in [`docs/windows-setup-issues.md`](windows-setup-issues.md) (Korean). On Windows `HC_TERMINAL_SOCKET` is a named pipe.
- Blocked-state handling was checked in the Todo project ([record](windows-setup-issues.md)). Windows Codex whose effective policy is `workspace-write` is denied access to the named pipe, so its `hc send` report fails and `wait` detects completion from the report file (2026-11-22). On Windows the plain agy `ask` rules do not match PowerShell commands, so they now use start-anchored regexes, which raised approval prompts in a test terminal (`.hc/docs/lead.md` section 5). The [automation validation record](automation-validation.md) separates actual, mock and unexecuted checks: 27 core tests, 43 backend tests and two browser viewports passed in the recorded Windows environment. These are environment-specific results, not a cross-version guarantee.
- The task automation was also run on real macOS with Codex (2026-11-22): scope reservation, `check` (out-of-scope change = 7), `verify`, overlap refusal (6) and the 3-retry fix limit. Image-generation concurrency has not been tested. Earlier browser runs used an expanded allow list; unattended browser execution with the new restricted defaults has not been validated and may require approval.

## Direction

The long-term goal is a reusable open-source development-team template for Windows and macOS. Keep project-specific stack and contracts in `.hc/prompts/project.md` and roles in `.hc/team.json`; preserve the `.hc/` structure and `[hc-task]`/`[hc-report]` protocol.

- **Implemented:** role-based dispatch, report recovery, ownership checks, task-family retry limits and separate verification records. The PM follows the documented procedure; this is not an always-running autonomous scheduler.
- **Developing and validating:** cross-version setup, current macOS task execution, permission choices and reproducible integration checks.
- **Long-term direction:** improve role-based selective delegation, feedback/retries, integration validation, file ownership and image/development concurrency. These are development goals, not a claim that every scenario is complete or reliable today.
