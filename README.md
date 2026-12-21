# Goldfish Recess · 金魚小息派對

<a href="https://goldfish-recess.vercel.app/"><img align="right" src="docs/play-qr.png" width="164" height="164" alt="Scan to open Goldfish Recess on your phone"></a>

**[Play in your browser](https://goldfish-recess.vercel.app/)** · [Download the main branch as a ZIP](https://github.com/Ken-Mok/goldfish-recess/archive/refs/heads/main.zip) · [Changelog and verified release ZIP](CHANGELOG.md)

Play 18 Cantonese mini-games with four original classmates at a seaside school. Play solo against three computer classmates or join a room for two to four people. Each person uses their own device.

Scan the QR code for the title screen. Choose **一個人玩** for one player or **連機對戰** to invite friends. The QR code inside a room takes friends straight to that room.

To play offline, extract the ZIP and open [index.html](index.html) in a browser. Keep the folders beside it.

## Privacy for families

The game has no accounts, chat, ads or tracking scripts. It doesn't use your camera or microphone. Scan QR codes with your phone's camera app.

- **Keep invitations private.** Anyone with a room link, QR code or six-character code can take a free lobby seat. Invitations can be forwarded.
- **Use WebRTC 直連 with a trusted host.** Their device receives moves, knows hidden answers and reports scores. Host and guest may learn each other's IP address in the lobby. Cloudflare's [STUN service](https://www.rfc-editor.org/rfc/rfc8489#section-2) sees the public IP address of devices that contact it.
- **Ask for Vercel 伺服器 before joining** if you don't trust the host. Vercel calculates scores without connecting players directly.
- **In [both modes](#choose-a-connection)**, Vercel handles [IP addresses](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for) and may keep [request logs](https://vercel.com/docs/logs/runtime). The game uses addresses to limit connection attempts and temporarily saves seats and scores for [room recovery](docs/vercel.md#what-runs-where). Your tab can save a rejoin key.

Your browser can save the **record book, sound and hand settings** on this device. To erase them, leave the room, close the game tabs and clear site data for `goldfish-recess.vercel.app` in your browser settings. [Downloaded copies](#solo-and-offline-play) may store records separately. Clearing local data doesn't erase the room.

## Invite friends

1. Choose **連機對戰**, select **WebRTC 直連** or **Vercel 伺服器** and press **開新房間**. Each player needs a browser on their own device. Guests automatically use the host's choice.
2. Show friends the room QR code. Tap **撳碼放大** to enlarge it and watch the player count update. Scanning and opening this code joins the room directly. For friends elsewhere, send **複製邀請連結**. They open it and select **連機對戰** on the title screen to join the room shown on the button. They can also enter the six-character code under **加入房間**.
3. With two to four players, the host selects a game or a random series of 3, 5, 9, 15 or 18 rounds. Computer players fill empty seats. Start with **開始派對**. Everyone selects **準備好** before each round.
4. The host advances from results to the next game or the awards ceremony. **返回房間** keeps the same invitation for the next party.

The site is public. New players can join only while the room is in the lobby.

## Choose a connection

**WebRTC 直連** is selected each time you open the room creator on a supported browser. The host's device runs the game and connects directly to each friend. Keep that tab in front. During countdown and play the host asks a supported browser to keep the screen awake. The device can refuse or cancel this, for example to save battery. Play continues without it. Check the screen yourself on a phone that dims. In a full room the host sends the board to three devices. Vercel still serves the site, arranges the connections, manages seats and records the party's stars. The game uses data channels only. It never asks for the camera or microphone.

When the host's browser reports that the game is hidden, the countdown or round pauses for everyone. Return to the same tab to resume and press the controls again. A guest switching tabs releases their own controls while play continues. **房主暫時離開，遊戲暫停緊** confirms a pause. **等緊房主傳送最新畫面…** means the guest is waiting for an update and the clock may still be running.

The host and each guest may learn [each other's IP address](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidate/address) during setup in the lobby. A [Cloudflare STUN server](https://developers.cloudflare.com/realtime/turn/) helps devices find a direct route. Some networks block it.

**Vercel 伺服器** runs the game on Vercel and avoids direct connections between players. Choose it if you prefer a server to calculate scores, or if the host's browser has no WebRTC support. If someone cannot connect in a direct room, try **再試直連**. The host can select **改用 Vercel** in the lobby or before a round. The invitation, seats and stars stay the same. The game waits for the host to make this choice.

When a guest drops out during play in either mode, the game releases the joystick and buttons immediately. It waits 1.5 seconds before a computer takes over. A short reload therefore keeps the next move in the player's hands. Reload the original tab within 45 seconds to reclaim a reserved seat. The invitation contains only the room code. The rejoin key stays in tab storage. **離開房間** gives up your seat immediately. If the host leaves, another player becomes host. A direct game can keep running through a brief signaling interruption. Losing or reloading the host tab restarts just the unfinished round. In a server game, play continues.

### Multiplayer data use

On 20 December 2026, two test parties of four browser players each ran all 15 games with brief scripted inputs.

| Session | Time to last round result | WebSocket bytes, sent + received | WebRTC bytes, each send counted once |
| --- | --- | ---: | ---: |
| Public site, WebRTC 直連 | 8 min 41 s | 209,108 | 64,051,528 |
| Local server, server mode | 8 min 44 s | 85,879,836 | 0 |

In direct play, the WebRTC total includes board updates from the host and controls from the guests. The separate WebSocket total covers connection signalling and room messages. In server mode, WebSocket traffic includes both gameplay and room messages.

These historical totals add up the message contents across all four browsers. They exclude page downloads, protocol overhead and retransmissions. Later game versions and different play patterns can change the totals. A phone's data meter tracks one device, and hosting bills use the provider's own usage figures. [Original playtest results](docs/playtest.md#four-player-session-results)

In a full direct room, the host sends a board update to each of three guests. Each guest mainly sends their own controls and receives one stream of updates, so the host usually uploads more. The separate local tests at `fe446a4` measured traffic by seat in both modes. [Per-device playtest results](docs/playtest.md#four-device-sample-before-the-quiz-additions) · [Per-game CSV](docs/traffic-15.csv)

## Solo and offline play

Choose **一個人玩** and pick your classmate and computer difficulty. Start a party of 3, 5, 9, 15 or 18 rounds, or use **自由練習** to choose and replay one mini-game. Both options work offline. You can also [build a self-contained offline file](#build-and-verify).

**爆笑中文版**, **爆笑英文版** and **爆笑常識版** are quizzes you can play in **自由練習** or select as a single room game under **指定一關**. They also appear in shuffled parties. A full 18-round party plays each game once, while shorter parties draw distinct games from the same pool. Each quiz draws ten questions from its own bank of 100 and saves a separate personal best. Choose A, B or C within eight seconds, then read the 3.2-second reveal. The English edition explains its English wordplay in Cantonese. The Facts edition explains each answer before its Cantonese gag. A single correct player gets the spotlight. Room screens show who has locked a choice, then show the choices, answer and points at reveal. Use a trusted direct host. Every copy includes the offline question banks. [Facts editorial references](docs/facts-quiz-sources.md)

Browsers [handle saved data for local files differently](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage#description). If your browser shows local storage in its developer tools, open the downloaded game, delete only the `goldfish-recess.v1` entry for that file and reload before playing again. This resets the record book and settings together.

## Controls

Each device has one controller. Your keys stay the same in a room, whichever seat you get. A gold **你** marks your character and score. The other three players remain visible.

| Games | Keyboard | Action | Trick or block |
| --- | --- | --- | --- |
| Eleven games with a 360° stick | WASD or arrow keys | Space | E where available |
| 紙飛機穿雲 | A and D or left and right to steer, S or down to dive | Tap Space to climb | E |
| Memory, maths and rhythm | A or left for the left prompt, D or right for the right prompt | W, up or Space for the centre prompt | S or down |
| All three comedy quizzes | A or left for choice A, D or right for choice C | Space for choice B |  |

In solo **紅綠燈衝刺**, you can also drag the on-screen joystick with a mouse and press Space to sprint.

On a gamepad, use the D-pad or left stick for movement, A for action and B for tricks or blocks. The game uses the first connected gamepad reported by the browser. In the three comedy quizzes, left, the A button and right map to choices A, B and C.

**On a phone**, the strip under the field shows your place in this round and a short cue. In solo play or a room, tap **手掣調位** before a round to swap the controls between hands. Your browser remembers the choice when storage is available. Friends in the same room can each choose a different layout.

Turn the phone sideways to play with your thumbs on either side of the field. In portrait the controls sit below it. Turning the phone releases existing touches. Lift your fingers and press the new controls.

- The joystick starts on the left. A small push moves slowly. Push to the rim for full speed. Return to the centre or lift to stop steering. The player marker stays below the gun in 水珠射氣球.
- In **紙飛機穿雲**, the plane glides down on its own. Push down to dive, then release to resume gliding. Steer left or right while tapping **飛高** with your other thumb. Holding the button gives one climb. Tap again to climb higher.
- On the beach, tap **吹泡泡** or pick up a ball and tap **掟**. In 水珠射氣球 hold **發射** to fire while steering. Each finger keeps its own action until lifted, so drifting onto **整** never spends a trick. A red **擋** lets you block during a recharge.
- In 龍舟爭霸 look for forming currents. Move close to another boat to splash it. In 炸彈傳傳傳 hold **傳彈** and run to a rival. The action becomes **開盾** with empty hands. In 操場神射手 pick up a ball or tap **偷波** near a holder. Hold **儲力** until the white marker reaches green, then release. Aim for yellow for three points.
- Follow your ticket in 小食部出餐 by running to ingredients, then go to the green counter. In 寶箱點分 keep holding at the chest and release if a skull appears.
- Quiz choices stay in A, B, C order for both hand settings. Other three-way answers always read left, star, right, even when the hands are swapped. In 黑板記憶王 you can see how many taps were accepted while the choices stay private until reveal.

Use arrows and Enter for menus. Tab also moves through input fields and lists. Esc, P and gamepad Start pause a solo round. Changing tabs also pauses solo play. Online, a back button or Esc opens a leave prompt while the other players keep playing.

The [glossary](CONTEXT.md) describes scoring, ties, room ownership and personal records. The record book stays in browser storage on each device. Without storage, records last for the current page.

## Sound and difficulty

Tap the yellow **開聲** speaker to hear a two-note confirmation. Choosing a mode also starts the music unless you previously muted the game. A guest who scans straight into a room can use the same speaker in the lobby. Tap the active speaker to mute. The browser remembers this preference when storage is available.

After an interruption, the game tries to resume audio when you return. If the speaker is still yellow, tap it again. If the icon shows playback but you hear nothing, check the tab's mute setting, the device's media volume and its audio output. On supported devices, explicitly enabling sound requests a media playback session. Muting restores the previous session type. Music pauses for the sound cues in 黑板記憶王, 小息節拍隊 and 紅綠燈衝刺.

Choose **輕鬆**, **普通** or **高手** in the setup screen or as the host of a room with fewer than four players. Easy opponents never initiate optional tricks. They still play the game, including passing bombs. Expert opponents react faster and make fewer mistakes. The same points and controls apply at every level.

## Keyboard, sound and screen readers

Use arrow keys and Enter to choose a mode and a game. Tab moves between controls. During a round, use the keys shown in its instructions. Arrows or WASD steer in movement games. Space performs the star action. The help panel lists the keys for choices and tricks. Esc pauses a solo round or opens the leave prompt in a room.

The screen reader's polite score status says how much **your seat** gained or lost and your new total in Cantonese. Changes close together are combined. A burst that returns to the same total stays quiet. Score updates wait through countdowns, critical warnings and sealed prompts, and pending updates are cleared for results. The game's speaker controls music and effects independently of your screen reader's voice. Use the game speaker or a keyboard gesture to enable browser audio if needed.

The field is a labelled canvas. Its moving objects, positions and timing cues have no equivalent navigable controls or descriptions for a screen reader. Keyboard instructions, game audio and score status help with feedback. They provide partial access to the mini-games.

For a manual reader check, enable your screen reader, then use the keyboard to open **一個人玩**, **自由練習**, and **心算鬥大細**. Use a sighted helper to read the first on-screen question if needed. Press left or right for the larger side, or Space for equal. Listen for a single **加 2 分，而家 2 分。** after reveal and verify that Esc does not repeat the score. Repeat as the second device in a local room with the host answering alone first. The guest should stay quiet on the host's score and announce only their own correct answer after reveal.

A Fish game Cloud check with Orca 48.1 and headed Chromium 156 recorded one score utterance after the maths reveal and no repeat on pause. That check used AT-SPI and a virtual audio sink. Speaker playback, pronunciation and other screen-reader and browser combinations still need listening checks.

Automated Chromium checks cover the live region in the accessibility tree, rapid gains and losses, pauses, and the second seat in direct and server rooms. They check that memory prompts and sealed taps never reach the score status. Run the script without a URL to check the offline source, or with the root URL of a loopback server and optional `--server` to check that transport. [Score announcement checks](tests/score_announcements.py)

## Playing tricks

Use **整** to target the highest-scoring available rival. A chest shake gives priority to players who are opening chests. The button turns red and says **擋** during the 0.9-second response window. Tap it to defend, even if the 4.5-second recharge bar is still filling. After the attempt the target gets 2.2 seconds of protection. A player who is already under attack cannot be targeted again.

Three games use **★** instead. Throw a beach ball at the nearest available rival, throw a pie in the snack game or splash a nearby dragon boat. A ball and a pie lock onto the target's position when thrown. Step out of the red circle to dodge. Block a dragon boat wave with **★**.

In **炸彈傳傳傳**, a bomb can burst during a pass. The display counts bombs. Each of the eight bombs gets a fresh chance to explode as play unfolds. Passing never resets the risk. The thrower remains responsible until the catch. An active **★** shield blocks an incoming pass and leaves the bomb with the thrower. Use **整** to disable a rival's shield. The two buttons have different jobs.

## Mini-games

The table gives the full playing time, excluding the countdown. Memory takes up to about 42.82 seconds and can finish early. Each quiz takes up to 112 seconds and can advance once everyone answers. The bomb chase ends after eight unpredictable explosions. Scores never drop below zero.

| Game | Length | Play and scoring | Trick |
| --- | --- | --- | --- |
| 搶灘執貝殼 | 36 s | Run to pink shells for 1 point or gold shells for 3. Go below the red line before the tide. Swimmers return after 2.4 seconds. | Pick up a ball and use ★ to throw. Empty hands blow bubbles. |
| 茶點接接樂 | 28 s | Race to a marked landing spot. Buns give 1 point, stars give 3 and bombs cost 2. Run into a rival to push them away. | ★ throws a cream pie. Step out of the circle to dodge. A hit blocks catches for 0.8 seconds. |
| 紅綠燈衝刺 | 28 s | Run and sprint for coins worth 1 or 3. Dodge the cones. Each of four greens lasts 3 to 5.4 seconds. Keep running on yellow at your own risk. Holding a direction into red costs 3 once. A sharp turn, fresh move or sprint on red costs 3 again. | A banana slows a rival. |
| 校運會跳欄 | 30 s | Jump over a hurdle for 2 points or go through the green gap for 1. The first runner through a starred gap earns 3 extra. | Send a rolling ball. Jump or block to escape it. |
| 水珠射氣球 | 30 s | Hold ★ to fire upwards for 1 or 3 points. Shots push swimmers away. A lightning bolt speeds up firing and a triple drop gives spread shots. Each lasts 4 seconds. | Jam the water gun for 0.9 seconds. The target can still move. |
| 紙飛機穿雲 | 29 s | Steer left or right. Hold down to dive and release down to glide. Up has no effect. Each new ★ press gives one climb. Each plane can earn 2 points per white ring. Only the first gets a gold ring worth 5 or a lightning boost lasting 3 seconds. | A sweet potato makes a rival fart and halves steering speed and the extra speed from diving for 2 seconds. Climb and gravity stay the same. |
| 黑板記憶王 | 5 sets | Remember your own row of 3, 4, 5, 5 or 6 symbols. Answers and scores appear together when everyone finishes or time runs out. Each match earns 1 and a perfect set adds 2. | Ink reduces an imperfect set's reward by 1, down to zero. |
| 心算鬥大細 | 32 s | Pick the larger expression or ★ for equal across 10 questions. A correct answer earns 2. | Chalk reduces the reward to 1. Answer before it lands or block. |
| 小息節拍隊 | 30 s | Match symbols at the white circle for 1 or 2 points. | Mute the perfect bonus for 2 seconds. |
| 炸彈傳傳傳 | 8 bombs | Run 25% faster while carrying the bomb. Hold ★ to pass to the nearest rival in range. Delivery earns 1. Each survivor gets 2. Tap ★ with empty hands to shield. | Break a shield and prevent another for 2 seconds. |
| 寶箱點分 | 34 s | Hold at a chest for 1.3 seconds for 3 points or 5 for gold. A skull warns of a fake worth −1. Release or walk away to cancel. | Shake the box to interrupt an opener. |
| 碼頭釣大魚 | 34 s | Follow the boardwalk, tap ★ near a fish shadow to cast and tap again when the float sinks. The first successful reel wins 2 or 4 points. | Swapped bait reduces the next catch within 4 seconds by 1 point. |
| 龍舟爭霸 | 27 s | Race to a forming current for 5 points and a speed boost. Dodge rocks and bump boats. Steer left and right for up to 2 points at the start and after each current. | ★ splashes a nearby rival or blocks a wave. A hit cancels a boost. |
| 操場神射手 | 30 s | Compete for two balls. Pick up, steal, release in green for 2 or at the yellow mark for 3 and chase the rebound. | Shrink the next shot's green zone for up to 4 seconds. |
| 小食部出餐 | 30 s | Race for food and drinks in ticket order. Deliver a complete order to the green counter for 3. Tap ★ to drop a banana peel. | Add a bun to a rival's order if the ticket has fewer than five items. |
| 爆笑中文版 | 112 s | Pick A, B or C in ten Cantonese wordplay questions. Correct answers earn 100, with speed and streak bonuses. The last question doubles its award. | None |
| 爆笑英文版 | 112 s | Play ten English wordplay questions under the same scoring rules. Read the Cantonese explanation at reveal. | None |
| 爆笑常識版 | 112 s | Pick the true answer in ten science and everyday knowledge questions under the same scoring rules. Read the fact and Cantonese joke at reveal. | None |

Read the [playtest notes](docs/playtest.md) for the observations and limits of the scripted checks. The [rule review checklist](docs/playtest.md#reviewing-a-rule-change) maps each game to its simulation.

## Build and verify

See the [contributor guide](CONTRIBUTING.md) for quick setup, which checks to run and how to report a bug safely.

The [Game checks](.github/workflows/ci.yml) job runs on pull requests and pushes to `main` or a temporary `ci/rehearsal-*` branch. It runs the Node tests, builds the game and plays both `index.html` and the standalone file offline in Chromium. Run browser suites one at a time.

Use Node.js 22 or later for the build, local server and tests. If you already downloaded the ZIP, run the commands from the extracted folder starting at `npm ci`.

```sh
git clone https://github.com/Ken-Mok/goldfish-recess.git
cd goldfish-recess
npm ci
node --test
node tests/player.js 16
node tools/build.mjs
npm start
```

Run `node --test tests/build.test.mjs` for the packaging checks alone. They build a temporary checkout with the default CLI and `--inline`, verify the scripts, assets and licences, and check failures without touching your working `dist/`.

Open [the local game](http://127.0.0.1:46734/) while the server runs. The server defaults to the loopback interface. The build also produces `dist/goldfish-recess.html` for offline play and `dist/web/` for Vercel. The optional `--inline` flag produces a version for an embedded frame.

The **1,000,000-byte limit** applies only to the standalone HTML. The current 18-game build uses 940,455 raw bytes, leaving 59,545 bytes for growth. The #31 minification comparison records the earlier pre-quiz build. If it exceeds the limit, the build [reports the excess](tools/sizes.mjs) and fails. The log and GitHub Actions summary show raw bytes and estimates for gzip level 9 and Brotli quality 6 per hosted file. [Historical minification comparison](docs/bundle-minification.md)

### Chromium browser checks

Use CPython 3.13 or 3.14 for the browser tools. Game checks uses 3.13. Create a fresh virtual environment with either version and install the pinned dependencies. The file includes Pillow for QR images, greenlet for Playwright and Colorama for qrcode on Windows. [Browser requirements](requirements-browser.txt)

```sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements-browser.txt
.venv/bin/python -m pip check
.venv/bin/python -m playwright install chromium
.venv/bin/python tests/browser_smoke.py
```

On Linux, use `.venv/bin/python -m playwright install --with-deps chromium` if the browser's system libraries are missing. Set `CHROMIUM_PATH` to the full path of an existing compatible Chromium executable to use it instead of Playwright's download. The offline smoke check disables networking and plays all eighteen games in the source and standalone files. It checks one player with three computers, keyboard and touch controls, gamepad input, pausing, results and saved records.

With `npm start` running on loopback in another terminal, run the room QR check. It decodes both QR sizes, follows the invitation, and measures Web Audio samples before and after mute and recovery. The check simulates one blocked audio start and observes the actual audio graph. Hardware speaker output is outside the check.

```sh
.venv/bin/python tests/room_qr.py http://127.0.0.1:46734/
```

For broader Chromium coverage, run these suites one at a time.

```sh
.venv/bin/python tests/quiz_play.py
.venv/bin/python tests/quiz_layout.py
.venv/bin/python tests/quiz_play.py --quiz quizEn
.venv/bin/python tests/quiz_layout.py --quiz quizEn
.venv/bin/python tests/quiz_play.py --quiz quizFacts
.venv/bin/python tests/quiz_layout.py --quiz quizFacts
.venv/bin/python tests/touch_play.py
.venv/bin/python tests/shared_yard.py
.venv/bin/python tests/playthrough.py
.venv/bin/python tests/playthrough.py --bundle
.venv/bin/python tests/direct_play.py
.venv/bin/python tests/quiz_online.py http://127.0.0.1:46734/
.venv/bin/python tests/host_visibility.py
.venv/bin/python tests/screen_awake.py
.venv/bin/python tests/online_touch.py
.venv/bin/python tests/online_smoke.py
.venv/bin/python tests/online_smoke.py --server
.venv/bin/python tests/online_moves.py
.venv/bin/python tests/online_party.py
.venv/bin/python tests/online_party.py --server
```

### Optional WebKit checks

Use the same Python environment. On Linux, use `.venv/bin/python -m playwright install --with-deps webkit` when WebKit's system libraries are missing. Set `WEBKIT_PATH` to the full path of an existing compatible Playwright WebKit executable to use that installation.

```sh
.venv/bin/python -m playwright install webkit
.venv/bin/python tests/shared_yard.py --webkit
.venv/bin/python tests/playthrough.py --webkit
.venv/bin/python tests/room_qr.py http://127.0.0.1:46734/ --webkit
```

### What the browser suites cover

The phone checks use Chromium touch contacts, a fixed clock and multiple portrait and landscape sizes. They cover all 15 original controllers plus the shared quiz controls, both hand preferences, a crowded beach, race labels, timed releases, defending, taps at button edges, firing while turning, cancellation, rotation and drawing at simulated 30, 60 and 120 Hz. The online touch test runs both modes with opposite hand preferences on the host and guest. It holds the guest's Ready button across another player's confirmation, counts inputs as the pointer events happen and checks for visible movement between network boards. The four-player smoke test verifies the lane painted for each guest. The full-party test runs all 18 games in real time, and accepts `--rounds 15` for a shorter draw. The moves test checks the guest's joystick angle and release on every screen.

The player comparison runs five strategies across all 18 games on the same seeded rounds. The 1,200 original balance results remain unchanged, with 240 quiz results added. The playthrough uses keyboard events in the original games and taps the visible answer cards in the quizzes. It also checks touch controls on the beach in the offline build. Add `--bundle` to play all 18 games from that build. Set `PLAY_SHOTS` to a directory to save screenshots.

The direct play test opens real peer connections. It checks the default choice, manual server selection, failed offers, a browser without WebRTC, switching an existing room, data channel recovery and host migration. It counts message types and sizes without recording message bodies. Run `tests/direct_play.py --mixed` with Chromium and WebKit installed to test both engines as host. The [visibility check](tests/host_visibility.py) uses mobile viewports and simulated tab events to verify pause, lost updates, reconnect and resume. The [screen check](tests/screen_awake.py) tests real browser wake requests and simulates denial, revocation, missing support and a late grant. Both accept `--mixed`.

The online smoke test opens four independent browser contexts and an extra client to check the room limit. It checks invitations, a lost connection during renewal, controls, a refresh, awards, replay and host transfer. The online moves test checks gliding, a mid-flight sweet potato, blocking, recovery, ball and tide physics, traffic light timing and all five memory sets on four devices. Run `tests/online_moves.py --memory-only` to focus on the private boards and sound, then add `--server` for server mode. Two players enter each full row before the next screen repaint. The full online party uses a landscape phone host, two touch guests and one keyboard guest. Allow around eleven minutes per mode for 18 rounds. The test checks the floating controls, quiz reveals, score totals, connection renewal and payload routing. [Full 18-game playtest results](docs/playtest.md#full-18-game-party-results) Each online script accepts the website URL as its first argument. The smoke, moves and party tests default to direct rooms and accept `--server` to repeat them in Vercel mode.

### Updating the browser pins

Update the exact versions in the requirements file together with any changed transitive dependencies or platform markers. Recreate a virtual environment on each supported Python minor version, run `python -m pip check`, and import the scripts in `tests/` and `tools/share_qr.py`. After a Playwright update, reinstall the browsers for that version and rerun the offline smoke and local QR checks.

## Share the title screen

The optional [QR generator](tools/share_qr.py) uses the public homepage from the game and renders the card offline. It checks the plain code and reads the illustrated card at four sizes, down to 220 pixels wide. Use the Playwright environment from the browser checks.

```sh
.venv/bin/python tools/share_qr.py
```

Share `dist/goldfish-recess-qr.png` for the illustrated card or `dist/goldfish-recess-qr-plain.png` for the plain code. Both start at the title screen. For a specific room, use the separate code generated inside its lobby.

## Deploy

[Deployment notes](docs/vercel.md) cover the Vercel project, WebSocket endpoint, time limits and recovery. The project has no separate database or always-on server requirement.

## Code and assets

[Shared movement](src/yard.js) resolves steering, obstacles and pickups. The fixed-step rules live in [game.js](src/game.js), [playground.js](src/playground.js), [activities.js](src/activities.js), [beach.js](src/beach.js) and [tricks.js](src/tricks.js). [Arena](src/arena.js), [shared field art](src/yard-art.js), [festival art](src/festival-art.js) and [trick art](src/prank-art.js) draw the original pixel scenes. [The app](src/app.js) manages menus, controls and records. All music and sound effects use Web Audio. The [room coordinator](server/rooms.js) and the [browser host](src/direct.js) use the same [round logic](src/round.js). [Peer links](src/peers.js) handle direct connections.

The first small menu extraction is proposed in the [Record book view design note](docs/record-book-view.md).

The bundled [Cubic 11](https://github.com/ACh-K/Cubic-11) typeface is distributed unmodified with its [SIL Open Font License 1.1](assets/OFL.txt).

The build bundles [qrcode-generator](https://www.npmjs.com/package/qrcode-generator) 2.0.4 under its [MIT licence](assets/qrcode-license.txt). Each browser draws the room QR code locally. No room data goes to a third-party QR service.
