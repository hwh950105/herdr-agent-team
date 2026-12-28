# Herdr Agent Team

**English** | [한국어](README.ko.md)

[![test](https://github.com/hwh950105/herdr-agent-team/actions/workflows/test.yml/badge.svg)](https://github.com/hwh950105/herdr-agent-team/actions/workflows/test.yml)

**Run Claude Code, Codex and Antigravity as one development team inside [Herdr](https://herdr.dev).** You talk to a PM. The PM splits the work, hands it to engineers in neighbouring terminals, and has a QA agent review the result.

![30-second demo with sample data: the PM hands out two tasks, one developer waits for approval, both report back, and QA passes the result](docs/images/demo.gif)

*Agent HQ, the optional control room for the Herdr app. Characters move with the real state of each agent. 30-second demo with sample data.*

> **Early version ([v0.1.0](CHANGELOG.md)).** Commands and settings may still change. Check the permission settings before using it on a real project.

## What you get

- **Roles, not brands.** PM, two full-stack engineers, QA and an optional art role. Each can run on any supported AI, with its own model and reasoning effort.
- **No stepping on each other.** Every task reserves the files it may change. Overlapping tasks are refused, and changes outside the range are reported.
- **"Done" needs evidence.** Once your test commands are in `.hc/harness.json`, a code task can only be closed after they pass. Tasks closed without test commands, or by the PM's own check, are marked as such.
- **Safe defaults.** Codex and Antigravity run sandboxed; Claude members have a deny list for push, delete and permission files. These lists are not a full security boundary.
- **Plain files.** A `.hc/` folder in your project, Node 18+, no packages to install. macOS and Windows.

```
You ──▶ PM ──┬─ task ─▶ Full-stack 1 ─┐
             ├─ task ─▶ Full-stack 2 ─┼─ report ─▶ PM checks files and tests ─▶ You
             └─ task ─▶ QA (review) ──┘
```

## Install

You need the [Herdr app](https://herdr.dev), Git, Node 18+, and at least [Claude Code](https://code.claude.com/docs/en/setup) and [Codex CLI](https://developers.openai.com/codex/cli/), signed in. That is the default team; [use other AIs](#change-the-team) if you prefer.

**1. Get the template** (once per computer)

```bash
git clone https://github.com/hwh950105/herdr-agent-team.git ~/herdr-agent-team
```

**2. Set up your project** (new or existing). Run this in a terminal **inside the Herdr app**:

```bash
node ~/herdr-agent-team/init.mjs ~/work/my-app
```

It asks one thing at a time:

1. **Language:** Korean (default) or English, for agent replies, reports and command output.
2. **Apply?** It lists the changes first. Your files are not overwritten; `AGENTS.md`, `CLAUDE.md` and `.gitignore` only get lines added.
3. **Missing AI:** if a role uses an AI you have not installed, it offers one you have.
4. **Commit:** only the team files. The team does not start while its files have uncommitted changes.
5. **Start the PM** in this terminal.

If you skip a step, it prints what is left to do. To start the PM later, run `node .hc/up.mjs pm` in your project, inside the app. The test commands it found are in `.hc/harness.json`; check that they are right.

On Windows PowerShell, write `$HOME\herdr-agent-team` instead of `~/herdr-agent-team`. Trouble? See [Setup](docs/setup.md).

## First task

Tell the PM, in your own words:

1. *"Read the project, fill in `.hc/prompts/project.md` and commit it."*
2. *"Start the agent team."* The first start normally stops at a folder-trust or permission dialog. Answer it yourself in that terminal, then ask again.
3. *"Have full-stack 1 add a health-check endpoint with a test, then let QA review it."*

The PM does small jobs alone and delegates when the work can be split.

## Change the team

| Role | Default | Can be |
|---|---|---|
| PM | Claude | Claude, Codex, Antigravity |
| Full-stack 1 | Codex | same |
| Full-stack 2 | Claude | same |
| QA | Claude | same; best on a different AI from the implementer |
| Art | off | Codex, Antigravity |

```bash
.hc/task.sh team                               # show settings
.hc/task.sh team set roles.dev2.ai agy         # claude, codex or agy (Antigravity)
.hc/task.sh team set roles.dev2.effort high    # reasoning effort
.hc/task.sh team set roles.qa.on false         # turn a role off
.hc/task.sh team set roles.dev3.prompt dev     # add a role: dev, qa, art or a file name in .hc/prompts/
.hc/task.sh team set roles.dev3.label Frontend # rename a role
.hc/task.sh team set workers 3                 # tasks at once (0 to 8)
```

On Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\task.ps1 team`. Commit the change, then restart that agent's terminal. An AI that no role uses does not need to be installed.

## Agent HQ (optional)

Install the control room once per computer, from the template folder:

```bash
herdr-hq/install.sh --switch                                                      # macOS
powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch  # Windows
```

It shows who is working, waiting for approval or done, plus tasks, messages, Git history and usage limits, and lets you change each role's AI and model. `ctrl-shift-l` switches back to another layout. More: [herdr-hq](herdr-hq/README.md).

## Learn more

- [Setup](docs/setup.md): full install steps, first-run dialogs, updating, language
- [Reference](docs/reference.md): files, macOS and Windows differences, permissions, what has been tested
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE). Herdr, Claude Code, Codex, Antigravity and other tools have their own licenses and are not included. Agent HQ adapts drawing code from [Pixel HQ](https://github.com/bnhan2710/pixel-hq) (MIT); see the [notice](herdr-hq/mods/agent-hq/NOTICE.md).
