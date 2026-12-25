# Maintenance procedure (changing or adding features in existing code)

The PM follows this when fixing or adding a feature in an existing project. Roles, ownership, reporting and safety stay as in `.hc/AGENTS.md`, and sending, waiting and check commands as in `.hc/docs/lead.md`; this document only covers what is different. Members do not need to read it: the PM copies the rules they need into the task (section 5). "Baseline" here means the test and build results before the change, not the file baseline in `scope.md` that `check` compares with.

## 1. How big is it

- **Small change:** touches one or two files and no shared contract, DB or auth. The PM does it directly, but still reserves the files with `task claim` (section 1 of `lead.md`). Read the code yourself instead of step 2 in section 2, but do not skip the baseline (step 3) or the regression check afterwards. If a screen changes, do the browser check in section 3 (before and after screenshots) even for a small change.
- **Anything else:** go through section 2 in order. Cross-review of core code and browser checks for screen changes stay as in section 1 of `lead.md`.

## 2. For both fixes and additions

1. **Check git and create a branch.** Before starting, look for uncommitted changes with `git status`. If there are any, tell the user and continue only after it is decided what to do with them (switching branches would carry them along). Create a branch per piece of work: `fix/<summary>` or `feat/<summary>` (lowercase letters and `-`). The PM creates it (`.git/` is read-only for sandboxed Codex). Everyone shares one working folder, so create the branch before sending tasks and do not switch while `task status` shows work in progress. All subtasks of one feature stay on the same branch. Only the PM commits and pushes, and only as far as the user asked or approved.
2. **Learn the current state (read-only).** Give the repository analysis to a full-stack member with `Files: none`. Ask for:
   - related files and their callers (including what a change would affect)
   - where the tests are, the test, build and run commands, and the output paths each command writes
   - an **existing example file** the new code should follow (structure, names, error format)
   - values for `.hc/prompts/project.md` if it is empty (stack, commands, contract files). The PM writes them in.
3. **Baseline.** Before the change, run the existing tests, build and type checks once and keep the result, to tell old failures from new ones. By default the PM runs them. Output in folders git ignores (`dist/`) does not show up in `check`. Output that is not ignored counts as an out-of-range change, so add it to `.gitignore` or `Files:`. The PM starts the server for checks that need one. In the baseline record (such as `.hc/reports/<taskID>-baseline.md`) write the HEAD commit, working folder, commands, and what passed, failed or did not run and why. If a screen will change, take the "before" screenshots now too (section 3).
4. **No tests.** For a bug fix, start with the reproduction test in section 3. Otherwise, if nearby behaviour that must not change has no tests, first add the few tests that pin it down (characterization tests). Use them only for behaviour to keep, never to pin the bug. Put the new test files in `Files:`.
5. **Smallest change.** No refactoring, reformatting, renaming or dependency upgrades that were not asked for. Keep `Files:` narrow, to the files found in step 2. Report anything else as a suggestion.

## 3. Fixes (bugs and behaviour changes)

- **Write the change down.** The PM writes "now → after" in a file (such as `.hc/tasks/<taskID>-spec.md`) and puts the path in the task.
- **Reproduce first.** Write a test for the new behaviour, confirm that it **fails because of the bug** on the old code, then fix it and confirm that the same test passes. For screen and style bugs that unit tests cannot catch, use browser steps and a "before" screenshot (plus the Playwright script on Windows). If data or an environment needed to reproduce it is missing, do not fix it: report `blocked` with what was tried and what is needed. If the check fails after the fix, report `failed`.
- **If a contract, DB or auth changes,** follow the PM-only rule in `.hc/AGENTS.md`. Stay backward compatible by default. A breaking change (response format, removed field, changed error code) needs the user's approval, and the callers are updated in the same work.
- **If a screen changes:**
  1. The PM starts the dev server (`hc run --bg`).
  2. Before the code changes, a full-stack member takes the "before" captures (step 3 of section 2), named `before-<step>.png`.
  3. After the change, capture again with the same URL, viewport, data and steps (`after-<step>.png`). The PM rebuilds or restarts the server if needed.
  4. The member reports a first visual judgement, and the PM opens and compares both screenshots. If before and after have different task IDs, put the path of the "before" report in the "after" task.

## 4. Additions

- **Follow the existing way.** Use the same structure, names and error format as the example file from step 2 of section 2. If a new library or pattern is needed, propose it first; the PM decides.
- **Extend contracts without breaking them.** The PM adds items to shared contracts. To change an existing item, follow section 3.
- **Tests.** Add tests for the new feature, run all existing tests again and compare with the baseline.
- **New screens.** A full-stack member checks the finished flow in a browser and keeps screenshots. If an existing screen or flow is affected, compare before and after as in section 3.
- **DB migrations.** The PM writes them, keeps existing data intact, and describes how to undo them (a reverse migration or a recovery procedure). Destructive changes need the user's approval.

## 5. What to copy into the task

This is the template from section 3 of `lead.md` filled in for maintenance. Write out the rules that apply, so the member does not need this document.

```text
Goal: <what to fix or add>. Follow the structure, names and error format of the example file <path>. No refactoring, reformatting or dependency changes beyond the request; report them as suggestions.
Files: src/feature.js, test/feature.test.mjs
Contract: <path of the change description or contract file>
Depends on: <earlier task ID and the result needed, or none>
Checks: working folder <path>. (Fix) confirm that the reproduction test test/feature.test.mjs fails because of the bug before the fix → fix → passes. Run all existing tests with <command> and compare with the baseline .hc/reports/<taskID>-baseline.md. Do not count checks that could not run because of the environment as passed; write why.
Done when: the new test passes and nothing newly fails compared with the baseline. In the report, list affected callers, results against the baseline (newly passing, newly failing, failing before) and whether it is backward compatible.
```

- `Files:` lists paths relative to the project on one line, separated by commas; folders end with `/`. Include new test files and output paths.
- For sandboxed Codex on Windows write commands as `permissions.md` says: `node --test --test-isolation=none <file>` (Node 22.8+), `npm.cmd test`. Otherwise a tool failure can look like a regression.
- When a full-stack member changes or adds a screen, add:

```text
Browser: required
Target URL: <URL the PM started, allowed paths, test account or data and allowed actions if needed>
Checks: (before the change) capture the flow as before-<step>.png. (after) capture after-<step>.png with the same URL, viewport, data and steps, compare with the earlier report <path> and report your visual judgement.
```

## 6. Extra items for reports

The PM checks these when receiving subtask reports and in the final report to the user. Ask members for them in the task, as in `Done when:` above.

- What is affected (changed files and their callers)
- Test results against the baseline (newly passing, newly failing, failing before, not run and why)
- Backward compatibility (if broken, what and how)
- Evidence for screen changes: before and after screenshot paths, the comparison, and any command that ran again outside the sandbox
- How to undo it: the commit or files to revert, and the migration recovery procedure. Actually reverting follows the normal approval rules.
