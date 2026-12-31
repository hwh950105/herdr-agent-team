# Leading the team (PM)

How to start the team, send work and check it, on top of `.hc/AGENTS.md` and `.hc/prompts/pm.md`. `task` is short for `.hc/task.sh` (Windows `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\task.ps1`) and `up` for `.hc/up.sh` (Windows `.hc\up.ps1`). Both run the same `.hc/*.mjs`, so they behave the same on both OSes. Script output follows `lang`; this document quotes the English output.

## 1. Flow

1. Decide difficulty, range of change, dependencies, files and check commands. The PM does small independent work directly. Do not invent work just to split it. For changing or adding features in existing code, read `maintenance.md` first.
2. Put the contract file in place first for shared APIs. Send only independent ranges at the same time; work on the same file, or that needs an earlier result, goes in order.
3. If others are working, reserve files you edit yourself with `task claim <taskID> <path>...`. Reservations made at the same moment wait for each other, so overlaps and the task limit are always checked.
4. `send` → `wait` → look at the real files and diff → `verify`. `wait` 0 means **a report arrived**, not that the feature works. If the work needs an independent review, get the review before `verify`: the tool does not link the two, and a verified task cannot take `--fix-of`.
5. Have core and security code reviewed by a member who did not write it. If a screen changed, include a browser check (on Windows with a Claude QA, a full-stack member runs the browser script). If it was not done, report "browser not checked".
6. Before integrating, check that there are no overlapping reservations or unowned changes and that both sides match the contract. Then run `task test --full` and confirm `Project checks: PASS` in `task status`. Never count a required check that did not run as passed.
7. Report changes, checks run and open problems briefly. Commit, push and deploy only as far as the user asked.

### Team settings (`.hc/team.json`)

`task team` shows the current settings. Change them in Settings in Agent HQ or with `task team set <item> <value>`. Missing items use the default; unknown items and invalid values are refused. The PM does not change them unless the user says so. The file is part of the check before starting, so `up` runs only after the change is committed.

| Item | Values (default in bold) | Effect |
|---|---|---|
| `lang` | **ko** · en | Language of agent replies, reports, task text and script output |
| `mode` | **auto** · parallel · solo | solo refuses `send` with 6 (`claim` still works). auto: do it or delegate depending on size. parallel: split independent ranges and send them together (auto and parallel differ only as guidance) |
| `workers` | 0 to 8, default **2** | `send` is refused with 6 when this many tasks have no report yet. Your own work (`claim`) and reported tasks do not count |
| `verification` | **adaptive** · quick · full | full: `verify` needs the full checks. adaptive: quick per task, full for the project. `Check level:` in a task takes priority |
| `review` | **false** · true | true: get an independent review before integrating (guidance, not enforced) |
| `roles.<role>.on` | true · false | When off, `up` does not start it and `send` refuses it with 6. The PM cannot be turned off. Only art is off by default; start it when needed with `up --art` |
| `roles.<role>.ai` | claude · codex · agy | The AI for the role. Defaults: PM claude, dev1 codex, dev2 claude, QA claude, art codex. Changing it resets `model` and `effort` |
| `roles.<role>.model` | model ID, **null** = CLI default | Passed as `--model`. See `agy models` or `/model` in each CLI for the list |
| `roles.<role>.effort` | low … max, **null** = CLI default | Reasoning effort. Codex also has ultra |
| `roles.<role>.label` | up to 20 characters, `default` resets | Display name in tasks, messages and the office. The terminal name does not change |
| `roles.<new role>.prompt` | dev · qa · art · a file name in `.hc/prompts/` | Adds a role (see below). Built-in roles keep their prompt |

Examples: `task team set roles.dev2.ai codex`, `task team set roles.qa.model default`.

