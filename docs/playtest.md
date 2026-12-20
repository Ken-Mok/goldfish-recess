# Player review of all fifteen games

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

## What the checks exercise

- [Solo play](../tests/browser_smoke.py) checks the two menu choices, one controller and three computer classmates across a 15-round party. It also checks that the computer's score cannot replace a personal best. The phone tests verify that old records, mute and hand preferences survive a reload with a single controller.

- [The scripted player](../tests/player.js) makes a decision every 100 ms using positions, prompts, warning signs and other visible cues. It competes against three Normal classmates on the same seeds as four simpler strategies. A tie for first counts as first. Run `node tests/player.js 16` for 1,200 rounds.
- [The browser playthrough](../tests/playthrough.py) sends keyboard events and scores in each practice game. [The phone checks](../tests/touch_play.py) use independent contacts, hand swapping, rotation, rapid reversals and the shot meter. [Shared fields](../tests/shared_yard.py) checks personal markers in a crowd, at edges and across viewport changes.
- [The room checks](../tests/online_moves.py) compare a sweet potato hit and block, a ball throw, a tide, a yellow run, a red penalty and four independent memory patterns. [The party check](../tests/online_party.py) follows four seats through a real-time shuffled party. Each screen must see all four seats move diagonally on every movement board and report the same points and cumulative awards.
- [Room QR and sound](../tests/room_qr.py) checks QR decoding and measures Web Audio output through mute and recovery.

## Seeded playthrough results

Across 1,200 rounds with Normal opponents, following visible cues earned a higher average score in each game than each of the four simple strategies (idle, hold, repeated taps and cycling buttons). This check catches games where staying still or holding a button pays better than moving to a target.

The cue-driven player finished first or tied for first in 8 of 16 bomb chases, 10 of 16 snack contests and 12 of 16 boat races. These games retained uncertainty even with precise controls. These figures describe the script only. In particular, a good script for shooting baskets does little to measure how easy the timing meter feels to someone using two thumbs.

## Four-player session results

On 20 December 2026, four browser sessions played all 15 games in real time. Each screen showed diagonal movement by all four players on the 12 shared fields. The players kept their seats through automatic connection renewals, agreed on every round score and star award, and returned to the lobby after the ceremony.

| Session | Time to last round result | WebSocket bytes, sent and received | WebRTC bytes, sent once |
| --- | --- | ---: | ---: |
| Public site, WebRTC | 8 min 41 s | 209,108 | 64,051,528 |
| Local server, relay | 8 min 44 s | 85,879,836 | 0 |

These are application payloads from two shuffled parties with brief scripted inputs. They exclude the initial page load, protocol overhead, cache traffic and compute time. The public WebRTC session sent no inputs or board frames through the room server. The byte counts vary with play and cannot predict a Vercel bill.

Both room modes also passed short matches on the public site. Separate matches with one WebKit player and three Chromium players checked each engine as host. After a host left, the next player hosted the unfinished round and the guests kept their seats.

## Changes prompted by testing

Pilots could collect low rings by sitting at the bottom. Ring and lightning centres now stay more than a pickup radius from both edges. The starting positions keep all four gliding pilots visible at the bottom. In 16 seeded rounds the pilot following visible cues averaged 40.5 points. Idling, holding ★ or tapping it every 100 ms earned zero in those rounds. A fixed-step check compares two pilots for 120 ticks after a sweet potato lands. Their climbs match while steering and dive input have half the effect for the target.

One boat could initially capture almost every current by camping upstream. Currents now form across the river with a visible ripple. Boats that reach a ripple early can stop and wait for it. The first version of the shared sky sent the computer pilots to the same forward position for every gold ring. The pilots now vary their approach and accuracy by difficulty.

A held stroke used to pay again on a joystick when a current opened. The simulation now recognises the same direction changes on touch, keyboard and gamepad. A red-light flick that starts and ends within a single network step counts once. A basketball holder can decide when to release, including after four seconds. A late seat can beat an earlier seat to a steal by standing closer.

## Host visibility

Two mobile-size tabs ran the [visibility test](../tests/host_visibility.py) with Chromium and WebKit taking turns as the direct host. The guest received a confirmed pause, reconnected and resumed the same round. Suppressing all updates produced a waiting message. Suppressing only the resume board triggered a fresh sync. A hidden guest released its direction without pausing the other player. A server match continued and solo play waited for an explicit resume.

Those checks inject visibility events. A separate Chrome for Testing 161 run changed tabs at 844 × 390 and froze the hidden host for 2.6 seconds. The guest stayed on tick 15 until the browser resumed and returned to the game. Its first sampled update after five more ticks was tick 22. This checks a browser lifecycle on Linux. A phone OS may discard a background tab entirely, which uses the host-loss recovery path.

## Limits

These reproducible scenarios use software players. The scripted player has more precise timing than many people. Browser emulation checks layout and input, while real grip comfort, screen glare, hardware speakers and network conditions between different households remain unmeasured.
