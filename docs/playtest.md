# Player review and playtest results

The eleven redesigned contests use the same space for every seat. The beach already supported shared movement. Memory, maths and rhythm keep their three distinct prompts. Check the [play guide](../README.md#mini-games) for scores and durations.

## Decisions visible to a player

| Game | Decision | Tested behaviour |
| --- | --- | --- |
| 搶灘執貝殼 | Grab a shell or retreat below the warning. | A diagonal move works while throwing. The tide returns swimmers after 2.4 seconds. |
| 茶點接接樂 | Race to a star, shove a rival or leave a pie target. | The landing spot has one prize. A vertical sidestep escapes a pie. |
| 紅綠燈衝刺 | Take one last coin on yellow or stop. | Yellow accepts steering and sprinting. Crossing into red costs three points once. A new movement or sprint can cost three more. |
| 校運會跳欄 | Head for a starred gap or jump over the barrier. | One player takes the gap bonus. Others can still jump or use the same gap. A jump can also clear a rolling ball. |
| 水珠射氣球 | Move in front of a shooter or detour to a power-up. | A shot that pushes a player cannot pop a balloon too. The personal label stays below the gun. |
| 紙飛機穿雲 | Time a tap to climb through a ring or dive for a lightning bolt. | Holding ★ lifts once. Releasing down ends the dive. A sweet potato slows steering for two seconds while climbs and gravity stay unchanged. Each plane can score at a white ring. Gold and lightning each have one winner. |
| 黑板記憶王 | Remember the symbols in your own colour. | Two seats match in at most one position per set. Answers and scores stay hidden during entry. |
| 心算鬥大細 | Solve the sums before chalk lands or spend a tap blocking. | A seat commits once. A correct answer during the chalk effect still earns one point. |
| 小息節拍隊 | Wait for the symbol to enter the white circle. | A near hit earns one and a perfect hit earns two. A trick can suppress the extra point. |
| 炸彈傳傳傳 | Pursue a nearby target or try to get past a shield. | The holder is 25% faster until release and still owns the risk until the bomb arrives. Passing does not reset the risk. |
| 寶箱點分 | Commit to a box, let go at the skull or interrupt a rival. | Letting go resets progress. Early release avoids the fake chest penalty. |
| 碼頭釣大魚 | Cast at a nearby shadow or race round the pond for gold. | Several lines can hook one fish. Only one reel scores. An early reel loses the chance. |
| 龍舟爭霸 | Chase a forming current or splash a rival. | Boats can bump and rocks interrupt a boost. Staying on one side of the river misses currents. |
| 操場神射手 | Chase a rebound, attempt a steal or time a shot. | There are two balls. Simultaneous steals favour the closest rival and a shot requires a release after charging. |
| 小食部出餐 | Choose a stocked counter for the next ingredient and find a route back. | One serving fills one ticket. Delivery earns the points. A slip preserves progress. |
| 爆笑中文版 | Work out the Cantonese wordplay and pick A, B or C. | The first accepted tap stays locked through a reconnect. The choices stay sealed until reveal. |
| 爆笑英文版 | Read an English clue and pick its answer. | The reveal explains the answer in Cantonese. Earliest correct taps on the same tick share the speed award. |
| 爆笑常識版 | Pick the true answer before time runs out. | The last question doubles its award. A fully timed-out question awards zero points to every seat. |

## Reviewing a rule change

Use the simulation as the source of truth. [The catalogue](../src/game.js) supplies the timer, allowed keys and action for each game. Its `step` rounds seconds to ticks at `FPS` and its `score` clamps the running total at zero. [Tricks](../src/tricks.js) supplies targeting, defence and penalties. Look up each game's scoring and end conditions below.

| Game IDs | Rules to check |
| --- | --- |
| `shells` | [Beach](../src/beach.js) handles shell sharing in `collect`, projectiles in `flying` and the return time in `wash`. |
| `buns`, `hurdles`, `flight` | Each [playground](../src/playground.js) tick awards pickups or crossings. Flight uses the catalogue's `glide` and `slowTicks` with [yard movement](../src/yard.js). |
| `lights`, `balloons`, `memory`, `math`, `music` | [Game rules](../src/game.js) define `traffic`, `racePlan`, balloon hit values and power duration, `memorySets`, `memoryReveal`, `perfectBonus`, maths `questions` and beat windows. |
| `quizZh`, `quizEn`, `quizFacts` | [Quiz rules](../src/quiz.js) share the answer clock, scores and reveal window. Each game draws from its own bank. |
| `parcel`, `treasure`, `fishing`, `dragon`, `hoops`, `orders` | The [activity definitions](../src/activities.js) supply catalogue entries and ticks. Check `bombs` and `throwTicks`, `unlock`, `shoal` and the bite window, `rippleTicks`, shot `range` and `shoot`, or ticket delivery. |

1. Compare the changed rule with the [English table](../README.md#mini-games) and [glossary](../CONTEXT.md). Check the unit, whether a gain applies once per player or once per item, and what ends the round.
2. Compare both briefs and the pause text with [keyboard and gamepad bindings](../src/input.js) and the changing [phone button names](../src/phone.js). For lights check **衝刺**, both coin values and the red penalty. For memory check five sets, timeout, private entry and the perfect bonus. For planes check **飛高**, release, ignored up, both rings and the two speeds affected by a hit.
3. Run `node --test tests/touch.test.js` and the [phone checks](../README.md#build-and-verify). Inspect the smallest portrait and landscape briefs with the ready button visible. Check the room version too, where a readiness count replaces the solo hint.

## What the checks exercise

- [Solo play](../tests/browser_smoke.py) checks the two menu choices, one controller and three computer classmates across full 18-round parties and a 15-round regression. It also checks that the computer's score cannot replace a personal best. The phone tests verify that old records, mute and hand preferences survive a reload with a single controller. The [direct speed check](../tests/online_touch.py) holds D on one device and pushes the other player's touch stick to the right edge. Both devices must measure 116 field units per second on the beach and 125 in the balloon game. It checks confirmed positions across at least four ticks and verifies that both players stop steering on release.

- [The scripted player](../tests/player.js) makes a decision every 100 ms using positions, prompts, warning signs and other visible cues. It competes against three Normal classmates on the same seeds as four simpler strategies. A tie for first counts as first. Run `node tests/player.js 16` for 1,440 rounds across all 18 games.
- [The browser playthrough](../tests/playthrough.py) sends keyboard events and scores in each practice game. [The phone checks](../tests/touch_play.py) use independent contacts, hand swapping, rotation, rapid reversals and the shot meter. [Shared fields](../tests/shared_yard.py) checks personal markers in a crowd, at edges and across viewport changes.
- [The room checks](../tests/online_moves.py) compare a sweet potato hit and block, a ball throw, a tide, a yellow run, a red penalty and four independent memory patterns. The [memory observer](../tests/memory-view.js) compares the incoming board, canvas fill and Web Audio frequency at each of the 23 prompts per player. One guest renews the connection during the second set. All four perfect rows must score 33 points each over the five sets. [The party check](../tests/online_party.py) follows four seats through a real-time shuffled party. Each screen must see all four seats move diagonally on every movement board and report the same points and cumulative awards.
- [Room QR and sound](../tests/room_qr.py) checks QR decoding and measures Web Audio output through mute and recovery.

## Seeded playthrough results

The [checked-in baseline](../tests/player-baseline.json) keeps all 1,200 legacy rounds and adds 240 quiz rounds. Each game and strategy uses seeds 1 through 16 in order with seat 1 against three Normal classmates. The strategies are visible cues (`cues`), no input (`idle`), holding action (`hold`), tapping action (`tap`) and cycling left, right and action (`cycle`). The driver updates its decisions every six ticks. For quizzes, the cue strategy matches the current public prompt and shuffled options against a test answer sheet. This measures scoring and timing when the scripted seat knows the answer.

In the original 15-game comparison, the cue-following strategy led all 15 games by mean score. Its 217 first places include four ties, one each in flight, bombs, dragon boats and orders. It came first eight times in bombs, ten in snack catching and twelve in dragon boats. No simpler strategy placed first. Idle still averaged 4.75 points in bombs, where surviving a blast pays without input, and earned points in hurdles, snacks and beach shells. Repeated action taps averaged 21.1875 in hurdles. These outcomes are expected here. Scoring without steering can be part of a game's rules. The samples describe scripted decisions against computer opponents. They cannot judge human difficulty or how the basketball timing meter feels on a phone.

```sh
node tests/player.js 16
node tests/player.js 16 --json
node tools/compare-balance.js
node tools/compare-balance.js --strict
```

The original table rounds point averages to one decimal. JSON keeps exact point totals, arithmetic means without display rounding, and first-place counts including ties. Each `rounds` entry is `[score, leaders]` in seed order. A zero in `leaders` means the scripted seat finished below first. A one means sole first, and a larger value counts the seats sharing first. The exact seeds for changed rows appear in the comparison even when opposite changes cancel in the totals.

The **Compare seeded player scores** step in **Game checks** publishes the comparison in the run summary. It reports changed scores and placements and calls out gains by simpler strategies. Invalid or incomplete data fails the check. Changes in valid results are advisory in ordinary CI. Review the changed seeds and each game's intended rules before updating the baseline. Use `--strict` when an experiment calls for an exact match. It fails on any changed sample. To refresh the baseline after a reviewed rules, strategy or catalogue change, run `node tests/player.js 16 --json > tests/player-baseline.json` and review the diff for every changed row. The optional baseline path lets the comparison use a separate reviewed copy during an experiment. [Game checks workflow](../.github/workflows/ci.yml)

## Full 18-game party results

The 18-game build was exercised on the Fish game Cloud computer with Chromium 158.0.8127.0. Each real-time party used four browser contexts, three with mobile touch emulation and one with keyboard controls. The rooms ran against `npm start` on loopback. Each game appeared once. Finish times include room setup and the final ceremony. The quiz players used rotating choices for the first nine questions and let question ten time out.

| Room mode | Time through ceremony | Final stars in seat order | WebSocket bytes, sent and received | WebRTC bytes, sent once |
| --- | ---: | --- | ---: | ---: |
| WebRTC direct | 10 min 46 s | 66, 54, 61, 57 | 240,224 | 60,775,163 |
| Local server | 10 min 52 s | 60, 64, 64, 55 | 82,420,912 | 0 |

All four devices agreed on every round score, award and final standing. Renewals kept the same seats. The browser verified the final record again after renewal and a guest reload. In server mode a guest rejoined after computer takeover, and that round was excluded from the guest's personal bests. The server ceremony showed both players tied on 64 stars. The local health and socket paths reported 18 games and four seats.

Offline Chromium runs used the game's simulated animation clock with network access disabled. `index.html` and `dist/goldfish-recess.html` each completed a full 18-game party and all 18 practices. The source also completed a 15-game draw and a seeded three-game party with tied winners. Menu traversal, scroll and local fonts were checked in both files, with keyboard and simulated gamepad inputs. The layout suite measured all 300 quiz clues and reveals, both hands, five phone sizes and the special reactions. The standalone measured **939,784 raw bytes**, leaving 60,216 under the cap.

These are local browser measurements. Payloads exclude downloads, transport overhead and cache traffic. The server run uses the local room server and the device controls are emulated. The historical results below used 15 games and a different timing endpoint. [Browser setup and commands](../README.md#chromium-browser-checks)

## Four-player session results

Historical 15-game sessions from before the quizzes joined the playlist.

On 20 December 2026, four browser sessions played all 15 games in real time. Each screen showed diagonal movement by all four players on the 12 shared fields. The players kept their seats through automatic connection renewals, agreed on every round score and star award, and returned to the lobby after the ceremony.

| Session | Time to last round result | WebSocket bytes, sent and received | WebRTC bytes, sent once |
| --- | --- | ---: | ---: |
| Public site, WebRTC | 8 min 41 s | 209,108 | 64,051,528 |
| Local server, relay | 8 min 44 s | 85,879,836 | 0 |

These are application payloads from two shuffled parties with brief scripted inputs. They exclude the initial page load, protocol overhead, cache traffic and compute time. The public WebRTC session sent no inputs or board frames through the room server. The byte counts vary with play and cannot predict a Vercel bill.

Both room modes also passed short matches on the public site. Separate matches with one WebKit player and three Chromium players checked each engine as host. After a host left, the next player hosted the unfinished round and the guests kept their seats.

## Measuring a player's traffic

Run these [party checks](../tests/online_party.py) one at a time against `npm start`. They use four independent Chromium contexts. The landscape host and two guests use touch. The third seat uses a keyboard. At the start of each original game, all four players hold an action for about 720 ms with diagonal steering or a choice, then tap once. In the traffic light game they wait for green. In the quizzes each seat rotates through choices during the first nine questions. The tenth times out. The rounds use real time.

```sh
.venv/bin/python tests/online_party.py --traffic dist/direct-traffic.json
.venv/bin/python tests/online_party.py --server --traffic dist/server-traffic.json
```

Each optional report includes the local checkout revision, local standalone build hash, browser version, duration, game order and per-device counters. A remote URL can serve a different build. The meter measures UTF-8 payloads in the browser and retains counts and sizes only. A game starts with its brief. The initial lobby and the final ceremony have separate rows. The frame rate uses active play time from the first play board to results, excluding announced pauses. The mean and nearest-rank 95th percentile use only regular `frame` messages. Total bytes include inputs, board snapshots, heartbeats, room updates and signalling.

For one device, add its sent and received bytes across both channels. Across the room, count WebSocket sends and deliveries at the browser side and each direct send once. Counting its receipt as well would double that transfer. A direct host sends up to three copies per update, so its outgoing frame count can approach 90 per second while one guest receives about 30. These counters exclude the page download, protocol headers, retransmissions, STUN traffic, cache operations and compute. They cannot determine a hosting charge.

### Four-device sample before the quiz additions

The same local build at `fe446a4` ran all 15 original games in Chromium 160.0.8195.19. The [per-game CSV](traffic-15.csv) records both shuffled orders, active durations, directions, frame rates and sizes for each seat. Each device has a setup row, one row per game and a ceremony row. WS means WebSocket and RTC means WebRTC. Values below are bytes for the whole session on each device.

| Mode | Seat | WS sent | WS received | RTC sent | RTC received |
| --- | --- | ---: | ---: | ---: | ---: |
| Direct | 1 host | 6,384 | 49,910 | 64,648,099 | 23,188 |
| Direct | 2 guest | 2,299 | 47,848 | 7,786 | 21,549,367 |
| Direct | 3 guest | 2,283 | 47,014 | 7,749 | 21,549,365 |
| Direct | 4 guest | 2,514 | 46,210 | 7,653 | 21,549,367 |
| Server | 1 host | 8,254 | 21,285,170 | 0 | 0 |
| Server | 2 guest | 7,800 | 21,284,823 | 0 | 0 |
| Server | 3 guest | 7,865 | 21,284,475 | 0 | 0 |
| Server | 4 guest | 7,779 | 21,284,126 | 0 | 0 |

| Four-seat session | Elapsed | Distinct WebSocket bytes | Distinct WebRTC bytes | Total bytes |
| --- | ---: | ---: | ---: | ---: |
| Direct | 524.8 s | 204,462 | 64,671,287 | 64,875,749 |
| Server | 519.9 s | 85,170,292 | 0 | 85,170,292 |

Direct guests saw 29.9 to 30.0 regular frames per second. The largest whole-room contributions by game were `shells` (7,014,386 bytes), `balloons` (5,549,912 bytes), `hoops` (5,038,674 bytes).

Server guests saw 29.9 to 30.0 regular frames per second. The largest whole-room contributions by game were `shells` (9,225,876 bytes), `balloons` (7,408,430 bytes), `hoops` (6,597,619 bytes).

The game order, random events and exact input timing vary on replay. Compare the same game and the same direction before attributing any change to a connection mode.

## WebRTC host frame copies

The throttled Chromium profile measures intermediate and broadcast copies separately and compares an isolated snapshot. It includes a replay that tampers with the displayed board. [Measurements and reproduction](direct-frame-profile.md)

## Memory and maths traffic

Keep 12 routine updates a second for these two games. The clock and direct host still run at 60 steps a second. Changes to the question, phase, visible symbol, accepted answers or sound cues go out on that step. A simultaneous event and routine update produce one frame. The relay keeps events even when it replaces an older routine frame. Movement and rhythm retain 30 routine updates a second.

[The four-browser measurement](../tests/chalk_traffic.py) used Chromium 160 on loopback on 20 December 2026. It compared the 30 Hz sender at `51b7304` after prompt sealing with the 12 Hz trial. Run `python tests/chalk_traffic.py` against each build, then repeat with `--server`. The same script can target a different local URL as its first argument. Four independent 844 × 390 mobile contexts typed every correct answer, beginning 250 ms into each input period and spacing memory taps by at least 180 ms. Every player scored 33 in memory and 20 in maths. The check counts each prompt, entry sound, reveal and scoring sound.

| Transport and game | Frame bytes at 30 Hz | Frame bytes at 12 Hz | Saving | Trial frames per recipient per second including events |
| --- | ---: | ---: | ---: | ---: |
| Direct memory | 3,062,163 | 1,525,683 | 50.2% | 15.0 |
| Direct maths | 3,037,929 | 1,315,236 | 56.7% | 13.0 |
| Server memory | 4,075,128 | 1,983,036 | 51.3% | 14.4 |
| Server maths | 4,050,588 | 1,745,080 | 56.9% | 12.9 |

These are UTF-8 frame payloads across three direct recipients or four server recipients. They exclude inputs, initial boards, signalling and transport overhead. Each number comes from one played round per setting. Memory lasted 30.15–30.75 seconds because a complete set can reveal early. Maths lasted about 32 seconds.

| Keydown to first canvas acknowledgement, ms | Host median / p95 at 30 Hz | Host median / p95 at 12 Hz | Guest median / p95 at 30 Hz | Guest median / p95 at 12 Hz |
| --- | ---: | ---: | ---: | ---: |
| Direct memory | 17.8 / 36.7 | 17.7 / 19.9 | 33.6 / 52.5 | 18.3 / 35.5 |
| Direct maths | 18.0 / 29.8 | 16.8 / 38.5 | 33.7 / 45.4 | 18.3 / 35.0 |
| Server memory | 34.7 / 47.6 | 22.1 / 46.3 | 33.6 / 50.0 | 31.9 / 46.0 |
| Server maths | 29.8 / 35.6 | 20.0 / 33.0 | 33.1 / 37.2 | 20.6 / 37.6 |

Each device timed its own input until the draw showing acceptance finished. The median and 95th percentile use nearest rank over 23 host and 69 guest memory taps, or 10 host and 30 guest maths choices. All medians held or improved. Direct host maths p95 rose 8.7 ms on ten samples and server guest maths p95 rose 0.4 ms. The direct host still draws each simulation step. The counters do not measure display hardware or household internet delays. The saving exceeds half the frame bytes in every run and the immediate-event tests protect the fast feedback.

## Changes prompted by testing

Pilots could collect low rings by sitting at the bottom. Ring and lightning centres now stay more than a pickup radius from both edges. The starting positions keep all four gliding pilots visible at the bottom. In 16 seeded rounds the pilot following visible cues averaged 40.5 points. Idling, holding ★ or tapping it every 100 ms earned zero in those rounds. A fixed-step check compares two pilots for 120 ticks after a sweet potato lands. Their climbs match while steering and dive input have half the effect for the target.

One boat could initially capture almost every current by camping upstream. Currents now form across the river with a visible ripple. Boats that reach a ripple early can stop and wait for it. The first version of the shared sky sent the computer pilots to the same forward position for every gold ring. The pilots now vary their approach and accuracy by difficulty.

A held stroke used to pay again on a joystick when a current opened. The simulation now recognises the same direction changes on touch, keyboard and gamepad. A red-light flick that starts and ends within a single network step counts once. A basketball holder can decide when to release, including after four seconds. A late seat can beat an earlier seat to a steal by standing closer.

## Host visibility

Two mobile-size tabs ran the [visibility test](../tests/host_visibility.py) with Chromium and WebKit taking turns as the direct host. The guest received a confirmed pause, reconnected and resumed the same round. Suppressing all updates produced a waiting message. Suppressing only the resume board triggered a fresh sync. A hidden guest released its direction without pausing the other player. A server match continued and solo play waited for an explicit resume.

Those checks inject visibility events. A separate Chrome for Testing 161 run changed tabs at 844 × 390 and froze the hidden host for 2.6 seconds. The guest stayed on tick 15 until the browser resumed and returned to the game. Its first sampled update after five more ticks was tick 22. This checks a browser lifecycle on Linux. A phone OS may discard a background tab entirely, which uses the host-loss recovery path.

### Keeping the screen awake

The [mobile support table](https://developer.mozilla.org/en-US/docs/Web/API/WakeLock/request#browser_compatibility) lists Chrome for Android from 84 and Safari on iOS from 16.4. [WebKit introduced the feature in Safari 16.4](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/). Earlier iOS releases and some [Home Screen web apps before iOS 18.4](https://webkit.org/b/254545) may still dim or lock. A supported browser can also [release a lock to save power](https://www.w3.org/TR/screen-wake-lock/#auto-releasing-wake-locks). A host can keep the tab visible and wake the phone by hand, or choose server mode.

The [two-engine run](https://github.com/Ken-Mok/goldfish-recess/actions/runs/50601286524) used [mobile viewports](../tests/screen_awake.py) on Linux. WebKit 27.2 granted the native request and Chromium 161 declined it. Both completed the round with no active lock at results. Simulating an unsupported browser, a grant, denial, revocation and a late grant also allowed play to continue. Neither the guest nor a server-mode host made a request. Physical phone sleep and battery behaviour remain untested.

## Limits

These reproducible scenarios use software players. The scripted player has more precise timing than many people. Browser emulation checks layout and input, while real grip comfort, screen glare, hardware speakers and network conditions between different households remain unmeasured.
