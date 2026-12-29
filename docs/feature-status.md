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
| 27 | Second AI opinion before a risky step | ❌ | ✅ |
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

## What Android really misses

These can be built on the phone:

1. ~~"Ask me first" with 4 levels (row 4)~~ built, waits for the next release
2. Second AI opinion (row 27)
3. Proof of what it did (row 32)
4. The study step of "Getting better" (row 30)
5. Other apps can ask Krys (row 38)
6. A browser of its own (row 26) — the biggest one

These do not fit a phone: commands, sandbox, git point (rows 3, 14, 24, 25, 37).
