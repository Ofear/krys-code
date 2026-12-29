# The limits I added on my own: pick what to remove

These are the 42 rows of `limits-added.md` that came from me. The numbers are the same as in that file.

**How to pick:** write the row numbers to me, for example `remove 4, 6, 42-46`. You can also write `remove all of part A`.

## Part A: real limits on what Krys may do (22 rows)

| # | What it restricts | Number | Where |
|---|---|---|---|
| 4 | "Weighty" commands never get "always allow" or an earlier yes: install, delete, push, sudo, rm, mv, docker, gh, `git reset`, `>`. | — | PC cli.js:78-80, permit.js:27 |
| 5 | npm/pnpm/yarn `run`/`test` with a word like install, deploy or publish asks. | — | PC cli.js:53-55 |
| 6 | The "commands that only look" permission no longer covers npm, pnpm, yarn, node or python. | — | PC permit.js:25, cli.js:98 |
| 7 | "Always allow this exact command" counts only in the same folder. | — | PC permit.js:27 |
| 8 | The "project work" yes never counts in home, tmp, Downloads, Desktop, Documents, Public or the disk root. | 8 kinds of place | PC cli.js:82-85 |
| 9 | The "project work" yes does not cover absolute or home paths, `..`, flags like `-e`/`--eval`/`-c`/`--prefix`/`--config`, or `cd` parts. Never on Windows. | — | PC cli.js:95-96, 105 |
| 34 | More sentences count as a NO to working alone: "don't do…", "never … without asking", "I don't want you to…", also in Hebrew. | — | PC permit.js:54; PH Permits.java:51 |
| 42 | `my_tasks` remove or again needs a yes after outside reading (not in "Only what matters"). | — | PC tools.js:138; PH PhoneTools.java:352 |
| 43 | Phone only: `queue_task` needs a yes after outside reading (not in "Only what matters"). | — | PH PhoneTools.java:351 |
| 44 | The AI can restart only tasks you asked for on this device. | — | PC main.js:719; PH CompanionService.java:895 |
| 45 | A task the AI queued counts as "read from outside" from its start, so the old questions come more often. | — | PC main.js:553; PH CompanionService.java:1443 |
| 46 | For a queued task, permissions are judged by your original words, not the task text. | — | PC main.js:537; PH CompanionService.java:1443 |
| 54 | A task queued here by another device runs only if "take requests from my devices" is on, or you said yes here. | — | PC tasks.js:21; PH Tasks.java:40-44; Brain.java:190 |
| 56 | Phone: the AI is told to use another device only when you name it, or the thing is only there. | — | PH CompanionService.java:1304; ToolSpecs.java:82 |
| 71 | Keeping or changing a skill needs a yes, unless Krys works on its own ("Only what matters"). | — | PC skills.js; tools.js:134; PH Skills.java; PhoneTools.java:334 |
| 75 | Writing the very same skill again is refused ("already kept"). | — | PC skills.js; PH Skills.java |
| 76 | A script cannot call `use_skill` (it would wait for itself for ever). | 1 tool | PC skills.js; PH Skills.java |
| 78 | A script is stopped after its own working time. Waiting for a tool or for you is not counted. | 20 seconds | PC skillbox.js; PH SkillBox.java |
| 80 | The script box has no internet, no files, no windows, no downloads. A script reaches the outside only through Krys' tools. | — | PC skillbox.js; main.js:284-288; PH SkillBox.java |
| 81 | A script stops when you stop the work. | — | PC skillbox.js; skills.js; PH SkillBox.java |
| 82 | Skill tools are not in background work, and not for requests from another agent. | — | PC main.js:675; tools.js:69 |
| 93 | `queue_task` and `my_tasks` are not offered for requests from another agent or device. | — | PC tools.js:69; main.js:539 |

## Part B: text that is cut to a length (13 rows)

These keep the saved data small. Removing one makes the saved data bigger. Nothing else changes.

| # | What it restricts | Number | Where |
|---|---|---|---|
| 55 | The "what was done" list from another device is cut. | 20 lines, 200 characters each | PC reach.js:58, 80; main.js:543; PH Reach.java:213; Mind.java:94 |
| 64 | The "what it did" list kept with each answer is cut. | 20 lines, 200 characters | PC mind.js:25; PH Mind.java:94 |
| 65 | An unanswered request kept in history is cut. | 4,000 characters; 20 lines | PC brain.js:36; PH Brain.java:181 |
| 66 | Messages from Krys are cut. | title 200; text 4,000; newest 60 | PC main.js:682, 697; PH CompanionService.java:807-808 |
| 67 | Task texts are cut. | request 4,000; own words 2,000; step 160; answer 3,000; reason 300; question 1,200; 60 finished kept | PC tasks.js:4, 16, 33, 39, 58; PH Tasks.java:11, 33, 67, 78, 108 |
| 68 | The task list the AI sees is cut. | 25 tasks; 12 open in the instructions | PC tasks.js:60; life.js:62; PH Tasks.java:114-122; Life.java:158 |
| 69 | Settings pages show a cut list. | messages 40; tasks 80; done 30; history 30 a page; search 400 | PC main.js:634, 865; history.js:28-29; PH SettingsActivity.java:114, 243, 362; History.java:58 |
| 70 | The time list kept for one answer is cut. | 80 lines; tool name 40 characters | PC chat.js; PH ChatClient.java |
| 72 | The question shows only the start of the steps and of the script. | 1,500 characters each | PC skills.js; PH Skills.java |
| 73 | Name, "when" and steps have size limits. | name 40; when 200; steps 10 to 6,000 | PC skills.js; PH Skills.java |
| 74 | The script has a size limit. | 20,000 characters | PC skills.js; PH Skills.java |
| 79 | Script input, output and error text are cut. | input 20,000; output 12,000; error 300 | PC skills.js; PH Skills.java |
| 94 | The "add a task" box in settings has a length limit. | 2,000 characters | UI settings.js:211 |

## Part C: how the queue and messages work (7 rows)

These are behavior, not safety. I list them so that nothing is hidden.

| # | What it restricts | Number | Where |
|---|---|---|---|
| 77 | A script uses one tool at a time, and one script runs at a time. | 1 | PC skills.js; skillbox.js; PH SkillBox.java |
| 84 | The queue does one task at a time, only when Krys is idle and an AI key is set. PC: not while the screen is locked. | 1 at a time | PC main.js:709-711; PH CompanionService.java:876-878; Tasks.java:42 |
| 85 | Phone: a queued task that needs the screen on a locked phone goes back to the queue, or ends "stopped". | — | PH CompanionService.java:1471-1474 |
| 86 | Text typed while Krys works goes into the queue. It does not start at once. | — | PC main.js:598-599; PH CompanionService.java:356-361 |
| 87 | A message from Krys waits while you type or Krys is busy, in "Only leave a message", or when you are away. | 12 s after an answer | PC main.js:690 |
| 88 | Phone: a message is only a notification when the phone is locked, busy, in Do not disturb or on hold. | 12 s after an answer | PH CompanionService.java:827-845 |
| 89 | Phone: a message from another device is not delivered when old. | 24 hours | PH CompanionService.java:821 |
