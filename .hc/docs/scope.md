# File ranges and fix requests (PM)

The details behind the summary in section 3 of `.hc/docs/lead.md`. Read it when you use `claim`, `test`, `check`, `verify`, `release`, `status` or `--fix-of`, or when you get exit code 6, 7, 8 or 9.

`Files:` is one line of project-relative paths separated by commas. Folders end with `/`; read-only tasks use `none`. A missing or empty line, or `none` together with paths, is refused. Put notes only in parentheses, one space after the path (`src/a(b)` without a space is accepted only if a file with that name exists). Route names such as `app/[id]/page.tsx` and `app/(auth)/login.tsx` are written as they are. Names with spaces must already exist; names with commas and globs cannot be used, so write the parent folder or list the files. Exclusions such as `src/ (except db.js)` cannot be checked by the tool, so list the allowed files: `src/server.js, test/`. If the line cannot be read, nothing is sent or reserved (exit code 8). Old records reserved without the line end with 8 in `check` and are not treated as verified.

| Command (after task.sh or task.ps1) | Meaning |
|---|---|
| `claim <ID> <path>...` | Reserve files the PM edits directly |
| `status [--all]` | Reservations, reports, verdicts and fix rounds of open tasks, and the project checks. `--all` includes closed tasks |
| `check <ID>` | Sort the real file changes since the baseline |
| `test <ID> [--full]` | Run the commands in `.hc/harness.json` and record them as evidence for that task. Implementers and QA may run it too |
| `test [--full]` | Without a task ID: checks for the whole project |
| `verify <ID> <evidence>` | Record as verified after looking at the files. Normal tasks need a done report. With `harness.json`, test evidence is required; if it is missing or stale, the checks run first |
| `verify <ID> --manual <what you confirmed>` | For work checks cannot prove (documents, images, read-only). `status` shows `MANUAL`. The range check still applies |
| `release <ID> <reason>` | Free a reservation when stopping or reassigning. Make sure the member is no longer writing. To accept a result, use `verify` |
| (automatic) | `wait` closes a read-only task (`Files:` is `none` or only `.hc/qa/`) once it has a done report and no out-of-range changes. This is not a verification, so it is recorded as `released`. If files changed, or the verdict is fail or missing (review, verify), it stays open and you are told. `verify` refuses such reviews too; deal with the findings and close it with `release` |

