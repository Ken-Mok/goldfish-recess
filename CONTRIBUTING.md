# Contributing to Goldfish Recess

Bug reports, playtest notes and focused changes are welcome. Keep game text in Traditional Chinese Cantonese and developer documentation in English. Use the [glossary](CONTEXT.md) for the game's terms and see the [project instructions](AGENTS.md) for controls and test coverage.

## Set up and play offline

Open `index.html` directly from a checkout or extracted source ZIP. Keep its folders beside it. Solo parties and practice work from this file without a server.

For development, use Node.js 22 or later and run these commands from the source folder.

```sh
npm ci
node --test
node tools/build.mjs
```

The build produces `dist/goldfish-recess.html`, a single file you can open offline. See [Build and verify](README.md#build-and-verify) for more on the outputs.

## Choose checks for your change

| Change | Start here |
| --- | --- |
| Documentation | Check relative links and heading anchors in a fresh checkout. |
| Rules, scoring or movement | Run the relevant Node tests, such as `node --test tests/game.test.js` or `node --test tests/yard.test.js`. Use the [seeded comparison](docs/playtest.md#seeded-playthrough-results) for a balance change. |
| Menus, keyboard, gamepad or offline play | Run `tests/browser_smoke.py` against the source and standalone file. |
| Phone controls or layout | Run `tests/touch_play.py` offline. For shared or online controls, also run `tests/online_touch.py` with the local server. |
| Rooms or connections | Run the local direct and server checks below. See the [project instructions](AGENTS.md#developing-the-game) for targeted movement and room lifetime checks. |
| Build or assets | Run `node --test tests/build.test.mjs` and the offline browser smoke. |

For browser checks, follow the [Chromium setup](README.md#chromium-browser-checks) to create `.venv` with Python 3.13 or 3.14, install the [pinned requirements](requirements-browser.txt) and install Playwright's Chromium. Pick the suites you need and let each one exit before starting the next. These offline suites use files from the source folder and its build.

```sh
.venv/bin/python tests/browser_smoke.py
.venv/bin/python tests/touch_play.py
```

For room checks, run `npm start` in one terminal and leave it running on loopback. In a second terminal, run the relevant suites one at a time against the local address. Stop the server when finished.

```sh
.venv/bin/python tests/direct_play.py http://127.0.0.1:46734/
.venv/bin/python tests/online_smoke.py http://127.0.0.1:46734/
.venv/bin/python tests/online_smoke.py http://127.0.0.1:46734/ --server
.venv/bin/python tests/online_touch.py http://127.0.0.1:46734/
```

[Game checks](.github/workflows/ci.yml) runs the Node tests, seeded comparison, build and offline Chromium smoke in CI. See the [WebKit setup](README.md#optional-webkit-checks) for optional cross-browser coverage and the [operations guide](docs/vercel.md) for release verification.

## Report a bug safely

Search the [public GitHub issues](https://github.com/Ken-Mok/goldfish-recess/issues) first. For a new report, choose **Bug report** in the [issue chooser](https://github.com/Ken-Mok/goldfish-recess/issues/new/choose). Give the device and OS, browser version, orientation, game, connection mode, repeatable steps, expected behaviour and observed behaviour.

Posts and attachments are public. Remove room links, codes and QR images, IP addresses, WebRTC connection details, personal information and credentials before sharing. Review screenshots and error excerpts for the same details. Use phrases like “the guest joined the room” in place of the invitation. Keep work local when the reproduction can't be shared safely. Use the [ignored local tracker](docs/agents/issue-tracker.md) for internal tickets and drafts.

Keep the game's characters, art, music and designs original. The [code and assets notes](README.md#code-and-assets) describe the bundled font and QR library licences.
