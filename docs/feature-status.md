# Krys features: Android and workstation

State of version 4.11.0 (2026-12-29).

**Where the list comes from**

- Rows 1–28: your own requests in the sessions I can read (from 2026-12-27).
- Rows 29–39: older features. You asked for them in cloud chats that I cannot read, so I took them from the app's own "what changed" list.

**How I checked:** I looked for each feature in the code of both apps. I did not run every feature again for this table.

**Legend:** ✅ there · 🟡 partly · ❌ missing · — does not apply

## Your requests

| # | Feature | Android | Workstation |
|---|---|---|---|
| 1 | Mute button | ✅ | ✅ |
| 2 | Krys knows its version and what is new | ✅ | ✅ |
| 3 | Fewer repeated approvals: one yes covers the work of a request | — (the phone runs no commands) | ✅ |
| 4 | "Ask me first" with 4 levels | ✅ built after 4.11.0, not released yet | ✅ |
| 5 | Krys tells you when a task ends, also with the app closed; quiet option | ✅ notification | ✅ says, shows, or leaves a message |
| 6 | History page, from all devices | ✅ | ✅ |
| 7 | Task queue page | ✅ | ✅ |
| 8 | Answers in your language, also in voice | ✅ | ✅ |
| 9 | Copy button for answers | ✅ | ✅ |
| 10 | Word break for long words | ✅ | ✅ |
| 11 | Clear ring while Krys listens | ✅ | ✅ |
| 12 | Works on goals by itself, without the other device | ✅ | ✅ |

## The two security plans

| # | Feature | Android | Workstation |
|---|---|---|---|
| 13 | A failed test fails the build | ✅ | ✅ |
| 14 | Clean environment for commands | — | ✅ |
| 15 | "Just do it" for one request only (only notes for now) | ✅ | ✅ |
| 16 | "Work alone for good" only from settings (only notes for now) | ✅ | ✅ |
| 17 | Krys cannot press or change its own settings | ✅ | ✅ |
| 18 | One list of safety cases, tested on both | ✅ | ✅ |
| 19 | Broker: every action recorded | ✅ | ✅ |
| 20 | Memory says where it came from | ✅ | ✅ |
| 21 | Keys and passwords do not leave (only notes for now) | ✅ | ✅ |
| 22 | Own key per device, signed requests | ✅ | ✅ |
| 23 | Note on unusual behavior | ✅ | ✅ |
| 24 | Sandbox for commands | — | 🟡 Linux and Mac yes, Windows no |
| 25 | Point to go back to in git | — | ✅ |
| 26 | Browser of its own | ❌ | ✅ |
| 27 | Second AI opinion before a risky step | ✅ built after 4.11.0, not released yet | ✅ |
| 28 | Throw-away VMs | ❌ not built | ❌ not built |

## Older features

| # | Feature | Android | Workstation |
|---|---|---|---|
| 29 | Screen memory | ✅ | ✅ |
| 30 | Getting better: learns from mistakes | 🟡 it notes mistakes; the study step runs on a computer | ✅ |
| 31 | Goals and looking ahead | ✅ | ✅ |
| 32 | Proof of what it did (screen before and after) | ❌ | ✅ |
| 33 | Starts with the device | ✅ | ✅ |
| 34 | Watch your other device's screen | ✅ | ✅ |
| 35 | Usage: tokens, cost, monthly limit | ✅ | ✅ |
| 36 | Version page and update notice | ✅ | ✅ |
| 37 | Run commands | — | ✅ |
| 38 | Other apps can ask Krys ("door") | ❌ | ✅ |
| 39 | Connected tools (MCP) | 🟡 web tools only | ✅ web tools and local programs |
| 40 | Skills it teaches itself (steps, kept with your memories) | ✅ built, not released yet | ✅ built, not released yet |
| 41 | A skill's script runs in a closed box (no internet, no files) | ✅ built, not released yet | ✅ built, not released yet |
| 42 | "Where the time went": each AI step and each tool, in seconds | 🟡 built; the page part is not checked on a phone yet | ✅ built, not released yet |

## What Android really misses

These can be built on the phone:

1. ~~"Ask me first" with 4 levels (row 4)~~ built, waits for the next release
2. ~~Second AI opinion (row 27)~~ built, waits for the next release
3. Proof of what it did (row 32)
4. The study step of "Getting better" (row 30)
5. Other apps can ask Krys (row 38)
6. A browser of its own (row 26) — the biggest one

