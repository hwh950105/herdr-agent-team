# Agent HQ: control room layout for herdr-agent-team

**English** | [한국어](README.ko.md) · [Back to README](../README.md)

![Agent HQ office with sample data](../docs/images/agent-hq.png)

A custom layout for Herdr Desktop. It seats the team (PM, full-stack 1 and 2, QA, art) in a pixel-art office and moves them with the real state from Herdr Core and the task and report files in `.hc/`. The drawing code (`duck.js`) is adapted from Pixel HQ (bnhan2710/pixel-hq, MIT); see `mods/agent-hq/NOTICE.md`.

## Screen

| Place | Content |
|---|---|
| Top | Team state chips (people per state), one alert, and buttons for the office, dev view, Git history and settings |
| Left | Herdr's own left side (spaces, agents, computer picker, Herdr settings; the `sheet-side` mod), plus usage per AI (share used, `5h` five hours, `wk` weekly). Click it to open Settings |
| Centre | Pixel office (task board, check badge and Git on the wall; PM studio, art atelier, dev and QA island, server room, café lounge) ↔ dev view (tabs, panes) ↔ Git history (commits, diffs, uncommitted files) ↔ settings |
| Right | Things that need you (approval → error → 10 minutes without activity → running over 30 minutes → missing report or failed review), the selected member (model, time in state, current task, open terminal), the last 5 tasks and 5 messages. "Show details" adds the configured model, run time, prompt files, last report and recent usage |

- Click a character to select it. Double-click it, or press "Open terminal" on the right, to open the real terminal in a popup (`terminal.peek`).
- The command palette has `Agent HQ` entries for switching between office and dev view, refreshing tasks and usage, and switching to this layout.
- Layout options in Settings > Look: character animation, task panel on the right.

## Settings

Pick the language at the top. The **screen** language (한국어, English) is saved on this computer only. The **agent reply** language is saved in the project's `.hc/team.json` (`lang`) and also sets the language of script output such as Apply results. It cannot be changed in projects that use an old template. A few error messages from reading project data are still in Korean.

Below that are the remaining usage and reset times per AI. In the table, pick the AI, model and effort for each role and turn roles on or off. "How the team works" at the bottom sets the work mode, tasks at once, check level and independent review. Each choice is saved to `.hc/team.json` at once.

- Models come from `agy models` and the list Codex CLI saves (`~/.codex/models_cache.json`), or you can type one. Claude Code has no list command, so only aliases (`opus`, `sonnet` and so on) are shown. Changing the AI resets model and effort to the default.
- Usage is read every 5 minutes with each CLI's own command (`claude -p "/usage"`, `account/rateLimits/read` of `codex app-server`, `agy usage --json`). No model is called, so no tokens are used. If a CLI is missing or signed out, only that AI shows the reason. Claude prints text for people, so a CLI update may make it unreadable.
- Changes reach the bots only after you press **Apply**. It commits only `.hc/team.json` to the current branch (git hooks do not run) and runs the project's `up --apply` under the PM, which closes and restarts only the bots whose settings changed. The conversations of closed bots are lost.
- Bots that are working or have not reported are left alone and you are told; press again when they finish. Bots that were not running are not started. If permission files differ from the commit, no bot is touched.
- The PM is a terminal you open, so Apply does not touch it. Its settings apply when you start it with `node .hc/up.mjs pm`.

## How state is shown (real data only)

The rules are in section 3 of `CONTRACT.md` (Korean). State comes only from what Herdr reports (`working`, `blocked`, `done`, `idle`), terminal exit codes, and the times and states in `.hc/tasks`, `.hc/reports` and `verified.json`. Herdr does not separate thinking from working, so it is not shown.

Badges separate confirmed evidence from a mere record that checks ran. Use `.hc/task.sh status` to see whether it still holds for the current source. Model and usage are read from the session logs Claude and Codex write; the format is not public, so a CLI update may turn them into "unknown". Usage is the value of the last response, not a total or a bill. On macOS the Dock badge shows how many terminals in all workspaces wait for approval.

**Seats:** the PM is always at the PM studio desk. Others sit at their desk while working, testing, talking, waiting for approval or in error, and go to the lounge when idle or one minute after finishing. A seat that needs approval has a red outline. Messages are flying papers and speech bubbles (task blue, resend orange, review purple, report green, failure red). Without art, the atelier becomes a library.

**On the wall:**

- Task board: waiting, in progress, review (reported but not closed), done (closed in the last 24 hours). Each column shows the latest 2; approval, fail and blocked are red cards.
- Project check badge: green if the last project check passed, red if it failed or timed out, yellow if there is a newer commit or it was interrupted, grey if there is no record. It does not notice uncommitted edits.
- Git: branch, distance from the remote (↑ ahead, ↓ behind), number and list of changed files.

"Toto" in the server room is a decoration and shows no real state (click to rename it).

## Adding or removing roles

Under team setup in Settings, add a role with `+ Developer` or `+ QA`, rename with ✎ and remove with ✕ (`.hc/team.json`). An added role gets a desk in the Dev · QA area. The PM starts the new bot with `.hc/up.sh`; Apply closes the bot of a removed role when it is idle.

Colors, seats and default names for all projects are in `mods/agent-hq/roles.json`. A child terminal named `<prefix>-qa`, for example, takes the QA seat through the role `{"suffix":"-qa"}`. A role with `seat:true` shows an empty seat when it has no terminal. There is no limit on roles; members without a matching role sit in the lounge as `fallback` (guest).

## Install

```bash
herdr-hq/install.sh --switch                                                      # macOS, Linux
powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch  # Windows
```

- It copies only `layouts/agent-hq.json` and `mods/agent-hq/` to `~/.config/herdr-app` (Windows `%USERPROFILE%\.config\herdr-app`). Files with the same name are first moved to `~/herdr-app-backups/agent-hq-<time>/`.
- Because of the name `agent-hq`, updates of Pixel HQ (`pixel-hq`, `company-*`) or Herdr's own layouts do not overwrite it. This mod does not update itself.
- Needs Herdr Desktop 0.1.21+, herdr-core 0.1.23+ and Node.js (for tasks and messages; without it only terminal state is shown).

## Recovery

| Situation | What to do |
|---|---|
| Back to the original layout | `ctrl-shift-l` or `herdr-app do layout.switch --name main` |
| The screen is broken | `ctrl-alt-shift-escape` (Herdr's emergency switch to the main layout) |
| Uninstall | `install.sh --uninstall` or `install.ps1 -Uninstall` (moves the files to the backup folder, deletes nothing) |

## Running all day

- It redraws every 5 seconds only while something depends on time (talking 20s, papers 60s), otherwise every 30 seconds, and stops when the window is hidden.
- `.hc/` is read when the folder watcher signals and every 30 seconds, one read at a time.
- Movement uses Herdr's native `.loop()` and `.transition()`, not script timers. With animation off, everything is still.
- If Herdr Core disconnects, it says so and redraws when the connection is back. It never touches terminals or sessions except when you press Apply.
- The only project file it writes is `.hc/team.json`, when you change a setting. Apply commits only that file.

## Original Pixel HQ

`vendor/pixel-hq/` is kept for reference and is not installed. The original `company-agents` mod edits the global settings of other CLIs and updates itself from GitHub, and its music mod sends telemetry.

## Files

`CONTRACT.md` (data contract, Korean), `layouts/agent-hq.json`, `mods/agent-hq/`, `test/`, `fixtures/model.sample.json` (sample data for screen work), `install.sh`, `install.ps1`, `vendor/pixel-hq/`.
