<p align="center">
  <a href="https://ofear.github.io/krys/"><img src="docs/krys.webp" width="100%" alt="The Krys crystal listens to the question “What’s new in this version?”, thinks, and answers. Then its voice is muted and the answer goes on as text."></a>
</p>

<p align="center">
  <a href="https://github.com/Ofear/krys-code/releases/latest"><img src="https://img.shields.io/github/v/release/Ofear/krys-code?label=newest&color=a08bff&labelColor=0d1220" alt="Newest version"></a>
  <a href="https://github.com/Ofear/krys-code/actions/workflows/build.yml"><img src="https://img.shields.io/github/actions/workflow/status/Ofear/krys-code/build.yml?branch=main&label=tests&labelColor=0d1220" alt="Tests"></a>
  <a href="https://github.com/Ofear/krys-code/releases"><img src="https://img.shields.io/github/downloads/Ofear/krys-code/total?color=8ff0f2&labelColor=0d1220" alt="Downloads"></a>
</p>

<h3 align="center">
  <a href="#get-krys">Get Krys</a> &nbsp;·&nbsp;
  <a href="https://ofear.github.io/krys/">Spin the crystal</a> &nbsp;·&nbsp;
  <a href="https://github.com/Ofear/krys-code/releases">What’s new</a>
</h3>

Tap the crystal and talk, in Hebrew, English or another language. Krys answers out loud or in text, looks at your screen when you ask it to, and can do the clicking for you. It is the same Krys on your phone and your computers, with one memory.

## Things to say to it

> “What does this error on my screen mean?”

> “Turn the volume down to thirty and set a timer for the pasta.”

> “I told Dana I’ll send her the numbers tomorrow.” &nbsp;*It remembers the promise, and has a draft ready before it is due.*

> “Let me show you how I do it.” &nbsp;*Do it once. Next time, just say its name.*

> “תזכור שאני אוהב קפה בלי סוכר”

## What it can do

| Krys can | How |
|---|---|
| 🎙️ **Talk** | A live conversation where you can both talk at once, or take turns. Or just type. One press mutes it. |
| 👀 **See and use the screen** | It looks when your request needs it, then taps, scrolls and types. |
| 🧠 **Remember** | You can see every memory, correct it and erase it. |
| 📎 **Read your files** | Pictures, PDFs and Word files, scanned pages too. |
| 🔌 **Connect** | MCP services, and other AI agents that you add yourself. |
| 🧾 **Show its work** | A list of what it did, with an Undo where that is possible. |

## Get Krys

| Your device | Download |
|---|---|
| **Android** 8 or later | [Krys.apk](https://github.com/Ofear/krys-code/releases/latest/download/Krys.apk) |
| **Windows** | [Krys-Setup.exe](https://github.com/Ofear/krys-code/releases/latest/download/Krys-Setup.exe) |
| **Mac** | [Apple chip](https://github.com/Ofear/krys-code/releases/latest/download/Krys-mac-arm64.dmg) or [Intel](https://github.com/Ofear/krys-code/releases/latest/download/Krys-mac-x64.dmg) |
| **Linux** | [AppImage](https://github.com/Ofear/krys-code/releases/latest/download/Krys-linux-x86_64.AppImage) or [.deb](https://github.com/Ofear/krys-code/releases/latest/download/Krys-linux-amd64.deb) |

Then choose who does the thinking: **OpenAI, Claude, Gemini, OpenRouter**, or an address of your own. You bring your own key, and pay that service directly. The live conversation needs an OpenAI key.

## You stay in charge

```mermaid
flowchart LR
  You(["You"]) <--> Krys{{"Krys, on your device"}}
  Krys <--> AI["The AI you chose"]
  Krys --> Ask{"Does it matter?"}
  Ask -- "no" --> Do["Does it"]
  Ask -- "yes" --> OK["Asks you first"]
  Krys <-. "encrypted" .-> Drive[("Your own Google Drive")]
```

- **It asks before what matters:** paying, deleting, installing, and sending something you did not ask for. You can make it ask more often, up to before every step.
- **No Krys server.** No account to open, no ads, no tracking.
- **Your devices stay in step** through one hidden, encrypted folder in your own Google Drive, and only if you connect it.
- **Screen memory is off** until you turn it on.

More in the [privacy policy](https://ofear.github.io/krys/privacy.html).

## Look inside

| Folder | What is there |
|---|---|
| [`pc/`](pc) | The computer app, in Electron. `npm install`, then `npm start` |
| [`android/`](android) | The phone app, in plain Java. `gradle :app:assembleDebug` |
| [`ci/`](ci) | The tests that drive the real apps on Android, Windows, Mac and Linux. A version goes out only after they pass |
| [`docs/`](docs) | The moving picture above, made from the app’s own crystal. `node docs/record.js` makes it again |

Found a problem? [Tell me](https://github.com/Ofear/krys-code/issues/new). The page is public, so leave out anything private.

<p align="center"><sub>Made by Ofir</sub></p>
