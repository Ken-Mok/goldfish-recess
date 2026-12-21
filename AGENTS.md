# Goldfish Recess

Use Cantonese in Traditional Chinese for conversations and game text. Write project documentation in English. Keep all characters, art, music and game designs original.

## Developing the game

- Open `index.html` directly. Preserve file-URL support and offline play. Use local assets and browser APIs.
- Keep simulation code independent of the DOM. Use a seeded random source for game events so that tests can replay a round.
- Keep one human player per device in all 18 games. Test solo play against three computers and online rooms for two to four players on separate devices. Check keyboard, gamepad and touch controls. Keep the menus usable with the keyboard alone.
- Install dependencies with `npm ci`. Run `node --test` and `node tools/build.mjs` after changes. Run the browser checks in the README when changing play or controls.
- For phone controls, run `tests/touch_play.py` offline and `tests/online_touch.py` against the room server. Preserve independent touches and keep visual movement between network updates separate from game rules.
- Bind inputs to the assigned WebSocket or WebRTC channel. Keep private keys and peer descriptions out of links, logs and public room state. Run `tests/direct_play.py` and `tests/online_smoke.py` against `npm start` for network changes. Repeat the smoke test with `--server`. Use `tests/online_moves.py` for the beach, lights and memory, and `tests/online_party.py` for connection lifetime or scoring changes.
- Keep the Vercel website and WebSocket endpoint on the same origin. See [Vercel operations](docs/vercel.md) for deployment and smoke checks.
- Run commands from this repository. Use `rg` and `rg --files` for searches. Run ShellCheck on any Bash or POSIX shell script you change.

## Agent skills

### Issue tracker

Use local Markdown files under `.scratch/`. See [issue tracking](docs/agents/issue-tracker.md).

### Domain docs

This is a single game. Read [the glossary](CONTEXT.md) and follow [domain documentation](docs/agents/domain.md).
