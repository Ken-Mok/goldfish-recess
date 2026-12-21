# WebRTC host frame copies

**Keep the current JSON copies.** A recursive copy saved a small amount of host time between broadcasts. Broadcast steps showed no consistent improvement, and the prototype adds a second implementation of JSON-compatible copying. The shared encoder and existing ownership boundary remain the simpler choice.

## Reproduce the profile

Use Playwright with a local Chromium executable. The script loads the checked-out game scripts in Chromium with offline networking. It opens no room server. `--compare` evaluates a throwaway variant of the host controller in the test page. [Profile runner](../tests/direct_frame_profile.py) · [Browser probe](../tests/direct_frame_profile.js)

```sh
CHROMIUM_PATH=/usr/bin/chromium python3 tests/direct_frame_profile.py --rate 6 --runs 3 --compare
```

The Fish game Cloud run used headless Chromium 156.0.8078.79 on Linux x86-64 with an 844 × 390 landscape phone viewport, touch emulation and CDP 6× CPU throttling. The worker ran on an AMD EPYC 9V74 with a four-CPU cgroup quota. This is a desktop browser under throttle. Device thermals, display refresh, WebRTC transport and background handset work are outside the profile.

Each trial ran a 30-second balloon round with seed 415 and four scripted seats moving and firing. It reached 15 simultaneous projectiles. A controlled clock advanced the real `DirectPlay.step` one tick at a time, and the real broadcast loop encoded for three data channel stand-ins. The first 180 ticks warmed up the code. Measurement stopped before the terminal result tick. Each variant had three trials in alternating order, with 810 intermediate and 809 broadcast samples per trial. Canvas drawing and correctness checks ran separately from the timing trials.

## Time and allocation

At 60 Hz the host has 16.67 ms per tick. I used a recurring p95 copy time of 0.83 ms, about 5% of that budget, as the threshold for testing an alternative. The instrumented copy time sums JSON serialisation and parsing on the current path. On the prototype it sums the recursive copy and any serialisation still needed for guests. The whole step also includes input, simulation and constructing the public view. Chromium quantised many individual copy measurements to zero. The reported means and tails include GC and scheduling noise.

| Variant and step | Mean copy (ms) | p95 copy (ms) | p99 copy (ms) | p95 whole step (ms) |
| --- | ---: | ---: | ---: | ---: |
| Current intermediate | 0.146–0.200 | 1.0–1.3 | 1.6–1.8 | 1.4–1.6 |
| Recursive intermediate | 0.068–0.083 | 0.5–0.7 | 1.2–1.4 | 1.3–1.4 |
| Current broadcast | 0.162–0.213 | 1.1–1.2 | 2.0–2.8 | 1.5–1.6 |
| Recursive broadcast | 0.131–0.167 | 1.0–1.2 | 1.6–1.7 | 1.5–1.6 |

On intermediate steps the prototype copied the public view recursively and omitted the temporary JSON string. Its p95 improvement on the whole step was 0.1–0.2 ms in paired trials. On broadcast steps it still encoded for guests, then built the host-specific projection again before copying it. The whole-step p95 moved by about 0.1 ms in either direction. The data support exploring the copy cost and give little reason to ship the extra projection or maintain custom copying rules.

A separate untimed allocation pass counted the actual encoded length and the containers in the decoded data. These are allocation indicators. They exclude V8 object headers, backing store representation, engine temporaries and GC bookkeeping.

| Current path | JSON strings per tick | Encoded UTF-16 units, median / p95 | New decoded objects and arrays, median / p95 |
| --- | ---: | ---: | ---: |
| Intermediate, round only | 1 | 2,297 / 2,575 | 24 / 29 |
| Broadcast, shared balloon packet | 1 | 2,331 / 2,633 | 25 / 31 |

The prototype still allocates the copied objects and arrays and uses key arrays to traverse them. On broadcast steps it still needs the guest string. Memory prompts and basketball cues can require separate seat encodings. The balloon string counts apply to the profiled game. [Host delivery paths](../src/direct.js) · [Public projection and encoder](../src/round.js)

## Behavior checks

The Chromium replay checked the current path and then compared the prototype to a clean run of the current path. It rendered sampled boards on real canvases and compared their pixels. After handoff it deliberately modified nested objects, shots, effects, food tickets, memory rows and answers. Every following private state, including both random streams, and every guest payload matched. As a control, a deliberately shared objects array failed the same check on both an intermediate and a broadcast tick.

Across the balloon, memory, food ticket and basketball replays, the host received all 965 local steps and the encoder sent 401 publications to each guest. Ordinary rounds published every other tick. Memory used 12 routine updates per second plus immediate events. The checks cover private memory prompts and entry values, masked food tickets and each basketball shooter's release meter. The host's sound cue list matched the simulation step by step. Each guest received its own pitch once per memory prompt. [Existing direct-room regression tests](../tests/direct.test.js)

A separate unthrottled Chromium 158.0.8127.0 run used the built game and real data channels on a local server. Over 125 host steps, the canvas drew 123 boards, including 62 intermediate steps. The host sent 62 routine updates and the guest received all 62. The host dispatched eight water cues, with zero missing or repeated sound dispatches in the observed steps. The probe observes the game’s sound-dispatch boundary. Speaker output was outside the check.
