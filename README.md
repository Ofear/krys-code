<h1 align="center">Say it once. Krys does it, right on your screen.</h1>

<p align="center">
  Krys is a small crystal that floats over your apps, on your phone and your computer.<br>
  Tell it what you want. It looks at what you have open, does the job, and reminds you of what you promised.
</p>

<p align="center">
  <img src="docs/message.webp" width="100%" alt="A chat with Dana is open. She asks when the September numbers will come. You tell Krys: “Tell her she’ll have them tomorrow by noon.” Krys looks at the screen, types the answer, presses Send, and says it will remind you tomorrow morning with a draft ready.">
</p>

<h3 align="center"><a href="#start-in-three-steps">⬇ Get Krys, free</a> &nbsp;·&nbsp; <a href="https://ofear.github.io/krys/">Play with the crystal</a></h3>

<p align="center">
  <a href="https://github.com/Ofear/krys-code/releases/latest"><img src="https://img.shields.io/github/v/release/Ofear/krys-code?label=newest&color=a08bff&labelColor=0d1220" alt="Newest version"></a>
  <img src="https://img.shields.io/badge/for-Android%20%C2%B7%20Windows%20%C2%B7%20Mac%20%C2%B7%20Linux-8ff0f2?labelColor=0d1220" alt="For Android, Windows, Mac and Linux">
</p>

## I already have a chatbot. Why this?

Because a chatbot tells you what to do, and then you do it.

| With a chatbot in a tab | With Krys |
|---|---|
| You take a screenshot, upload it, and explain it. | It looks at what is open. You just say “this”. |
| It explains which buttons to press. | It presses them, and says so when it can’t. |
| It waits until you ask. | It reminds you of what you promised, and tells you when the thing you wait for happens. |
| You try another AI and start from zero. | Switch between OpenAI, Claude and Gemini. Krys still knows your name, your people and how you like your coffee. |
| Your phone and your computer are two places. | It is one Krys. Ask on one, and it can act on the other. |

## You are out. Your computer is at home.

Ask from your phone. The Krys at home looks at that screen and answers, and you can watch it work, live. The computer has to be on and unlocked, and you allow this once in its settings.

<p align="center">
  <img src="docs/away.webp" width="100%" alt="On the phone you ask: “Did the export on my computer finish?” The Krys on the computer at home looks at its screen, and the phone answers: “Yes, it’s done: summer-trip.mp4, 3.2 GB.” A button offers to watch that screen.">
</p>

## It keeps going when you stop

Leave it running, and say:

- 🌙 **“Look into this tonight.”** It looks things up and writes while you sleep. In the morning the result waits for you.
- 🔔 **“Tell me when the build is done.”** And you stop checking.
- 🤝 **“I promised Dana the numbers by Friday.”** A draft waits for you before it is due.
- 🎓 **“Let me show you how I do it.”** It watches you do it once and writes down the steps. You read them and say yes. Next time, just say its name.
- 📋 **“And after that, sort my downloads.”** It goes into the queue. Nothing gets lost, not even when Krys is closed in the middle: the list of tasks has it, on every device.

## Can I trust it with my screen?

- **You choose how much it asks.** From the start it works on its own: what you ask for is done without more questions, and Krys itself decides when something is worth asking. Under Abilities you can make it ask before risky steps, once per request, or before every single step.
- **You can see what it did,** and undo some of it, such as a changed setting. A message that was sent stays sent.
- **There is no Krys server.** What you ask, and the screen when it has to look, goes straight to the AI you chose. Your voice goes to OpenAI, or to your phone’s own speech service. No account with us, no ads, no tracking.
- **Your memory is yours.** Your devices share it, encrypted, through your own Google Drive, and only if you connect it. Read it, correct it or erase it at any time.

