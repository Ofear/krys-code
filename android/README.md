# Krys

A floating crystal for Android that answers by voice or text, using Claude, OpenAI, Gemini, OpenRouter or your own OpenAI-compatible server. It draws over other apps, so glasses that mirror the phone show it too.

- `Krys.apk`: installable build (Android 8 or later)
- `build.sh`: rebuilds it on Ubuntu; required packages are listed at the top of the script
- `res/raw/crystal.glsl`: the ray-traced crystal. Colours are in `tint`, lighting in `studio`; the cut is in `Gem.java`
- `CrystalView.java`: runs it on the GPU. `Figure.java` is a simpler drawn crystal for phones that can't
- `Recorder.java`, `Endpoint.java`: record one question for automatic language detection
- `assets/ui`: the settings page, the same files as the PC app's `ui` folder; `SettingsActivity.java` answers its requests
- `CompanionService.java`: overlay, listening, speaking. The character's instructions are in `system()`
- `Mind.java`, `Sync.java`, `Brain.java`: the conversation, memories and character shared by all devices, and the encrypted GitHub gist that carries them. The format must stay the same as the PC app's `mind.js` and `sync.js`
- `Provider.java`: the list of providers. A new OpenAI-compatible one is a single line
- `ChatClient.java`: streaming client for the three request formats, with web search where offered
- `Voice.java`: the phone's voice or an OpenAI one; `RealtimeVoice.java`, `WebSocket.java` and `Player.java` stream the latter. Male/female wording is in `Prefs.persona()`
- `ScreenService.java`: Android accessibility bridge that reads the screen and taps, scrolls and types
- `ToolSpecs.java`: what the AI is told it can do; `PhoneTools.java`: how each action is carried out
- `Guard.java`: which taps, apps and links need the user's yes. Enforced in code, not by the AI
- `test/`: client tests against a mock server, and desktop renderers for both crystals

It compiles against API 23 and targets API 28, so it isn't ready for Google Play. `debug.keystore` is a throwaway key: keep it so new builds install over the old one, and don't use it for release.

API keys are encrypted with the phone's Keystore, and each is sent only to its own provider. Conversation and memories are shared across providers, so whichever one is thinking receives them. Screen text and screenshots go to the chosen AI only while it works on a request that needs them, and are not kept in the conversation. With an OpenAI voice, the text of each answer goes to OpenAI too. "About you" goes to whichever one you ask. Questions are transcribed by the phone's own speech service, or by OpenAI when the language is set to Automatic; the recording then goes to OpenAI whichever provider answers.
