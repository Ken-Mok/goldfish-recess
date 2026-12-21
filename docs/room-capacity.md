# Measuring room capacity

Run this opt-in check from a local checkout on an otherwise idle worker. The benchmark starts the real server clock and lobby in one Node process. It opens no listener and uses no external services. Keep the Node version, machine size, and workload the same when comparing runs. [Benchmark source](../tools/room-capacity.mjs)

```sh
node tools/room-capacity.mjs idle 0
for rooms in 1 12 24 48; do
  node tools/room-capacity.mjs server "$rooms"
done
for rooms in 12 48; do
  node tools/room-capacity.mjs direct "$rooms"
done

node tools/room-capacity.mjs server 48 --regional
node tools/room-capacity.mjs direct 48 --regional
node tools/room-capacity.mjs server 1 --stall-ms=350
```

Repeat the normal trials in reverse order to see run-to-run variation. Each invocation uses a fresh process and writes one JSON record. The benchmark requires valid lobby transitions and delivered frames or signalling as appropriate. It accepts at most 48 rooms, caps an optional test pause at 400 ms, and has a 70-second fail-safe. Timing results are observations and do not gate CI.

## What the check measures

- Each server room has four simulated clients. It plays one full round of beach, balloons, planes or maths. The games cycle across rooms. The harness batches ten control messages per second per client, with changes in direction and periodic action presses. The ordinary countdown warms up the process. CPU and callback statistics cover the window when all rooms are playing. Round drift and frame totals cover the complete rounds, including the tail after the shortest game finishes.
- For each guest link, the host sends an invented offer, the guest answers and both send a candidate. The run verifies delivery, marks the links ready and submits one result per room. The timed window is 30 seconds after a two-second warmup. It represents established matches with quiet signalling between setup and the result. Direct-host game steps and data channels belong to the browser and are outside the worker measurement. The idle worker uses the same warmup and window.
- Both paths call the authoritative lobby and publication code. Simulated clients count the already-encoded frames and forward no data to a socket. The run excludes WebSocket framing and backpressure, the HTTP edge, browser CPU, rendering, and reconnect or negotiation storms. The `--regional` run uses the real owning worker and checkpoint scheduler with an in-memory stand-in for Runtime Cache. All seats stay on that worker. Cache network latency, cross-worker mailboxes, and Vercel instance scheduling are outside the measurement.
- **Drift** is monotonic wall time from the published start to the result minus the round's tick count divided by 60. **Callback gap** is the monotonic interval between starts of real clock callbacks. Report the 99th percentile and maximum, and look for gaps above the 180 ms cap. **CPU** is process user plus system time divided by elapsed wall time, as a percent of one CPU core. **RSS** is resident memory in MiB, sampled before worker creation and approximately every 100 ms during the measurement window. The maximum is a sampled peak.

## When the clock falls behind

The server adds elapsed time to a shared credit counter. It consumes one credit per simulation step and steps every room owned by the worker. A short scheduling delay can produce several steps in the next callback. The server credits at most 180 ms per callback and discards the excess. A long pause therefore makes the round take longer in wall time. The normal countdown and scoring rules still advance one step at a time. Repeated capped gaps slow every server room on the same worker. Direct play has its own browser-host clock.

The default **48-room limit** applies to all rooms in a lobby, including rooms waiting to play. The local server has one lobby. On Vercel each warm worker has its own lobby, and the worker owning a room runs its server-mode rounds. The worker's socket caps and address limits are separate. Treat a measured room count as evidence about that workload and worker only. [Connection limits](vercel.md#connection-limits)

## Fish game Cloud results

Measured on 20 December 2026 with Node v24.22.3 on Linux x86-64, AMD EPYC 9V74 under KVM. The Cloud cgroup exposed five logical CPUs with a four-CPU quota (`cpu.max` was `400000 100000`) and a 16 GiB memory limit. No additional cgroup throttling was recorded between the resource checks. Each local case ran twice, ascending and then descending in room count. Each regional case ran once. Pre-worker RSS ranged from 35.6 to 36.1 MiB.

CPU and peak RSS show the range across trials. The two gap columns show the highest value observed in any trial for that row. Round drift is signed and covers all completed rounds in the row. The server games have 29–36 seconds of simulated play. Direct and idle rows have no server round clock.

| Worker and mode | Rooms | CPU (% of one core) | Peak RSS (MiB) | p99 gap (ms) | Max gap (ms) | Round drift (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Local idle | 0 | 0.95–1.12 | 38.2–38.3 | 16.95 | 33.68 | — |
| Local server | 1 | 1.67–1.94 | 44.1–44.8 | 17.37 | 25.19 | +1.7 to +2.0 |
| Local server | 12 | 4.38–4.49 | 50.8–51.4 | 17.12 | 30.51 | −4.1 to +14.5 |
| Local server | 24 | 6.09–6.36 | 54.8–55.8 | 17.17 | 39.81 | −13.3 to +10.0 |
| Local server | 48 | 9.89–10.11 | 61.6–62.9 | 17.52 | 35.92 | −8.5 to +10.0 |
| Local direct | 12 | 1.16–1.24 | 39.7–40.2 | 16.87 | 28.47 | — |
| Local direct | 48 | 1.08–1.10 | 44.6–44.7 | 16.73 | 22.80 | — |
| Regional owner with memory cache, server | 48 | 10.15 | 64.0 | 17.14 | 25.91 | −11.9 to −1.2 |
| Regional owner with memory cache, direct | 48 | 1.56 | 48.5 | 16.78 | 24.21 | — |

Each local 48-room server trial handled 60,768 input messages and counted about 157,000 frame deliveries totalling 291–293 MB of payloads over the completed rounds. The 48-room direct trials forwarded 576 setup signals each, verified the result awards and published zero game boards. The regional server trial made 2,448 cache reads and 636 writes in the 29-second measurement window. The regional direct trial made 2,592 reads and 672 writes in 30 seconds. Those counts measure the owner's requests to the memory cache stand-in.

All 218 rounds in the 16 normal trials finished within 15 ms of their simulated times. No normal callback gap exceeded the cap. The largest gap was 39.81 ms, about 23.14 ms beyond the nominal interval. In the deliberate pause trial, the 350 ms block produced a 354.76 ms callback gap. The 36-second beach round took 36.174 seconds, consistent with discarding about 175 ms of elapsed time.

The local simulation and publication path sustained 48 four-seat rooms in this workload. The test reached the admission limit before finding a clock-saturation threshold. These runs support keeping the existing catch-up cap and room limit. Production capacity still depends on socket IO, the deployed worker size and scheduling, and cross-worker cache traffic.