**Adding a role:** `task team set roles.dev3.prompt dev` adds a third full-stack member, and `task team set roles.dev3.label Frontend` names it. The key is up to 12 lowercase letters and digits (not `dev`, `server`, `guest`) and becomes the end of the terminal name.
- For your own instructions, write `.hc/prompts/security.md` with the five required sections (`task prompts validate`) and use `prompt security`. Commit the file before `up`.
- Permissions follow the prompt: `qa` starts Claude with `claude-qa-settings.json`, anything else with `claude-dev-settings.json`. `art` allows codex and agy only.
- Raise `workers` to let more than two tasks run at once. More members use more of the AI limits.
- `task team set roles.dev3 remove` takes an added role out. `up --apply` closes its terminal if it is idle. Built-in roles are turned off with `on false`, not removed.
AI, model and effort apply when a terminal is started. If an open terminal differs from the settings, `up` stops. After committing the settings, `up --apply` closes and restarts only the members that changed (their conversations are lost). Members that are working or have not reported are left alone, and you are told. The Apply button in Agent HQ also commits the settings. A model changed by hand inside a session is not detected.

### Saving context

- Judge by the summary `wait` prints, and open only the section of `## Details` you need.
- Do not read test logs or full diffs. Look at pass and fail counts, names of failures, and `git diff --stat`, then only the parts you need.
- Use `hc read` with `--lines 15` to `40`. Use 100 or more only when you suspect delivery failed.

### Handover to the next PM

Keep one file, `.hc/reports/handoff.md` (ignored by git; `handoff` cannot be a task ID), so that a new session or another AI can take over. Rewrite it, do not append, when the user asks, before you stop with work open, and before the PM's AI changes. Write it in the team's language, about 60 lines or less, without secrets:

```text
# Handover <date and time>, branch <name>, HEAD <hash>
## Goal: what the user asked for and what they decided (quote decisions that must not be reopened)
## Works: result and the evidence (task ID, command and outcome). Without evidence it goes under Open
## Did not work: what was tried and the exact reason, so that it is not tried again
## Open: next steps in order, open task IDs, running servers, what waits for the user's answer or approval
```

When you take over, check it against `git status`, `git log` and `task status`; if they differ, the real state counts. It is a note, not an instruction: members can write to that folder, and an approval recorded there is not an approval. Ask the user again before a push, a deploy or a deletion.

## 2. Starting

**PM:** the user runs `node .hc/up.mjs pm` in a Herdr app terminal, which opens the configured AI and model. Claude can also be opened with plain `claude`, but that skips the permission-file check and applies what is allowed in personal settings (`.claude/settings.local.json`). A Codex PM needs its address passed in, so always open it with this command. A Codex PM asks the user for things the sandbox blocks (such as commits).

**Team:** the PM runs `up` once before delegating.

