# Vercel deployment

[Production](https://goldfish-recess.vercel.app/) hosts the game and online rooms in the `goldfish-recess` project. Share the root URL for the title screen, including in public QR codes. The public game opens without a login. For deployment settings, open your project in the [Vercel dashboard](https://vercel.com/dashboard).

## What runs where

- The build uses [tools/build.mjs](../tools/build.mjs) to write static files into `dist/web`. Only the game page, JavaScript, stylesheet, font and licence belong there.
- [api/socket.js](../api/socket.js) exports the Node HTTP server for [Vercel WebSockets](https://vercel.com/docs/functions/websockets). A normal GET on [the endpoint](https://goldfish-recess.vercel.app/api/socket) returns the game and seat counts. The browser opens a same-origin WebSocket on that path when creating or joining a room.
- [vercel.json](../vercel.json) enables Fluid compute and uses a single region, Hong Kong (`hkg1`). Keep room traffic in one region. The [regional Runtime Cache](https://vercel.com/docs/caching/runtime-cache) is ephemeral and region-specific.
- [The room server](../server/rooms.js) coordinates membership, invitations, the playlist, readiness and star awards in both modes. [Round logic](../src/round.js) runs at 60 steps a second. Movement and rhythm get 30 regular board updates a second. Memory and maths get 12, with immediate updates on prompts, gaps, answers, sounds and reveals. Those events bypass the optional frame queue, including across workers. See [the timing and traffic comparison](playtest.md#memory-and-maths-traffic). The direct host reads its own joystick on each step, displays the local board and plays its sound once. Network players send starts, stops, reversals and button changes immediately. Small joystick changes share a 30 Hz limit on the wire. A held input is refreshed periodically.
- Between network updates a guest or server-mode player may draw one extra movement step on any of the twelve movement boards. It uses the confirmed direction and the same movement limits. Releasing or reversing a local direction suppresses the old step. The drawing has no effect on pickups, hits, timers or scores and never becomes input to the next simulation step.
- In **WebRTC 直連**, [the browser host](../src/direct.js) runs the simulation. [Peer links](../src/peers.js) open a reliable data channel to each guest. A four-player game uses three channels. The host is the only peer that creates offers. The same-origin socket carries signaling and party messages, including the host's final scores for each round. Live input, countdowns and boards travel over the data channels. The server checks the host, round number and submitted values and awards stars once. The host can see private simulation state and controls the scores. Use this mode with trusted players.
- The direct mode uses [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/) to discover routes. It has no TURN relay. The host and guest can learn [each other's network addresses](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidate/address). Camera and microphone permissions stay disabled. For failed connections, retry or have the host choose **改用 Vercel** in the lobby or round instructions. This keeps all seats and the same invitation. A browser without data channel support selects the server by default when creating a room.
- Each attempt can queue up to 32 local ICE candidates before signaling its description and 32 remote candidates before applying them. A 33rd candidate in either queue ends the negotiation. A guest sends the current host a failure notice containing only the seat routing and attempt ID. The host checks the attempt, uses the connection deadline if the notice is lost, and can report the same failed state again after a room update. The lobby and round instructions offer **再試直連** and let the host choose **改用 Vercel**.
- In **Vercel 伺服器**, the owning worker runs the simulation. WebSockets carry all controls and boards. A [regional relay](../server/regional.js) links players assigned to other workers. Mailboxes retain unacknowledged controls and replace delayed frames. A direct game only needs occasional checks for party changes.
- [Function duration](https://vercel.com/docs/functions/configuring-functions/duration) is set to 300 seconds. Direct rooms stagger socket renewal by seat, starting after 231 seconds. Server rooms prefer a break between rounds. The old socket stays open until the replacement is accepted. A private handoff key kept in page memory lets the same page retry if it loses the first welcome packet. An explicit reload uses the single-use rejoin key in tab storage and replaces both keys. A healthy handoff to the live room preserves Ready. Restoring a room from a checkpoint resets Ready.
- On a visible direct host the countdown requests a [screen wake lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API). A guest, server room or solo game never requests one. Play starts immediately even if the request fails or never resolves. The host releases the lock on hide, finish, transfer or exit, including one granted after the round ended. A return to a visible active round allows another attempt. The game leaves a system revocation alone until the next return or round. A wake lock cannot stop manual locking or background suspension.
- Hiding the direct host pauses its countdown or round. A confirmed pause is part of the board sent to guests, including a newly connected guest. A silent channel alone shows a waiting message after two seconds. Returning resets the host's elapsed-time credit and advances the input epoch, so old taps cannot count. A hidden guest releases its controls. Server rooms keep playing when the host changes tabs.
- During a direct round, allow 18 seconds for a dropped signaling socket to reattach. During this interval the host simulation, data channels and any pending result stay in the browser. A restored worker preserves the host seat and peer identities even when a guest reconnects first. The host submits the current result after the socket returns. Reloading the host, leaving explicitly or exhausting the grace period triggers a replay of an unfinished game. The separate 45-second seat reservation still applies to involuntary departures.
- An unclaimed connection closes quickly. An explicit departure releases the seat. Unexpected disconnections reserve a seat for 45 seconds. Scores in a device's record book are local to that browser.
- [The regional worker](../server/regional.js) saves temporary checkpoints when room details change and about every 2.2 seconds while players are connected (`SAVE_MS`). In server mode a replacement worker restores the board at the last successful save. A fish can be back on the line or a bun still falling if the catch happened after that save. The round continues from that point. Delayed or failed writes can make the rollback longer than 2.2 seconds. If the checkpoint is evicted or the room expires, open another room.
- A previously joined seat retries transient lookup failures for up to 42 seconds. A fresh invitation fails immediately if its room does not exist. Bad keys, an expired seat and explicit replacement remain terminal. Relayed seats use the live owner's current cache context, including after its original request ends. A checkpoint with an earlier lane layout keeps the elapsed clock, scores, seats and bomb holder. The server rebuilds the shared field once and discards obsolete items. Current checkpoints keep the complete board and both seeded streams. [Checkpoint compatibility](room-checkpoints.md) describes the supported legacy fields and regression coverage.

The app requires no third-party Redis account, external tunnel, public host port or user-supplied runtime secret. Room invitations carry only the public code after the URL fragment. Keep rejoin keys and handoff keys out of logs and public room state. Rooms are temporary. Use fresh invitations for new groups.

Both modes validate input bits for the active game and bind controls to the connected seat. The optional joystick vector contains two signed integer percentages. Its directions must match the held bits. Eleven boards accept full two-axis movement. In 紙飛機穿雲, the controller removes upward input before transmission and each press of the action button lifts the plane once. Gravity continues when the stick is idle. The three remaining games accept discrete choices. The simulation caps speed, including diagonal movement. Dedicated tricks use a separate bit.

The simulation decides when to switch lights, issue a wave warning or evaluate a memory set. Frames omit upcoming switches, waves, hidden answers, decoy identities and bite times, including the frame sent on reconnect. A healthy socket renewal preserves the current simulation and peer channels. A direct room checkpoint holds party state without a game board. If a host loses the simulation, replay only the unfinished round and retain all earlier stars. Reload older pages before starting a new party so every device has the new controls.

In 黑板記憶王 the simulation keeps the four private patterns. The server or trusted direct host sends each seat only its current symbol in the sequence and the matching note. The other positions are blank, including when the player rejoins mid-prompt. A fresh board is silent. During entry, each row shows the number of taps accepted. The reveal includes all four rows and the scores. The host still has the full game in memory. Use server mode when the host should see only their own prompts.

The three comedy quizzes are available as specified room games. The simulation prepares its deck from a private seed and publishes a blank countdown, followed by the current shuffled question, choices, clock, neutral locks and the last confirmed scores. Routine quiz boards run at 12 Hz. Phase changes and reveals use the reliable frame path. The host's renderer receives the same public quiz view as the guests. A sync or rejoin board carries no replayed cue.

Quiz presses carry the current run and question index. The transport supplies the seat, and the simulation awards speed bonuses using its own ticks. Reveal carries the answer, joke, choices, gains, bonus breakdown and streaks. The next question clears those fields. The room server or trusted direct host owns the private simulation. The static question banks remain readable in every offline copy, so sealed displays and frames support normal play with trusted participants.

The memory game keeps a bounded queue of button presses per seat. A slow browser or a relay can deliver several presses together, including two presses of the same key. Preserve their order until the game consumes them. The room builds this queue from validated individual messages and clears it on disconnect.

## Connection limits

The site's public hostname goes directly to Vercel. [Vercel's request headers](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for) identify the client at that edge. The [upgrade request](https://vercel.com/docs/functions/websockets) passes through the routing layer before a worker accepts a WebSocket. In this deployment, only the Vercel entry point enables trust in a single valid `x-vercel-forwarded-for` address. A local server always uses the socket peer. Missing, malformed, scoped or multi-address platform values fall back to the peer, with one shared bucket if neither address is available. Expanded and compressed IPv6 spellings share a bucket. IPv4 and its IPv4-mapped IPv6 form also share one.

The [server](../server/main.js) checks the path and browser origin before counting an upgrade. Each worker admits up to 240 open connections and allows 90 eligible upgrade attempts in a 60-second window per address. Several players behind one network gateway can share that allowance. Address buckets live in worker memory and are swept after expiry. The 100 messages per second limit applies to one connection. A socket outside a room gets at most ten requests before it is closed. These limits reset with the worker and do not coordinate across instances.

On 20 December 2026 a protected preview in `hkg1` checked an HTTPS request and a WebSocket upgrade, then repeated both with a reserved documentation address supplied in `x-forwarded-for`. All four requests had one valid, matching value in `x-vercel-forwarded-for`, `x-forwarded-for` and `x-real-ip`. None retained the supplied test value. The probe returned only booleans, logged no addresses and used no game data. The temporary access link was revoked. Repeat that preview check before changing the proxy chain or enabling a custom trusted proxy. Keep the production endpoint free of diagnostics.

Each worker also has a default limit of 48 rooms across both modes. The limit controls admission. Measure clock drift and resource use under a specific workload before using that limit as a capacity estimate. [Local room capacity check](room-capacity.md)

## Release from a checkout

Before a production deployment or promotion, review the [exact-commit release gate](release-gate.md#approve-the-exact-production-revision) and obtain maintainer approval.

For checkpoint or relay changes, follow the [regional cache release checklist](room-checkpoints.md#release-checklist) before deploying.

Run the checks in the [README](../README.md) and inspect the source files selected for upload. A deployment uses the package manifest and lockfile, `vercel.json`, `index.html`, `tools/build.mjs`, `tools/sizes.mjs` and the `api`, `server`, `assets` and `src` directories. The local issue tracker, tests, personal credentials and generated files stay outside the upload.

Source builds need development dependencies for the pinned JavaScript minifier. If a build environment omits them, install from the lockfile with `npm ci --include=dev`. The hosted assets and the server runtime require only the existing runtime dependencies. [Bundle measurements](bundle-minification.md)

With Vercel MCP, select the existing `goldfish-recess` project, create a production deployment from the source files and check its deployment status and aliases. The checkout can also be deployed with an authenticated Vercel CLI.

```sh
npm ci
node --test
node tools/build.mjs
vercel link --project goldfish-recess
vercel deploy --prod
```

## Verification and rollback

1. Confirm the deployment is Ready and the production alias points at it. Open the game in a signed-out browser. The root URL, legacy `#online` links and copied `#room=CODE` invitations should show the title screen without opening a socket on a new device. A lobby QR code uses `#join=CODE` for direct entry. The browser replaces it with `#room=CODE` and uses its private tab key on reload. An authentication challenge on the production alias will keep friends out.
2. Check [the health response](https://goldfish-recess.vercel.app/api/socket) for `ok`, 18 games and four seats. Use the real public address for the browser checks.
3. Run the QR and audio checks and the short four-player match. The short match deliberately drops a replacement connection before its first packet and simulates a temporary lookup miss. It checks that the guest returns to the same seat, then blocks a keyboard wave from a touch screen. Run the moves test for the beach, traffic lights and memory. Run the full 18-game party in both modes after changes to simulation, timing or reconnections. Confirm all four devices reach the same ceremony, with consistent scores and stars through renewals. Verify the 15-round selection still draws a distinct subset from the same pool.

```sh
.venv/bin/python tests/room_qr.py https://goldfish-recess.vercel.app/
.venv/bin/python tests/direct_play.py https://goldfish-recess.vercel.app/
.venv/bin/python tests/direct_play.py https://goldfish-recess.vercel.app/ --mixed
.venv/bin/python tests/online_touch.py https://goldfish-recess.vercel.app/
.venv/bin/python tests/online_smoke.py https://goldfish-recess.vercel.app/
.venv/bin/python tests/online_smoke.py https://goldfish-recess.vercel.app/ --server
.venv/bin/python tests/online_moves.py https://goldfish-recess.vercel.app/
.venv/bin/python tests/online_party.py https://goldfish-recess.vercel.app/
.venv/bin/python tests/online_party.py https://goldfish-recess.vercel.app/ --server
```

After verification passes, move the shipped changes from [Unreleased](../CHANGELOG.md#unreleased) into a release entry. Record the package version, verified production date and exact source tag or commit. Link any source ZIP to that revision and leave any unshipped changes under Unreleased.

The party test prints aggregate game message sizes. WebSocket payloads include both directions on all four devices. The direct total counts each data channel send once. These numbers exclude page loads, protocol overhead, function duration and internal cache activity. Consult the project usage dashboard for actual metered usage.

For a failed release, follow the [release rollback procedure](release-gate.md#recovery-and-rollback) before promoting a previous deployment in the same project's Deployments view. After the approved rollback, repeat the short match. Existing sockets can remain on their previous version until reconnected.
