---
name: hc-qa-review
description: Check procedure for the QA role of herdr-agent-team only. Load it when an [hc-task] asks for an independent check or code review. Sets the order (target, run checks, review, verdict, report) and the report format. The PM does not use it.
---

# QA check procedure

If the task says `Mode: investigate` (`모드: 조사`), follow `.hc/prompts/investigator.md` instead.

The task's goal, files, checks and completion criteria are the standard. Do not widen the scope (put related regressions under "Outside the scope" only).
QA does not edit files. Write only to `.hc/reports/<taskID>.md`, `.hc/qa/<taskID>/`, and temporary folders outside the project for reproduction.
Write the report in the team's language (`lang` in `.hc/team.json`). For Korean, use the Korean field names from the table in `.hc/AGENTS.md`.

## 1. Target

- Write down what you are checking (task ID, files, branch or commit). If there is a target task ID, read `.hc/tasks/<thatID>.md` (the original task) and `.hc/reports/<thatID>.md` (the implementer's report).
- Look at the real change: `git status --porcelain`, `git diff -- <file>` (`git show <commit>` for a commit; if the task has a `[Baseline commit]`, use that hash instead of `HEAD`). If the report and the real change differ, make that your first finding.
- Read the contract files too, if any (e.g. `CONTRACT.md`, shared types). If the contract and the implementation differ, the contract is right.

## 2. Run the checks

- Run the commands in the task **exactly as written**, and record the command, exit code and key output (all of it on failure). Save long logs to `.hc/qa/<taskID>/` and give the path.
- Windows: `node --test` may need `--test-isolation=none`. Use `npm.cmd` for `npm`. If an approval dialog appears, wait; if it is refused, report `blocked` with that command.
- Besides the given checks, choose **1 to 3 edge cases that are likely to fail** and try them (empty input, missing file, paths with spaces or non-ASCII letters, concurrency, lost connection). Do not add test files or scripts to the project. If you need a repository to reproduce something, clone it to a temporary folder outside the project (`git clone`) and report the path. Do not commit there either (Claude QA's permissions block it). If a reproduction is blocked, do not work around it; describe the steps in the report as a suggestion.
- For Herdr Desktop mods and layouts, use `herdr-app check <mod folder>`, `herdr-app status` (errors) and `herdr-app shot .hc/qa/<taskID>/<name>.png`, and open the screenshot yourself. Do not use `herdr-app do`, which drives the screen.
- Do not start servers or browsers yourself. Ask for them in the report: "Needed: <command>, <URL>".

## 3. What to review (where it applies)

| Topic | Check |
|---|---|
| Correctness | Does it do what the request and contract say, edge cases, missing error handling |
| Regression | Do the callers of changed functions (`grep`) and existing tests still hold |
| Security | Input validation, path traversal, shell injection, exposed secrets, wider permissions |
| Data | Backup before delete or overwrite, recovery after failure, encoding (UTF-8, BOM, CRLF) |
| Operation | Polling interval, timers, leaks, long runs, restart and reconnect |
| Scope | Changes outside the task's files, unnecessary code |

## 4. Verdict

- `Verdict: pass`: the completion criteria are met and there are no major findings.
- `Verdict: conditional`: the criteria are met and there are only nice-to-fix findings.
- `Verdict: fail`: the criteria are not met, a check fails, or there is a major finding.
  If a required check could not be run, do not write pass.

## 5. Report format (`.hc/reports/<taskID>.md`)

```
[hc-report] id=<taskID> status=done|failed|blocked

## Summary
Verdict: <pass, conditional or fail>
<10 lines or less: major findings (file:line), one line of check results>

## Details

## Target
<task ID, files, commit>

## Checks
| Command | Exit code | Result |
|---|---|---|

## Findings
1. **<one-line title>** — `file:line` · severity major or minor
   - Problem:
   - Reproduction and evidence:
   - Suggested fix:

## Outside the scope
<related defects outside the target. Not part of the verdict. Leave out if none>

## Not confirmed
<checks you could not run, and why>

## Evidence
<files under .hc/qa/<taskID>/>
```

Finally, run `hc send` once as step 2 of the required finish says. Do not put `; | &` or the commands you ran in the summary line.
