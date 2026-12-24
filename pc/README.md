# Krys for PC

A floating crystal for Windows and Linux that answers by voice or text, sees the screen and can use the mouse and keyboard.

- `npm install`, then `npm start` to run it; `npm test` for the unit tests; `bash test/e2e.sh outdir` for the full test on a virtual desktop
- `npm run dist:linux` and `npm run dist:win` build the downloads
- `src/main.js`: windows, conversation, tray and shortcut. `src/chat.js`: the AI providers. `src/realtime.js`: OpenAI voices
- `src/tools.js`: what the AI may do, and when it has to ask. `src/guard.js`: what counts as risky
- `src/mind.js`: the shared conversation, memories and character, and how two copies merge. `src/sync.js`: the encrypted GitHub gist. `src/brain.js`: this PC's copy. The phone has the same three in Java, and `test/sync.test.js` runs both against each other
- `src/deskdive.js`: talks to DeskDive 0.4.2, bundled in `bin` (MIT or Apache-2.0, checked against its published SHA256SUMS). It starts for one request and stops after it
- `ui/`: the screens. The settings page is shared with the phone app; `crystal.js` is generated from the phone's `crystal.glsl` and `Gem.java`

DeskDive does not reliably hold clicks for approval when another app drives it, so the asking happens here. On click targets the app relies on the AI's own description of what it is clicking.
