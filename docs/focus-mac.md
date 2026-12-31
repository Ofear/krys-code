# The keyboard on a Mac: fixed

State on 2026-12-31. All seven cases of `pc/test/focus-desk.js` pass on GitHub's Mac (macos-15-intel).

## How it works

1. At a click in Krys' box or crystal, Krys asks the system which app is right behind it (`lsappinfo visibleProcessList`).
2. When the box lets go, and Krys is still in front (`lsappinfo front`), it puts that app in front again (`NSRunningApplication.activateWithOptions`, called through `osascript`). This takes about 0.3 seconds.

`app.isActive()` must not be used for this: it said no while the system had Krys in front.

## What happened before

`pc/test/focus-desk.js` presses real keys and clicks with a real mouse on GitHub's Mac (macos-15-intel).

| Case | Result |
|---|---|
| The other app has the keyboard | pass |
| A click in Krys' box brings the keyboard to it | pass |
| An answer appearing never takes the keyboard | pass |
| The keyboard button works | pass |
| Closing the box gives the keyboard back | **fail** |
| After pressing Yes, typing goes to the app in front | **fail** |
| After a question is sent, typing goes to the app in front | **fail** |

## Cause

A click in Krys' box makes Krys the active app (`app.isActive()` is true, and the system names Krys as the process in front). It stays active after the box closes, so the keys go nowhere.

Krys' windows are made with `type: 'panel'`. Electron adds the "does not activate" style to such a window only at run time (`electron_ns_panel.mm`), and the click activates the app anyway. Electron's `setFocusable(false)` says in its own source that there is no known way to take the keyboard from a window that has it.

## Ways that did not work, each on GitHub's Mac

1. `caption.setFocusable(false)` (the code of 4.12): the keyboard stays with Krys.
2. Hide the box and show it again without the keyboard (the Linux way): Krys stays the app in front.
3. `app.hide()`: Krys leaves the front, but the system puts another process in front (pid 409), not the app the user was in. The crystal is hidden.
4. `app.hide()`, then show the crystal at once: the crystal stays hidden.
5. `app.hide()`, then show the crystal after 400 ms: the crystal is back, the keys still do not reach the user's app.
6. `app.setActivationPolicy('prohibited')`, then `'accessory'`: another process in front, crystal hidden.

The last four were measured in one run where the check of the typed keys was not reliable, so they show what each call does to the windows, not a final verdict.
