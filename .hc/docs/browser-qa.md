# Browser check rules

Use a browser only for tasks that say `Browser: required` (`브라우저: 필요`). The tool depends on the OS.

| | macOS | Windows |
|---|---|---|
| Tool | ego lite (`ego-browser`): the real browser, signed in as the user | Playwright: a clean browser without any sign-in |
| Start | Save the output of `ego-browser skill` to `.hc/qa/<taskID>/skill.txt`, read all of it (look for the line `[ego-browser:skill] end of guide`) and follow it | Write the check script inside `.hc/qa/<taskID>/` and run it as **one plain command, `node <script> [args...]`**. Do not set environment variables (`$env:X='...'; node ...`) or join commands with `;` or `&&`, because they do not match the allow rules; pass settings such as the URL as arguments (e.g. `node e2e/todo.e2e.mjs http://localhost:3456`). Keep the script as evidence. Claude QA is not allowed to run scripts in the evidence folder, so a full-stack member writes and runs the script and QA judges from the evidence |
| Space | Create exactly one `taskSpace("<taskID>")` and work only inside it. Do not touch the user's tabs (`openedBy: "unknown"`). When finished, run `task.finish({ keep: [] })` once | The script closes its own browser with `browser.close()` at the end |
| Stop and resume | If the user must act (sign-in, 2FA, CAPTCHA), do not call `finish()`. Hand over with `await task.handOff()` and report `blocked` (space ID, current URL, what is needed). If a later task gives that ID in `Resume space:` (`이어받을 공간:`), continue in that space instead of creating a new one | If sign-in is needed, use only the test account in the task. Without one, report `blocked` |

Permissions:
- **Approval dialogs:** running `node` or `ego-browser` may open an approval dialog. Do not press keys for the user. Report `blocked` with what you see and what is needed.
- **Re-runs outside the sandbox:** in agy's default Auto mode, a command blocked by the sandbox (`ego-browser`, `hc send`) may run again outside it after a review agent approves. If that happened, list the commands and how often in the report's checks.
- **Settings stay as they are:** do not edit the allow lists (`.hc/agy-settings.*.json`, files in the user settings folder). The user adds permissions for repeated runs (`.hc/docs/permissions.md`).

For both:
- **Where you may go:** only the origins, paths and redirect origins allowed in `Target URL:` (`대상 URL:`). If you leave them, stop and report `blocked`.
- **No writes:** unless the task gives a test account or data and the allowed actions, do not pay, delete, post, change settings or send messages. Do not clear cookies, cache or storage, and do not pick or import browser profiles.
- **Evidence:** report the steps, expected and actual results, and screenshot paths (plus `skill.txt` on macOS, the check script on Windows). Save all evidence to `.hc/qa/<taskID>/` using **absolute paths**. You may write there even if it is not in `Files:`.
- **When to capture:** right after a click you may catch hover effects or a CSS transition halfway, which look like problems that do not exist. Move the mouse off the target and wait longer than the transition (e.g. 300ms) first.
- **Judging:** open the screenshots and look at them yourself. Use the same standard for screens you built. If you find a problem, fix it and check again when it is in your files; otherwise report it.
