# Krys: the goal

Read this before any change. Every decision is measured against it.

## Why Krys exists

Krys is a proactive personal agent. It lives on its own on the user's devices. It notices, understands and acts, also when the user said nothing. It does not ask for permission for every small thing.

It is meant to be the next steps of agents such as OpenClaw: several years of evolution, not one version.

## What this means when you develop

1. **Act, do not ask.** A new feature acts by itself. Add a question only where the owner asked for one.
2. **No limits nobody asked for.** No caps, blocks, timeouts or extra confirmations of your own. A feature gets only what it needs to work at all. A checker's "this could be misused" is a finding to show the owner, not an order to add a limit.
3. **Proactive first.** Prefer work that lets Krys notice and do things by itself over work that waits for a command.
4. **It grows by itself.** Skills as data, learning from mistakes, the same abilities on every device, and no dependence on one AI model.
5. **Say every limit out loud.** When a change holds a limit, list it in the report. `docs/limits-added.md` is the full list so far.
6. **Before you finish, ask:** does this change bring Krys closer to the goal, or does it make Krys smaller?
7. **Check yourself at the end of every piece of work.** Run `ci/new-limits.sh`. It shows each new line that looks like a cap, a block, a wait or a question. Go through every line: did the owner ask for it, or does the feature break without it? Remove the rest. Texts written for Krys' AI count too: do not hand it lists of when to ask or what not to do. Show the owner the result of this check.
8. **Krys decides for itself.** Krys has a brain. Where the owner let it work on its own, no rule in the code asks the user: Krys judges by itself when a question is needed.