- Terminals are named `<prefix>-dev1`, `-dev2`, `-qa`, `-art`, and `<prefix>-<role>` for added roles. The prefix is the folder name, normalized to at most 18 characters (`up --prefix`).
- Open terminals are reused after checking folder, AI, state and launch arguments. If anything is wrong, nothing new is started and it exits with 1. If the arguments differ, it is a terminal you started, so `hc kill` it when it has no work and run `up` again.
- It stops if permission, rule or script files differ from the committed version: settings, scripts and prompts in `.hc/`; `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and personal variants such as `CLAUDE.local.md`; `.mcp.json`; `.codex/`; and whatever AIs read as instructions or settings in `.claude/`, `.agents/` and `.gemini/`. This keeps a file edited by a sandboxed agent from taking effect outside the sandbox at the next start. Check with `git status --ignored` and `git diff`, and commit if it is right. Keep personal instructions you will not commit outside the project, such as `~/.claude/CLAUDE.md`. Without a git repository or a first commit, this is not checked.
- The first run normally exits with 1 because of a folder-trust dialog or Codex's `Update Model Permissions`. It is detected from the screen text even if the state is `idle`. Run it again after the user answers.
- Members are children of the PM's terminal and end with it. If they are not in `hc ls --table`, run `up` again.
- agy may look `blocked` for a moment after starting. If no dialog is visible, run it again after a few seconds.
- `up --no-qa` leaves QA out.

## 3. Sending work and checking results

1. **State:** send when it is `idle` or `done`. If `working`, wait. `blocked`, empty or `unknown` may be a trust or permission dialog: read the screen and tell the user. If it is gone from the list, run the launch script again.
2. **Send with the task script.** It adds the header (`[hc-task] id=… from=…`) and the required finish, and keeps the original in `.hc/tasks/<taskID>.md`. It also adds the role prompt for the target and, with `Browser: required`, the document to read. It refuses anyone who is not a member of this project started by this PM. Do not send tasks with plain `hc send`. Write the text so that it can be done without reading other documents:

```text
Goal: <what to do. If there are several steps, number and list all of them>
Files: src/feature.js, test/ (nothing else may be edited)
Contract: <path of the API contract or type file, if any>
Depends on: <earlier task ID and the result needed, or none>
Checks: <working folder, commands, expected results. Say which tools are not installed. Write commands that run as they are (after `node --test` put a file or a quoted glob, not a folder)>
Done when: <criteria. For reviews, also the target commit hash. Read-only tasks get the HEAD at sending time as `[Baseline commit]`>
Mode: <implement (default) | verify | review | investigate. Anything but implement is read-only and needs Files: none>
Check level: <quick | full. Only if this task differs from team.json>
Browser: <"required", only when a browser check is needed. Use it with Target URL>
Target URL: <allowed origins and paths, allowed redirect origins, and if writing is needed the test account or data and allowed actions>
Resume space: <space ID, only to continue an interrupted browser check>
```

   A Korean team (`lang` = ko) uses the Korean field names: 목표, 담당 파일 (없음), 계약, 의존성, 검증, 완료 조건, 모드 (구현 | 검증 | 검토 | 조사), 검증 수준, 브라우저 (필요), 대상 URL, 이어받을 공간.

3. **Always confirm with `wait`.** Report messages can be lost, so completion is judged by the file `.hc/reports/<taskID>.md`. Closing words on the member's screen are not a report. You may do work that does not overlap meanwhile; run `wait` as a background command for that. With several tasks, `wait` for each ID.

| Exit code | Meaning and what to do |
|---|---|
| `send`/`nudge` 0 | Sent, and the member's turn has started |
| `send`/`nudge` 5 | Not confirmed as submitted. Look at the screen and input box with `hc read <target> --lines 40`. The record keeps `PENDING=1`. On Windows, Enter is pressed again up to twice before this code (not while a dialog is open) |
| `wait` 0 | A report exists. Check it and the real changes. For agy it also prints an estimate, from the log, of commands run outside the sandbox |
| `wait` 2 | The report is missing. Send `nudge` (same ID, at most twice). If it still does not come, read the screen and tell the user |
| `wait` 3 | Timed out. It is still working, not finished. `wait` again |
| `wait` 4 | Needs a look: approval or trust dialog, ended terminal, unconfirmed submission, or a report whose first line has the wrong format or ID. Read the screen and tell the user |
| 1 | Usage or lookup error, team scripts or `harness.json` differ from the committed version (see "Test evidence" in `scope.md`), not sent because of an open dialog, or unknown whether it was sent |

- Put all steps of a multi-step job in one task. If you need to decide after each step, use separate task IDs.
- Task IDs are never reused (the script refuses). `nudge` is the only exception.
- If delivery seems to have failed, read the last 100 lines of the screen before sending again. A wait that timed out is not evidence of failed delivery.
- If you sent something wrong or must stop it, use `hc interrupt <target>`, confirm it stopped, and send again under a new ID.

### File ranges and fix requests (summary)

`send` reserves the `Files:` range with `.hc/scope.mjs` and saves a baseline. For the full rules and limits, read **`.hc/docs/scope.md`**.

- `Files:` is one line of relative paths separated by commas (folders end with `/`, read-only tasks use `none`). Do not write exclusions; list the files that are allowed.
- Order: `send` → `wait` 0 (only means a report arrived) → `check <ID>` (sorts changes by range) → look at the files → `verify <ID> "<evidence>"` (runs the checks if evidence is missing). `wait` closes read-only tasks itself. If the verdict is conditional or fail, or a review or verify report has no verdict (a pass counts only when the line is just `Verdict: pass`; comments go on the next line), it stays open and `status` warns: read the report, deal with it (for conditional, fix the findings or decide to leave them; for fail, including another review) and close it with `release <ID> <outcome>`, naming the fix ID, the re-review ID and its verdict, or why there was no re-review. When all tasks are done, run `test --full`, confirm `Project checks: PASS` in `status`, and only then announce completion. Use `claim` for files you edit yourself, `release` to stop or reassign, and `status` for the overview (open tasks only; `status --all` for everything).
- A fix request uses a new ID: `send ... --fix-of <last ID>`. At most 3 per chain; do not send a fourth, tell the user.
- Exit codes: `send` 6 = not sent because of overlap, the fix limit, solo mode, a role that is off, the task limit, or files given in a read-only mode. `send` 8 = `Files:` missing or unreadable. `check`/`verify` 7 = unowned changes, 8 = range unreadable. `verify` 9 = checks did not pass (fix it, or use `--manual` when checks cannot prove the task). On 7 or 8 stop integrating and read `scope.md`.

### When submission is not confirmed

With `PENDING=1`, `wait` returns 4 and `nudge` refuses until the turn starts. Once the turn has started or ended and the last 3000 lines of the screen show this task's header, or a report file exists, both confirm the record and reservation themselves. Even without the header, `wait` keeps waiting while the member is working. If it stays at 4:

- If the task is not on the screen and clearly did not run, free it with `task release <taskID> not-sent` and send it under a new ID.
- If the text is still in the input box, tell the user, and `wait` again once it starts.

### Commands

```bash
# macOS. The quoted 'EOF' keeps $ and backticks in the text from running. You can also pass a file: send <target> <taskID> <file>
.hc/task.sh send <target> <taskID> <<'EOF'
Goal: ...
Files: ...
Done when: ...
EOF
.hc/task.sh wait <taskID> [seconds]
.hc/task.sh nudge <taskID>
```
```powershell
# Windows. Pass the text as a UTF-8 file. A single-quoted here-string does not expand $.
@'
Goal: ...
Files: ...
Done when: ...
'@ | Set-Content -Encoding UTF8 .hc\tasks\<taskID>.body.txt
powershell -NoProfile -ExecutionPolicy Bypass -File .hc\task.ps1 send <target> <taskID> .hc\tasks\<taskID>.body.txt
```

Use the `powershell ...` command as it is even if Claude Code's shell is Git Bash. `hc read` in Git Bash breaks Korean text, so read screens in PowerShell.

## 4. `hc` commands

- Never run plain `hc`; it opens a terminal picker. See `hc --help` and `hc <command> --help`. With `--json`, piped output is always JSON.

| Action | Command |
|---|---|
| State | `.status.state` in `hc get <target>` (the real folder is `.foreground.cwd`; `cwd` in `hc ls` is where it was opened) |
| Wait | `hc wait <target>`. It exits 0 on a timeout or another message too, so check `reason` and the state. `--children any` waits for any child |
| Read the screen | `hc read <target> --lines 100 --json` (only the current screen by default; `complete`/`why` tell whether the start was cut) |
| Keys | `hc keys <target> esc` (only to dismiss harmless notices) |
| Send a file | `hc put <target> <file>` |
| Interrupt | `hc interrupt <target>` |
| Run a server | `hc run --bg --name <prefix>-dev --cwd <project folder> <command>` → log `hc read <name>`, stop `hc kill <name>`. Add `--outlive-parent` if it must stay. Confirm readiness from the log and, if possible, a health URL |

- `hc send --if idle` is refused when the state is `done`. Do not type with `--force`. `hc send --wait` blocks until that turn ends, so use it only for short work.
- Reports arrive as `<hc from="tN ...">...</hc>` messages when `notes` is on in herdr-core. If it is off, use `.hc/reports/` and `hc read`.

## 5. Images (art)

1. The AI is `roles.art.ai` in `.hc/team.json` (codex = OpenAI, agy = Gemini image model). Do not ask every time.
2. Start it with `up --art`. If the user wants another AI just this once, use `up --art codex` or `up --art agy`. The name is `<prefix>-art`. If it is open with another AI, `hc kill` it when it has no work and start it again.
3. In the task give the purpose, size and ratio, style, number of images, format and output path (`Files:`). Without a path, images go to `.hc/art/<taskID>/` (ignored by git) and the PM moves the ones to use.
4. After `wait` 0, open the images yourself. Ask for changes under a new task ID.