These do not fit a phone: commands, sandbox, git point (rows 3, 14, 24, 25, 37).

## Your questions (2026-12-29)

### Why is there no sandbox on Windows?

- Linux has a small ready tool for it (bubblewrap). Mac has one too (sandbox-exec). Windows has none.
- On Windows it needs a small helper program in native code (it makes a "restricted" process that cannot read your private folders).
- **It can be built.** I did not build it yet. I can only test it on the GitHub Windows machine, not here.

### Why is there no own browser on Android?

- **No technical reason. I did not build it yet.**
- A hidden web view inside the Krys app can do it. It has no logins of your Chrome, because apps do not share them.

### Throw-away VMs: what are they, and why not?

- **What:** a small second computer inside your computer. Krys could run unknown programs there. Afterwards it is deleted.
- **Why not:** it needs big extra tools (several GB), different ones on Windows, Mac and Linux, and it cannot run on a phone.
- The sandbox does the smaller version of the same job. The plan itself puts VMs last.

### "Getting better": is it tested?

- **In tests: yes.** 5 unit tests, the real PC app test, and 3 phone checks pass. They use a stand-in AI.
- **In real life: not checked by me.** I did not watch a real night of study with your real AI and your real mistakes.
- You are right about one thing: **it built nothing new by itself.** It cannot. See the next answer.

### How does the self-improvement work?

1. **It notes mistakes.** A tool fails, you say "no, wrong", or you must ask the same thing twice.
2. **At night it studies them.** Only on a computer, when you are away, at the hour set under "Getting better".
3. **It makes at most two ideas.** It looks up how others solve the problem. Then it argues against its own idea. An idea under 60% sure is dropped.
4. **In the morning it asks you.** You say yes or no.
5. **Two kinds of ideas:**
   - **A way of working:** an instruction to itself. After your yes it follows it from that moment.
   - **A new ability that needs code:** Krys cannot write its own code. It only writes a finished request for "whoever builds Krys". That is me, or you.
6. **Two weeks later** it checks if the same mistake came back.

Limits today:
- Ideas about permissions, passwords and safety are never offered.
- The phone only notes mistakes. The study step runs on a computer.

### How does it keep improvements after an update?

- The ways of working are **data**, not app code. They live in Krys' "mind" (an encrypted file).
- An update replaces only the app. The mind stays.

### How do the other devices get them?

- The mind syncs through your Google Drive link ("Your devices").
- A way you accept on one device works on all linked devices.
- A device that is not linked does not get it.

### "It needs to work on its own, even without Claude"

Today this is true only for ways of working. A new ability still needs someone who writes code.

## Built after 4.11.0 (2026-12-29, branch `next-4.12`, not released)

### Skills: Krys builds new abilities by itself

- **What it is.** A skill is data: a name, when to use it, the steps, and sometimes a small script.
- **Who writes it.** Krys writes it, with the tool `write_skill`. You see all of it and say yes. The night study can also offer a skill.
- **Where it is kept.** With your memories. So every device has it, and an update does not touch it.
- **Any AI model can use it.** A skill is plain text. It does not need Claude.
- **The script.** It is JavaScript. It runs in a closed box: no internet, no files, no screen. The same script runs on the computer and on the phone.
- **How the box is tested.** A test script tries eight ways out: fetch, XHR, a socket, a beacon, a loaded script, a frame, leaving the page, and a direct call (WebRTC). None reaches the test server, on the computer and on the emulator.
- **What a script can do.** It can use every tool of Krys, as often as it needs. Only `use_skill` is closed to it, because it would wait for itself.
- **Limits that are left.** A script is stopped after 20 seconds of its own work, so it cannot hang Krys. Steps hold up to 6,000 characters and a script up to 20,000. Stop also stops a script.
- **When it asks.** Before a skill is kept. It does not ask when you set "Only what matters".
- **Known small gap.** Two devices that are offline can each write a skill with the same name. Then both stay in the list.
- **One door.** A script can ask Krys to use a tool: `krys.tool(name, arguments)`. That step asks you exactly as before.
- **Where you see them.** Settings → Getting better → "Skills it taught itself". You can forget a skill there.

