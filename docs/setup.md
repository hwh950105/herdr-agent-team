# Setup

**English** | [한국어](setup.ko.md) · [Back to README](../README.md)

The short version is in the [README](../README.md#install). Use this page when something does not work or you want the details.

## What gets placed

- It places `AGENTS.md`, `CLAUDE.md`, `.hc/` (launch/task scripts for both OSes, scope checks, permission defaults, procedure docs) and the QA procedure (`.claude/skills/hc-qa-review/`). `.gitignore` is created from the template, or only the missing run-record/local-settings lines are appended.
- An existing `AGENTS.md` or `CLAUDE.md` keeps its content; only a marked block that loads the team rules is appended. Check commands found in `package.json`, `go.mod`, `Cargo.toml` or pytest config are written to `.hc/harness.json` when it does not exist.
- In a terminal it asks for the language, lists the changes and asks before applying them. It then offers to replace AIs that are not installed, commit the team files and start the PM (inside the Herdr app). With `--yes`, or when it is not run in a terminal, it only places the files; add `--lang en` for an English team.
- It does not offer to commit when one of those files already had uncommitted changes. Other changes, staged ones included, are never part of the commit.
- **Other existing files are never overwritten**; differing files are reported as skipped. Re-running is safe. Run records, `.hc/local.env`, `herdr-hq/` and this README are not copied.

## Install the tools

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

Inspect downloaded scripts and prefer the current official instructions. If PowerShell blocks npm or Codex scripts, use `npm.cmd` and `codex.cmd`.

## Let Claude set it up

Open **a terminal inside the Herdr app** in your project folder, start `claude`, and paste:

```text
Follow the checklist in ~/herdr-agent-team/docs/setup.md for the current OS, step by step.
Run each check first and skip steps that already pass. Ask me before any step marked "ask first".
When done, show each step as done / skipped / needs user action in a table.
```

## Checklist

For the agent doing the setup: go in order, and stop and report if a step fails. Do not log in, answer trust or permission dialogs, use `sudo` or administrator rights, or approve bypass mode for the user. Tell the user the exact command instead.

| # | Step | Check (passes when) | If it fails |
|---|---|---|---|
| 1 | Inside the Herdr app | macOS `echo "$HC_TERMINAL_ID"`, Windows `$env:HC_TERMINAL_ID` (not empty) | Stop. Ask the user to start `claude` in a terminal inside the app |
| 2 | herdr-core | `hc --version`. Never run bare `hc` | **Ask first**, then install the Herdr app as shown above |
| 3 | No old `herdr` CLI | macOS `command -v herdr`, Windows `Get-Command herdr -ErrorAction SilentlyContinue` (no output) | **Ask first.** It talks to a different server than the app. Do not use it; the user decides whether to remove it |
| 4 | Node.js | `node --version` (18 or later) | User installs a supported LTS |
| 5 | AI CLIs the team uses | `claude --version`, `codex --version`, `agy --version` | Install only those that a role uses. The user logs in to each one in a separate terminal |
| 6 | Template files | `.hc/up.mjs` exists and `git status --short` shows no `.hc/` changes | Run `init.mjs`; the user reviews and commits |
| 7 | Browser tool, only for browser checks | macOS `ego-browser --version`, Windows `npx.cmd --no-install playwright --version` | macOS: the user installs the ego lite app. Windows: install Playwright in the project |
| 8 | Start the team | macOS `.hc/up.sh; echo "exit=$?"`, Windows `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\up.ps1; "exit=$LASTEXITCODE"` (`exit=0`) | See [First run](#first-run) |
| 9 | Messaging | Send full-stack 1 a short read-only task with the line `Files: none`, then `task wait` returns 0 ([procedure](../.hc/docs/lead.md)) | Show the user the screen from `hc read <name> --lines 100` |

## First run

**First run usually exits 1 — this is expected.** The launcher stops while a person must answer a dialog:

| Message / screen | What to do |
|---|---|
| Folder trust dialog, or Codex `Hooks need review` | Choose it yourself in that terminal, then run the launcher again |
| Codex `Update Model Permissions` | Pick a sandboxed option. Choosing **Full Access** turns the session into bypass mode; the launcher warns and stops |
| `agy` shows `blocked` right after start | Wait a few seconds and run the launcher again if no dialog is visible |
| Anything else | `hc read <name> --lines 60` and read the screen before retrying |

## Updating

To update a project later, run `git pull` in the template clone, then `node ~/herdr-agent-team/init.mjs ~/work/my-app --update` (add `--dry-run` to preview). It replaces only template files you have not edited, meaning files identical to some version in the template's Git history, so use a real clone rather than a zip. If you edited a core script (`.hc/*.mjs`, `.sh`, `.ps1`), nothing is updated and your changes are shown, because a mix of old and new scripts breaks; to accept the new version, commit, delete that file and run the update again. Other edited files are kept and reported, and unedited files dropped from the template are deleted. `project.md`, `team.json`, `harness.json` and everything outside the managed blocks stay as they are; one exception is an old-format `AGENTS.md` with unedited sections 1-4, which is converted and keeps its section 5. It refuses to run while tasks are open (finished read-only tasks do not count).

## Language

Agents answer in Korean by default. To switch a project to English:

```bash
.hc/task.sh team set lang en                                                          # macOS
powershell -NoProfile -ExecutionPolicy Bypass -File .hc\task.ps1 team set lang en     # Windows
```

Commit the change. Replies and reports follow it from the PM's next session and from every new task; script output follows it at once. You can also choose it in Agent HQ under **설정 (Settings) → Language**, which has a separate switch for the language of the screen itself.

The rule documents under `.hc/` are in English for both languages. The fields that the scripts read work in both, whichever language is set: `Files:` or `담당 파일:`, `Verdict: pass` or `판정: 통과`. The full table is in [`.hc/AGENTS.md`](../.hc/AGENTS.md).
