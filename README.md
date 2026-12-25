# Herdr Agent Team: Claude · Codex · Antigravity multi-agent setup

**English** | [한국어](README.ko.md)

![Agent HQ pixel office with sample data: night window, task board and Git panel on the wall, PM studio, library, dev and QA island, server room, café lounge](docs/images/agent-hq.png)

*Agent HQ, the optional control-room layout for the Herdr app ([herdr-hq/](herdr-hq/README.md)). Bots move between rooms from real agent states.*

> **Work in Progress · 개발 진행 중**
>
> This public project is under active development and is not a stable release. Some workflows have been tested on real Windows and macOS machines; other automation is still being implemented or validated. Behaviour can vary with your environment and tool versions. Review permission settings and launch/task scripts before using it on a real project. See [verification scope](#what-has-been-verified) for tested and untested features.

A shared project-folder template in which several AI agents work as **a PM, two full-stack engineers and a QA reviewer** inside [Herdr](https://herdr.dev). The PM starts the others in neighbouring terminals and exchanges work with them through a fixed message format. Each role can run on Claude Code, Codex or Antigravity (`agy`), with its own model and reasoning effort. Nothing depends on the project name, so place it into any project. Works on **macOS and Windows**.

```
User ──▶ PM (design + schema, auth, shared types, integration)
           ├─ [hc-task] ─▶ Full-stack 1 (<prefix>-dev1)  UI, APIs and tests in the assigned files
           ├─ [hc-task] ─▶ Full-stack 2 (<prefix>-dev2)  same
           ├─ [hc-task] ─▶ QA           (<prefix>-qa)    independent verification and code review
           └─ [hc-task] ─▶ Art          (<prefix>-art)   images, only when needed
               ◀─ [hc-report] ─┘
```

## Roles

| Role | Default AI | Choices | Does |
|---|---|---|---|
| **PM** | Claude | Claude, Codex, Antigravity | Design, task split, integration, final check. Writes DB schema, auth, shared types and API contracts. This is the terminal you open |
| **Full-stack 1** | Codex | same | UI, APIs, tests and refactors in the assigned files; not fixed to front end or back end |
| **Full-stack 2** | Claude | same | same |
| **QA** | Claude | same | Independent verification, review and verdict. Best on a different AI from the implementer |
| **Art** | off (Codex) | Codex, Antigravity | Image generation; the PM starts it when needed |

Roles are stored in `.hc/team.json`. Change them in the **에이전트 설정** (agent settings) tab of Agent HQ or with commands. Commit the change, then close and restart that terminal to apply it.

```bash
.hc/task.sh team                               # show settings
.hc/task.sh team set roles.dev2.ai codex       # run full-stack 2 on Codex (resets its model and effort)
.hc/task.sh team set roles.dev2.effort high    # reasoning effort
.hc/task.sh team set roles.dev2.model <id>     # model ("default" = CLI default)
.hc/task.sh team set roles.qa.on false         # turn a role off
```

Shared rules (roles, ownership, reporting, safety) live in [`.hc/AGENTS.md`](.hc/AGENTS.md); the PM procedure is in [`.hc/docs/lead.md`](.hc/docs/lead.md), per-AI permissions in [`.hc/docs/permissions.md`](.hc/docs/permissions.md) and browser QA rules in [`.hc/docs/browser-qa.md`](.hc/docs/browser-qa.md) (all in Korean).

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
| `.hc/team.json`, `.hc/team.mjs` | Team settings: on/off, AI, model and effort per role; mode (solo/auto/parallel), concurrent delegation limit, verification level, independent review |
| `.hc/task.test.mjs` | Regression tests for `task.mjs` send/wait/report checks and agy log summary, using a mock `hc` |
| `~/.config/hc-agents/<codex\|agy>-bypass.txt` | (Optional, outside the project) absolute paths of projects where you approved bypass mode. Created by you, never by an agent |
| `.hc/reports/`, `.hc/qa/` | Agent reports and browser evidence (git-ignored) |
| `.hc/art/` | Default generated-image output (git-ignored) |
| `docs/windows-setup-issues.md` | Windows setup log, issues and fixes (Korean) |
| `docs/automation-validation.md` | Actual, mock and unexecuted automation checks (Korean) |
| `docs/public-readiness.md` | Public-repository audit, permission changes and remaining limitations (Korean) |
| `LICENSE` | MIT license for this repository's code and documentation |

## Quick setup: bring it into a project

This repository is a **template you pull in when a project starts**. Clone it once, then place the collaboration files into each project with one command. Requires Node 18+ and Git.

```bash
# 1) Get the template (once per machine; update later with git pull)
git clone https://github.com/hwh950105/herdr-agent-team.git ~/herdr-agent-team

# 2) Place it into a project (new or existing). --dry-run shows what would change
node ~/herdr-agent-team/init.mjs ~/work/my-app --dry-run
node ~/herdr-agent-team/init.mjs ~/work/my-app
```

On Windows PowerShell use `$HOME` instead of `~`: `node $HOME\herdr-agent-team\init.mjs C:\work\my-app`

- It places `AGENTS.md`, `CLAUDE.md`, `.hc/` (launch/task scripts for both OSes, scope checks, permission defaults, procedure docs) and the QA procedure (`.claude/skills/hc-qa-review/`). `.gitignore` is created from the template, or only the missing run-record/local-settings lines are appended.
- An existing `AGENTS.md` or `CLAUDE.md` keeps its content; only a marked block that loads the team rules is appended. Check commands found in `package.json`, `go.mod`, `Cargo.toml` or pytest config are written to `.hc/harness.json` when it does not exist.
- In a terminal it lists the changes and asks first (`--yes` skips the question), then reports whether the project is ready.
- **Other existing files are never overwritten**; differing files are reported as skipped. Re-running is safe. Run records, `.hc/local.env`, `herdr-hq/` and this README are not copied.

To update a project later, run `git pull` in the template clone, then `node ~/herdr-agent-team/init.mjs ~/work/my-app --update` (add `--dry-run` to preview). It replaces only template files you have not edited, meaning files identical to some version in the template's Git history, so use a real clone rather than a zip. If you edited a core script (`.hc/*.mjs`, `.sh`, `.ps1`), nothing is updated and your changes are shown, because a mix of old and new scripts breaks; to accept the new version, commit, delete that file and run the update again. Other edited files are kept and reported, and unedited files dropped from the template are deleted. `project.md`, `team.json`, `harness.json` and everything outside the managed blocks stay as they are; one exception is an old-format `AGENTS.md` with unedited sections 1-4, which is converted and keeps its section 5. It refuses to run while tasks are open (finished read-only tasks do not count).

If one of the AIs is not installed or unavailable, give its role to another AI or turn the role off ([Roles](#roles)). An AI that no role uses does not need to be installed.

Then: check `.hc/harness.json`, commit everything (run `git init` first if needed; the launchers compare against this commit and refuse uncommitted script or settings changes), open the folder in the Herdr app, run `node .hc/up.mjs pm` (same on both OSes) in an in-app terminal, ask the PM to read the project, fill in `.hc/prompts/project.md` and commit it, then ask it to start the agent team. Approve first-run trust, hook and permission dialogs yourself. `up pm` uses the AI, model and effort from the settings; if the PM is Claude (the default), starting `claude` directly also works but ignores the configured model and skips the permission-file check. Optional: install the Agent HQ control-room layout once from the template folder with `herdr-hq/install.sh --switch` (macOS) or `powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch` (Windows).

## Quick start

Install the Herdr app, open **a terminal inside the Herdr app** in this folder, start `claude`, and paste:

```text
Follow "Agent setup procedure" in README.ko.md for the current OS, step by step, to set up this folder's multi-agent environment.
Run each check first and skip steps that already pass. Ask me before any step marked "사용자 확인" (user confirmation).
When done, summarise each step as done / skipped / needs user action in a table.
```

Installing Herdr and logging in to Claude Code, Codex and `agy` must be done by a person.

### First-run checklist

| Step | Action |
|---|---|
| 1. Check prerequisites | Check Git, Node (`node --version`), your shell and each CLI version. Scope checks require Node 18+; prefer a supported LTS and check each tool's own requirements. The scripts run on Node (called from Bash on macOS, PowerShell on Windows) |
| 2. Install Herdr | Use the [official Herdr app](https://herdr.dev/), then check `hc --version` inside an app terminal |
| 3. Install agents and sign in | Follow the official [Claude Code](https://code.claude.com/docs/en/setup), [Codex CLI](https://developers.openai.com/codex/cli/) and [Antigravity](https://antigravity.google/download) instructions. Check `claude --version`, `codex --version`, `agy --version`; complete login yourself. If PowerShell blocks npm/Codex scripts, use `npm.cmd`/`codex.cmd` |
| 4. Configure your project | Place the files with `node <template>/init.mjs <project>` ([Quick setup](#quick-setup-bring-it-into-a-project)). Do not copy `.git`, local settings, agent credentials, reports or browser sessions from an existing workspace. Keep your project manifests; fill in `.hc/prompts/project.md` with stack, contracts and test commands |
| 5. Start agents | Start the PM (Claude by default) inside a Herdr terminal in the project folder. It runs the launcher when delegation is needed; small tasks can stay with the PM |
| 6. Check messaging and permissions | Follow the [dispatch procedure](.hc/docs/lead.md). Start with a read-only task using `담당 파일: 없음`, then check its report and terminal state. Handle trust, login and permission dialogs yourself; keep sandbox defaults |
| 7. Run a small check | Run `node --test .hc/scope.test.mjs .hc/task.test.mjs` (the second file mocks `hc` for the macOS task script) and record pass/fail/skip. Then try a small task with explicit write paths and a test command. Browser checks require the OS-specific tool and may request approval |
| 8. Begin project work | Establish shared contracts first, delegate independent file ranges, inspect real changes and test results, then record verification. Never treat `wait` success alone as feature completion |

Detailed OS check/fix tables remain in [README.ko.md](README.ko.md#에이전트용-셋팅-절차); they are not duplicated here. Install commands below are examples: inspect downloaded scripts and follow the current official instructions. Do not assume a setup tested on one machine works on every version.

### Install summary

**macOS**
```bash
curl -fsSL https://releases.herdr.dev/app/install.sh | sh   # Herdr.app (+ herdr-core)
npm i -g @openai/codex@latest
# Antigravity app → register the agy CLI; ego lite app → ego-browser CLI
```
Do not use the old standalone `herdr` CLI/TUI on either OS; it talks to a different server than the Herdr app.

**Windows (PowerShell)**
```powershell
powershell -c "irm https://releases.herdr.dev/app/install.ps1 | iex"   # Herdr app (+ herdr-core)
winget install OpenJS.NodeJS.LTS
npm.cmd i -g @openai/codex@latest
# Antigravity app → register the agy CLI
npm.cmd i -D playwright
npx.cmd playwright install chromium                           # in the project
```

Then start the agents (the PM does this itself when needed):

```bash
.hc/up.sh                                                            # macOS
powershell -NoProfile -ExecutionPolicy Bypass -File .hc\up.ps1       # Windows
```

**First run usually exits 1 — this is expected.** The launcher stops while a person must answer a dialog:

| Message / screen | What to do |
|---|---|
| Folder trust dialog, or Codex `Hooks need review` | Choose it yourself in that terminal, then run the launcher again |
| Codex `Update Model Permissions` | Pick a sandboxed option. Choosing **Full Access** turns the session into bypass mode; the launcher warns and stops |
| `agy` shows `blocked` right after start | Wait a few seconds and run the launcher again if no dialog is visible |
| Anything else | `hc read <name> --lines 60` and read the screen before retrying |

## Layout (macOS: bercail, Windows: default)

On Herdr.app you can use the community layout **bercail** (by simoncrypta): copy its install prompt from <https://herdr.dev/layouts>, paste it to an agent inside Herdr, then pick it with `ctrl-shift-l`. On Windows the Herdr app keeps its default layout. The layout does not affect collaboration. The **Agent HQ** control room in this repository works on both OSes; see [herdr-hq/README.md](herdr-hq/README.md) (Korean).

## ⚠️ Permission modes

| AI | Default |
|---|---|
| Codex | Sandboxed (`-s workspace-write -a never`, network on, herdr-core socket folder writable) |
| Claude (full-stack, QA) | Auto mode plus a deny list (commit, push, delete, permission files and so on). No OS sandbox |
| Antigravity | Sandboxed; only `hc send` is pre-approved, other commands may prompt |

**Bypass mode** is used only when you have written the project's absolute path into a file **outside** the project: `codex-bypass.txt` or `agy-bypass.txt` in `~/.config/hc-agents/` (macOS) or `%APPDATA%\hc-agents\` (Windows). Files inside the project do not count because agents can edit them; the old `CODEX_MODE`/`AGY_MODE` lines in `.hc/local.env` are ignored with a warning. In bypass mode the team rules are promises, not enforced limits. Allow and deny lists are not a security boundary by themselves. Details: [permissions](.hc/docs/permissions.md) (Korean).

Keep API keys, authentication files, `.env`, browser profiles and sensitive logs out of Git. `.gitignore` preserves `.env.example`/`.env.sample`/`.env.template` for placeholders only; it does not remove previously tracked files or history. Review `git status` and staged diffs before publishing. The [public-readiness audit](docs/public-readiness.md) records what was checked and what remains outside its scope.

## What has been verified

- 2026-12-24, new role structure, macOS only: started full-stack 2 (Claude) and QA (Claude), ran a task with a report, and displayed the agent settings tab. **Not yet checked: Windows with the new structure, a Codex or Antigravity PM, and Antigravity team members.** The records below are from the earlier structure, where each role was tied to one AI.
- `.hc/up.sh` (macOS) was tested against a fake `hc` and in real Herdr.app runs (agent start-up, `hc` reports, ego lite browser checks).
- `.hc/up.ps1` and `.hc/task.ps1` (Windows) were run on Windows 11 + PowerShell 5.1 + the Herdr app: start-up, a Codex backend task, an Antigravity UI task with Playwright checks, and report files plus `hc send` reports. Notes and fixes are in [`docs/windows-setup-issues.md`](docs/windows-setup-issues.md) (Korean). On Windows `HC_TERMINAL_SOCKET` is a named pipe.
- Blocked-state handling was checked in the Todo project ([record](docs/windows-setup-issues.md)). Windows Codex whose effective policy is `workspace-write` is denied access to the named pipe, so its `hc send` report fails and `wait` detects completion from the report file (2026-11-22). On Windows the plain agy `ask` rules do not match PowerShell commands, so they now use start-anchored regexes, which raised approval prompts in a test terminal (`.hc/docs/lead.md` section 5). The [automation validation record](docs/automation-validation.md) separates actual, mock and unexecuted checks: 27 core tests, 43 backend tests and two browser viewports passed in the recorded Windows environment. These are environment-specific results, not a cross-version guarantee.
- The task automation was also run on real macOS with Codex (2026-11-22): scope reservation, `check` (out-of-scope change = 7), `verify`, overlap refusal (6) and the 3-retry fix limit. Image-generation concurrency has not been tested. Earlier browser runs used an expanded allow list; unattended browser execution with the new restricted defaults has not been validated and may require approval.

## Task dispatch and verification

Small tasks can be handled by the PM alone; independent write ranges can run in parallel. With Node 18+, the task scripts reserve and compare write ranges before dispatch. `wait` means a report arrived; after reviewing files, the PM uses `check`, `test` (runs the commands in `.hc/harness.json`) and `verify`. Corrections use `--fix-of` with at most three follow-ups per task family. See the [dispatch procedure](.hc/docs/lead.md) for path syntax and limitations. One PM must issue reservations sequentially: the shared-folder checker cannot identify who made a change or safely arbitrate concurrent reservation calls.

## Template direction

The long-term goal is a reusable open-source development-team template for Windows and macOS. Keep project-specific stack and contracts in `.hc/prompts/project.md` and roles in `.hc/team.json`; preserve the `.hc/` structure and `[hc-task]`/`[hc-report]` protocol.

- **Implemented:** role-based dispatch, report recovery, ownership checks, task-family retry limits and separate verification records. The PM follows the documented procedure; this is not an always-running autonomous scheduler.
- **Developing and validating:** cross-version setup, current macOS task execution, permission choices and reproducible integration checks.
- **Long-term direction:** improve role-based selective delegation, feedback/retries, integration validation, file ownership and image/development concurrency. These are development goals, not a claim that every scenario is complete or reliable today.

## License and external tools

This repository's code and documentation use the [MIT License](LICENSE). Herdr, Claude Code, Codex, Antigravity, ego lite and other external tools retain their own licenses and service terms; this repository does not redistribute them. The optional bercail layout is credited above and is not bundled. Check provenance and license compatibility before contributing external code or assets.
