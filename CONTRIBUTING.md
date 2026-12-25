# Contributing

English or Korean is fine for issues and pull requests. · 이슈와 PR은 영어와 한국어 모두 좋습니다.

## Before you start

- Small fixes: open a pull request directly.
- Changes to roles, the `[hc-task]`/`[hc-report]` format, permissions or `.hc/AGENTS.md`: open an issue first. Installed projects depend on them.

## Rules for changes

- Node 18+ and **no dependencies**. Scripts must work on macOS and Windows.
- Add or change a test with every behaviour change.
- `.hc/team.mjs` and `.hc/messages.mjs` must stay identical to their copies in `herdr-hq/mods/agent-hq/` (a test checks this).
- Script output is written in Korean as tr`…` and needs its English text in `.hc/messages.mjs` (a test checks this).
- Do not widen the default permissions in `.hc/*settings*.json`.
- Keep `README.md` and `README.ko.md`, and each `docs/*.md` / `docs/*.ko.md` pair, in step.
- Do not commit secrets, personal paths, reports or screenshots of private projects.
- Only bring in outside code or images with a compatible license, and record the source.

## Check

```bash
node .hc/task.mjs test --full
```

This runs every test with a fake `hc`; Herdr and the AI CLIs are not needed. It takes under a minute on a recent Mac. GitHub Actions runs the same command on macOS and Windows. If you changed Agent HQ screens, also run `herdr-app check herdr-hq/mods/agent-hq` and attach a screenshot.

In the pull request, say what you ran and what you could not check (for example, "not tried on Windows").