[The privacy policy](https://ofear.github.io/krys/privacy.html) says the rest in plain words.

## Start in three steps

**1. Download it**

| Android 8+ | Windows | Mac | Linux |
|---|---|---|---|
| [Krys.apk](https://github.com/Ofear/krys-code/releases/latest/download/Krys.apk) | [Krys-Setup.exe](https://github.com/Ofear/krys-code/releases/latest/download/Krys-Setup.exe) | [Apple chip](https://github.com/Ofear/krys-code/releases/latest/download/Krys-mac-arm64.dmg) · [Intel](https://github.com/Ofear/krys-code/releases/latest/download/Krys-mac-x64.dmg) | [AppImage](https://github.com/Ofear/krys-code/releases/latest/download/Krys-linux-x86_64.AppImage) · [.deb](https://github.com/Ofear/krys-code/releases/latest/download/Krys-linux-amd64.deb) |

Krys comes from here and not from an app store, so your device warns you the first time. On Android, allow the install. On Windows, press *More info*, then *Run anyway*. On a Mac, open it once, then press *Open Anyway* under System Settings, Privacy & Security.

**2. Connect an AI**

> [!IMPORTANT]
> A ChatGPT, Claude or Gemini **subscription does not work here**. Krys needs pay-as-you-go access, and that is a separate thing.

- **The easy way:** press **Continue with OpenRouter** in Krys and sign in. One account for most AI models, and nothing to copy.
- **Your own key:** make one at [OpenAI](https://platform.openai.com/api-keys), [Claude](https://platform.claude.com/settings/keys) or [Gemini](https://aistudio.google.com/apikey), and paste it into Krys. On a computer, talking out loud needs the OpenAI one.

**3. Tap the crystal and talk.** In Hebrew, English or another language. Or type.

**What it costs:** Krys is free. You pay the AI service for what you use, and Krys shows you how much, for each day and each kind of work. A live spoken conversation costs about 5 cents a minute, plus what the AI needs for the tasks you give it. For the work it does by itself, you can set a monthly limit.

## How Krys works

```mermaid
flowchart TD
    you(["🗣️ You talk or type"])
    voice["🎙️ Speech<br>OpenAI, or the phone's own"]
    ai["🧠 The AI you chose<br>OpenAI · Claude · Gemini · OpenRouter · your own"]
    drive[("☁️ Your Google Drive<br>encrypted, only if you connect it")]
    other["📱💻 Krys on your other device"]

    subgraph krys["💎 Krys, on your device"]
        crystal["The crystal<br>hears you, answers you"]
        core["The request<br>your words + what Krys remembers"]
        check{"Do you want to be<br>asked here?"}
        tools["Krys does it<br>looks, clicks, types, opens apps, uses your services"]
        memory[("Memory<br>people, promises, past talks")]
    end

    you -->|1| crystal
    crystal <-->|sound and words| voice
    crystal --> core
    memory <--> core
    core -->|2 · the question| ai
    ai -->|3 · the next step| check
    check -->|no| tools
    check -->|yes, and you agree| tools
    tools -->|4 · what happened| ai
    ai -->|5 · the answer| crystal
    memory <--> drive
    drive <-->|memory and tasks| other

    classDef mine fill:#8ff0f2,stroke:#2b8f93,color:#04161c
    classDef ask fill:#ffd479,stroke:#a8761a,color:#241700
    classDef out fill:#c9bcff,stroke:#6a55c9,color:#160c3a
    style krys fill:transparent,stroke:#2b8f93,stroke-width:2px
    class crystal,core,tools,memory mine
    class check ask
    class you,voice,ai,drive,other out
```

Steps 3 and 4 repeat until the job is done. The yellow check follows what you chose under Abilities. With “Only what matters”, the setting from the start, no fixed rule stops a step: Krys decides by itself when to ask you.

---

<details>
<summary><b>For developers</b></summary>

&nbsp;

| Folder | What is there |
|---|---|
| [`pc/`](pc) | The computer app, in Electron. `npm install`, then `npm start` |
| [`android/`](android) | The phone app, in plain Java. `gradle :app:assembleDebug` |
| [`ci/`](ci) | Tests that drive the real apps. A version goes out only after they pass |
| [`docs/`](docs) | The two pictures above: the app’s own crystal and card, in drawn windows. `node docs/record.js` makes them again |

**Where each part of the diagram lives**

| Part | Computer, in [`pc/src/`](pc/src) | Phone, in [`android/…/companion/`](android/app/src/main/java/dev/ofir/companion) |
|---|---|---|
| The crystal and the request | `main.js` | `CompanionService.java` |
| Speech | `live.js`, `realtime.js` | `LiveLine.java`, `RealtimeVoice.java`, `Voice.java` |
| The AI | `chat.js`, `providers.js` | `ChatClient.java`, `Provider.java` |
| Need your yes? | `guard.js`, `permit.js` | `Guard.java`, `Permits.java` |
| Doing the step | `tools.js`, `deskdive.js`, `portal.js`, `mcp.js` | `PhoneTools.java`, `ScreenService.java`, `Links.java` |
| Memory | `brain.js`, `mind.js`, `history.js` | `Brain.java`, `Mind.java`, `History.java` |
| Tasks and goals | `tasks.js`, `ahead.js` | `Tasks.java`, `Goals.java` |
| Google Drive and your other device | `sync.js`, `reach.js` | `Sync.java`, `Reach.java` |

Krys also connects to MCP services and to other AI agents, works with a model on your own computer through any OpenAI-style address, and Claude on your computer can ask Krys for help.

</details>

Something does not work? [Tell me](https://github.com/Ofear/krys-code/issues/new). The page is public, so leave out anything private.

<p align="center"><sub>Made by Ofir</sub></p>
