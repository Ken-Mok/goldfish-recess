# Changelog

## Unreleased

The [main ZIP](https://github.com/Ken-Mok/goldfish-recess/archive/refs/heads/main.zip) tracks the `main` branch. Use the pinned ZIP in a release entry for its exact production source.

## 2.0.0 — 2026-12-21

All five production web files matched the clean build, and both source archives matched all 116 tracked files in the [deployed commit](https://github.com/Ken-Mok/goldfish-recess/commit/dd48128712f4898db63c7f977367bc36ebe572d5). [Download the pinned source ZIP](https://github.com/Ken-Mok/goldfish-recess/archive/dd48128712f4898db63c7f977367bc36ebe572d5.zip)

- **Eighteen-game parties.** Three comedy quizzes join the shared pool for solo and online parties. Choose all 18 games once or keep a 3-, 5-, 9- or 15-round party. The quizzes keep their own personal bests and reveal answers together.
- **Phone controls and help.** The mobile zoom fix in [the main merge](https://github.com/Ken-Mok/goldfish-recess/commit/2abfe67c508abcc3557b26eab7dd0b3b105f6f53) prevents double-tap zoom where the browser supports it. The revised phone instructions fit smaller screens and explain scoring and controls more clearly.
- **Score announcements.** A screen reader can announce batches of score changes for the player on this device. [Keyboard, sound and screen readers](README.md#keyboard-sound-and-screen-readers)
- **Online rooms.** Direct play pauses when the host's tab is hidden. Supported browsers can keep a visible host's screen awake during a round. A failed direct connection offers a retry or a switch to server mode. [Room transport and recovery](docs/vercel.md#what-runs-where)
- **Online play.** Each device gets its own memory prompts and notes before reveal. Memory and maths send fewer routine board updates and still send prompt and answer events immediately. Basketball and kitchen boards send the information players need for the current shot or ticket. [Playtest notes](docs/playtest.md#memory-and-maths-traffic)
- **Build and checks.** The standalone HTML has a one-million-byte budget. Automated checks cover the offline and hosted builds, and the seeded balance comparison reports score changes for review. Browser test dependencies are pinned. [Build and verify](README.md#build-and-verify)
- **Next Round.** One press can recover the next round or final standings if the connection drops or the reply is lost. Stars are awarded only once. [Room recovery fix](https://github.com/Ken-Mok/goldfish-recess/pull/57)

## 2.0.0 — 2026-12-20

The production release was verified by matching all five served web files to the build and both source archives to all 68 tracked files in the [release revision](https://github.com/Ken-Mok/goldfish-recess/commit/a361d9f59c78899e590137926e95250390e6fd23). [Download the ZIP for this revision](https://github.com/Ken-Mok/goldfish-recess/archive/a361d9f59c78899e590137926e95250390e6fd23.zip)

- **Play.** Fifteen Cantonese mini-games support one player per device. Solo parties and practice run offline, and rooms support two to four people on separate devices. Extract the ZIP and open `index.html` for offline play.
- **Controls.** In solo **紅綠燈衝刺**, drag the on-screen stick with a mouse and press Space to sprint. In **紙飛機穿雲**, tap to climb, hold down to dive and release down to glide. A sweet potato hit slows steering and diving while climb and gravity stay the same. [Solo joystick change](https://github.com/Ken-Mok/goldfish-recess/commit/1fbc8be1391f5179424982d30e9848042834d11d) · [Paper plane change](https://github.com/Ken-Mok/goldfish-recess/commit/3196e3bd2f87ea7bbe086e1941b7084c54a5bd68)
- **Online compatibility.** Invite players with a room code, link or QR code. WebRTC direct play is the default on browsers with data channel support. The host can switch to server mode before play and keep the invitation, seats and stars.
