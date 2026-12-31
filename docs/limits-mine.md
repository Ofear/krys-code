# The 42 limits that came from me: what happened to each

You said: remove all 42 rows. This is the result, row by row. The numbers are the same as in `limits-added.md`.

- **Removed:** 33 rows.
- **Partly removed:** 3 rows. The table says what is left and why.
- **Kept:** 6 rows. Each one is needed for a feature to work at all. The table says why. Tell me if you still want one of them gone.

| # | What it restricted | Now |
|---|---|---|
| 4 | "Weighty" commands never get "always allow" or an earlier yes: install, delete, push, sudo, rm, mv, docker, gh, `git reset`, `>`. | Removed. An older rule from before 4.10.1 still gives no “always” for `rm -r`, `sudo`, `curl`, `ssh` and `git reset --hard`. It is not from me, so I did not touch it. |
| 5 | npm/pnpm/yarn `run`/`test` with a word like install, deploy or publish asks. | Removed. |
| 6 | The "commands that only look" permission no longer covers npm, pnpm, yarn, node or python. | Removed. |
| 7 | "Always allow this exact command" counts only in the same folder. | Removed. |
| 8 | The "project work" yes never counts in home, tmp, Downloads, Desktop, Documents, Public or the disk root. | Removed. |
| 9 | The "project work" yes does not cover absolute or home paths, `..`, flags like `-e`/`--eval`/`-c`/`--prefix`/`--config`, or `cd` parts. Never on Windows. | Removed, except on Windows. The reader of commands understands only bash there. |
| 34 | More sentences count as a NO to working alone: "don't do…", "never … without asking", "I don't want you to…", also in Hebrew. | Kept. It is how Krys understands a no. Without it, “never do this without asking” counts as a yes, because it holds the words “without asking”. |
| 42 | `my_tasks` remove or again needs a yes after outside reading (not in "Only what matters"). | Removed. |
| 43 | Phone only: `queue_task` needs a yes after outside reading (not in "Only what matters"). | Removed. |
| 44 | The AI can restart only tasks you asked for on this device. | Removed. |
| 45 | A task the AI queued counts as "read from outside" from its start, so the old questions come more often. | Removed. |
| 46 | For a queued task, permissions are judged by your original words, not the task text. | Removed. |
| 54 | A task queued here by another device runs only if "take requests from my devices" is on, or you said yes here. | Removed. |
| 55 | The "what was done" list from another device is cut. | Removed. |
| 56 | Phone: the AI is told to use another device only when you name it, or the thing is only there. | Removed. |
| 64 | The "what it did" list kept with each answer is cut. | Removed. |
| 65 | An unanswered request kept in history is cut. | Removed. |
| 66 | Messages from Krys are cut. | Removed. The oldest messages you have read make room only when 280 are kept, because the saved data holds 300 of a kind (a rule from before 4.10.1). |
| 67 | Task texts are cut. | Removed. The oldest finished tasks make room only when 280 are kept, for the same reason. |
| 68 | The task list the AI sees is cut. | Removed. |
| 69 | Settings pages show a cut list. | Removed. The history page still shows 30 at a time, with a “more” button. |
| 70 | The time list kept for one answer is cut. | Removed. |
| 71 | Keeping or changing a skill needs a yes, unless Krys works on its own ("Only what matters"). | Removed. |
| 72 | The question shows only the start of the steps and of the script. | Gone with row 71: there is no question any more. |
| 73 | Name, "when" and steps have size limits. | Removed. |
| 74 | The script has a size limit. | Removed. |
| 75 | Writing the very same skill again is refused ("already kept"). | Removed. The same skill written again is simply up to date. |
| 76 | A script cannot call `use_skill` (it would wait for itself for ever). | Kept. One script runs at a time, so a script that starts another would wait for itself for ever. |
| 77 | A script uses one tool at a time, and one script runs at a time. | Kept. Krys can hold one open question to you at a time. |
| 78 | A script is stopped after its own working time. Waiting for a tool or for you is not counted. | Removed. A script may now work as long as it needs. If one never ends, it holds the queue until you press Stop. |
| 79 | Script input, output and error text are cut. | Removed. |
| 80 | The script box has no internet, no files, no windows, no downloads. A script reaches the outside only through Krys' tools. | Removed. A script can use `fetch`. A browser rule (CORS) still lets it read only addresses that allow any page. |
| 81 | A script stops when you stop the work. | Kept. This is your Stop button. Without it, Stop does not stop a script. |
| 82 | Skill tools are not in background work, and not for requests from another agent. | Removed everywhere (2026-12-31): a request from another of the user's AI agents gets these tools too. |
| 84 | The queue does one task at a time, only when Krys is idle and an AI key is set. PC: not while the screen is locked. | Partly. The “not while the screen is locked” part is gone on the computer. One task at a time stays: Krys has one conversation. |
| 85 | Phone: a queued task that needs the screen on a locked phone goes back to the queue, or ends "stopped". | Kept. A locked phone gives no screen to work on. |
| 86 | Text typed while Krys works goes into the queue. It does not start at once. | Kept. This is the queue you asked for. Without it, new text replaces the running work. |
| 87 | A message from Krys waits while you type or Krys is busy, in "Only leave a message", or when you are away. | Partly. A message still waits its turn for 12 seconds. I removed this wait first, and three messages then replaced each other within seconds, so I put it back. |
| 88 | Phone: a message is only a notification when the phone is locked, busy, in Do not disturb or on hold. | Partly, the same as row 87 on the phone. Do not disturb and “Only leave a message” are your own settings. |
| 89 | Phone: a message from another device is not delivered when old. | Removed. |
| 93 | `queue_task` and `my_tasks` are not offered for requests from another agent or device. | Removed on the computer for requests from your other devices. Removed for other AI agents too (2026-12-31). On the phone, a request from another device still does not get them. |
| 94 | The "add a task" box in settings has a length limit. | Removed. |

## What this changes for you

- Krys asks less: one yes to everyday commands now also covers a project's own scripts, in any folder.
- You can say “always allow” for any command, word for word.
- A skill is kept at once, with no question. A script in a skill can run as long as it needs and can use the internet.
- Tasks from your other devices start without a switch. The AI can change the task list without a question.
- Texts, lists and messages are no longer cut. The saved data gets bigger, and long task lists make each AI step a little slower and more expensive.

## How it was checked

- Two checkers read the whole change. They found 8 defects and 4 leftovers from the removal. All are fixed.
- Computer: 143 unit tests and five app tests pass. Phone: 197 desk tests pass, and the emulator run passes.
- Not checked: your real phone, Mac and Windows.