- `send` refuses with 6 on overlap, the fix limit, or solo mode and the task limit in `.hc/team.json`. `check`/`verify` return 7 for unowned changes and 8 when the range is unreadable. `verify` returns 9 when evidence is missing (see "Test evidence"). Stop integrating and look at the original task and the files. For `wait` 0/2/3/4, `send` 5 and OS differences see the table in section 3 of `lead.md`.
- Reservation and verification records (`<ID>.scope.json`, `.verified.json`, `.released.json`) are kept outside the project so that agents cannot fake them: `~/.local/state/hc-agents/scope-<project>-<hash>/` (Windows `%LOCALAPPDATA%\hc-agents\`). Old records in `.hc/tasks/` are copied there on first use. They do not follow when the project folder moves, so close open tasks first. Report states stay `done|failed|blocked`; never write verified in a report. A done, failed or blocked report alone does not free a reservation.
- Send fixes with `send ... --fix-of <last ID>` under a new ID. After the first task, a chain gets **at most 3 fixes in total**, counted by chain and not by cause. Do not send a fourth: tell the user the evidence, what was tried and what must be decided. This is separate from `nudge` (at most 2) and pressing Enter again on Windows.
- A fix request contains the previous ID with report and task paths, the failing command, expected and actual results, logs or screenshots, what was tried and the goal now, whether the contract changed, the files, and the commands to check again. If a UI error comes from the back end or the contract, give it to that owner. A blocked task that needs the user (approval, sign-in) is not solved by retrying.
- A failed send, an unconfirmed submission or a timeout is not evidence that the task did not run. Do not release it or send the same text again right away; check the screen, state and files (`PENDING=1`: section 3 of `lead.md`). To change the range of a task that was sent, stop it first.
- The parent reservation of a fix is freed only in the internal `sent` step, after the send record exists. On a send error, both the parent and the pending child are kept. Find out whether it arrived, then resume with the same text and range, or make sure the target is not writing and release it with a reason. Resuming does not overwrite the baseline or the fix round. You cannot start a new branch from an old parent or reuse an ID with a different range.
- In a shared folder the tool cannot tell who made a change. Changes inside another task's range count as normal parallel work, so one task writing into another's files is not guaranteed to be caught. Edits by the user or other tools look the same. Nothing is reverted automatically.
- When parallel tasks are verified one after another, changes of tasks closed earlier are accepted only if the set of files and hashes saved at verify or release still matches exactly. Later changes are not excused without a new reservation or check. If files in the range are added, deleted or edited after verification, `status` marks it with a star. To renew it, reserve a new check task and really check again.
- Files that a running server or watcher keeps writing (DB files, logs, build output, caches, e.g. SQLite `-wal`/`-shm`) are project changes too. `claim` those paths before testing and look at them. If an unreserved change shows up, find the cause, take it over explicitly and check again. Do not widen ranges to hide unrelated changes. Files that keep changing during the check are read a few times, recorded with an `unstable:` mark, and the check goes on. The mark is not a content hash, so it never counts as equal: it is always a change (7 if unreserved), a verified task containing it always has a star in `status`, and hashes of closed tasks do not excuse it. To verify fixed content, stop the writing process and check again.
- Not in the snapshot: `.git`, `node_modules`, `.venv`, `__pycache__`, `.pytest_cache`, `.mypy_cache`, `.ruff_cache` (at any depth), `.hc/tasks`, `.hc/reports`, `.hc/qa`, `.hc/art`, `.hc/results.jsonl`, `.omx` (Codex plugin state). `check` and `verify` warn when a task's files are in `.hc/tasks`, `.hc/reports`, `.hc/qa`, `.hc/art` or `.omx`, without changing the exit code; look at those yourself, especially QA and art output. If you change the exclusion list in `scope.mjs` while tasks are open, files of that folder in older baselines appear as deleted in `check` (this happened on 2026-11-26). Check that the files exist and sort them out with a `claim`, and change the list only when nothing is open. Changes that were undone before the check are not detected. The verified mark does not replace a real re-check.
- In a git repository, folders ignored by git (`dist/`, `.next/`) are left out too. Everything in `.hc/` and `.claude/`, and ignored files that are not folders (`.env`, `*.log`), are still watched. If ignore rules that are not committed (`.git/info/exclude`, `core.excludesFile` and its file) change after the baseline, it is reported as a change to `.git/info/exclude`. If you put an ignored folder in `Files:`, `check` says that it was not checked.
- Symlinks and junctions are not followed; only their target path is compared, so content changes outside the project are not seen. `Files:` paths that go through a link are refused.
- Hard links, or different paths that become the same name after case or Unicode normalization, stop the check with "cannot judge" (8). Unreadable folders or files and damaged records do not pass either. Content hashes do not cover permission or executable bits, and they are not a lock against edits right after the check.

Example: macOS `.hc/task.sh send <target> fix-1 --fix-of original < body-file`, Windows `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\task.ps1 send <target> fix-1 <body-file> --fix-of original`. After a report arrives: `wait fix-1`, `check fix-1`, really check it, then `verify fix-1 "commands and results"`.

## Test evidence (`test`)

If `.hc/harness.json` lists the project's check commands (see `.hc/harness.example.json`), `verify` asks for a record of running them and runs them itself if evidence is missing (with `--full` when the check level is `full`). You can run slow checks earlier with `test`. Without the file, no evidence is required.

- `quick` always runs; `full` runs after `quick` with `--full`. A command is an array of strings, not a shell line. It stops at the first failure. An empty group (except `"full": []`, which means no extra checks), a wrong format or a missing `requires` path is refused before running. Each command is limited to 1,800 seconds; `HARNESS_TIMEOUT` (seconds) can only shorten it.
- Exit codes: 0 passed, 1 failed or wrong settings, 124 timed out, 130 interrupted, 9 the commands succeeded but cannot be used as evidence.
- `.hc/results.jsonl` (ignored by git) keeps only times, exit codes and a source fingerprint, never the output.

| Checks in `status` | Condition | `verify` |
|---|---|---|
| `PASS` | `--full` passed; source and `harness.json` unchanged since | allowed |
| `PARTIAL` | only `quick` passed | allowed (with check level `full`, runs `full`) |
| `STALE` | source or `harness.json` changed after passing | runs again |
| `FAIL` `TIMEOUT` `CANCELLED` `RUNNING` | state of the last run | runs again (`RUNNING` is refused with 9) |
| `NOT_VERIFIED` | the record is incomplete, or the source changed during the run | runs again |
| `NOT_RUN` | no record | runs |

If it still does not pass, `verify` refuses with 9.

- **Task checks compare only that task's `Files:`,** so that other tasks in the shared folder do not invalidate them. A task's `PASS` therefore does not mean the combined result passes. With `none`, the whole project is compared.
- **Only the project checks justify announcing completion.** When all tasks are done, run `test --full` and confirm that the last line of `status` is `Project checks: PASS`.
- Files ignored by git are not compared. Output that is not ignored (such as coverage) makes it `NOT_VERIFIED`; add the files shown to `.gitignore` or write them elsewhere.
- An agent with write access can fake the record. This prevents forgotten checks; it is not a security boundary. `harness.json` decides which commands run, so `up.*` refuses to start when it differs from the committed version. That check happens only at the start and does not stop later changes. That is why `test` and `verify` are not on QA's automatic allow list: a command changed by a sandboxed agent would otherwise run in QA outside the sandbox.