### Why Krys felt slow: what its own numbers say

Krys counts its time on each device. These are the numbers from this computer, 27–29 December:

| What | Number |
|---|---|
| One question, on average | about 10 seconds |
| One AI step | about 4 seconds |
| AI steps for one question | 2.5 |
| First words | after 7–9 seconds |
| Text sent with every AI step | about 13,500 tokens; half of it is the tool list |
| A task sent from the phone to the computer | 20–23 AI steps, 146–270 seconds, 26–27 commands |

So the time is mostly: seconds per AI step × number of steps.

### Speed tests with real AI calls (2026-12-29, about 60 calls)

The test sent requests of the same size as Krys' real ones (17,400 tokens) to your model, `gpt-6.1-terra`.

| What was tried | First word after | All |
|---|---|---|
| As Krys sends it today | 1.4–1.9 s | 1.9–2.3 s |
| The same, after 100 seconds of rest | 2.4 s | 2.7 s |
| Without the web search tool | 1.1–1.4 s (one time 2.3 s) | 1.4–1.7 s |
| With no thinking | 1.4–1.5 s | 1.9–2.0 s |
| Model `gpt-6-luna` | 0.9–1.0 s | 1.3–1.4 s |
| `gpt-6-luna` without the web search tool | 0.56 s | 0.7–1.0 s |
| One step with a tool: `gpt-6.1-terra` | 1.1 s | 1.1 s |
| One step with a tool: `gpt-6-luna` | 0.5 s | 0.5 s |
| A screenshot, detail high or low | about 1.0 s both | 1.1–1.4 s |

What the numbers say:

1. **The AI itself needs about 2 seconds for one step, not 4.** In Krys' own numbers one step is 4 seconds, because they also hold the time of the tools and the time Krys waits for your yes.
2. **The web search tool costs 4,400 tokens and about 0.4 seconds in every step.** It is sent with every step, also when nothing is searched. That is one quarter of all tokens.
3. **`gpt-6-luna` is about twice as fast.** In 6 answers to a small time question it was wrong once. `gpt-6.1-terra` said yes, the right answer, 16 times of 16.
4. **Less thinking gives nothing.** The model already thinks very little.
5. **Smaller pictures give nothing** for the time.
6. **The new order of the instructions gave no gain in this test.** The AI service reused nothing between questions, in the old order and in the new one. I leave the new order in; it does no harm.

**Built now:**

1. Krys keeps a list for each answer: every AI step and every tool, with its seconds, and whether the web was searched in that step. It is on the Usage page, under "Where the … went, step by step". Krys can read it too. This list shows where the other seconds go.

**Not built yet. These are your choices:**

- A fast model (`gpt-6-luna`) for simple steps: about twice as fast, with more mistakes.
- Send the web search tool only when a search is needed: every step gets 0.4 seconds faster and one quarter cheaper; a question that needs the web gets one step longer.
- Reading the screen as text instead of pictures, as in `browser-use/jev-ultrafast`. That project works only inside Chrome.

### Memory use (2026-12-29)

**The released Krys 4.11.0 on this computer, after 4.3 hours of running:**

| Part | Memory |
|---|---|
| Main part | 196 MB (its highest point so far: 412 MB) |
| Graphics | 34 MB |
| The crystal's window | 16 MB |
| Network, sound and small helpers | 38 MB |
| **All together** | **about 284 MB** |

**Does it grow with use?** A test let the app of this branch answer 120 questions, with a tool step in every second one.

- The app's own objects: 9.5 MB after 20 questions, 9.9 MB after 120. So no leak shows.
- The whole app went from 570 MB to 328 MB in that run. The system took memory back, because the phone emulator ran beside it. This number says little.

**The phone app on the emulator, after a full test run:** 121 MB (Java 13 MB, native 24 MB, code 15 MB, the rest shared).

**Not checked:** your real phone, Mac and Windows, and what made the 412 MB high point.

### Can the code be made safe for the AI to edit?

Yes, in three parts:

1. **A small core the AI never edits:** asking you, keys, updates, sync, the rules.
2. **Abilities as separate small parts,** each with its own tests and one clear way in.
3. **A gate:** a change by the AI is a proposal. Tests run. You sign the new version. The old version stays, so going back is one step.

Skills are the first step of this: new abilities that are data, outside the code.

