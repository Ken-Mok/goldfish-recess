# 0001. Direct room hosting with a server fallback

Status — Accepted. This records the existing room design.

## Context

Online players need one shared simulation and a way to play when their browsers or networks cannot open a direct link. Running the simulation on the host's device lets a connected room exchange live controls and boards without putting that traffic through the room server.

## Decision

Default to **WebRTC 直連** when the browser creating the room supports data channels. The host's browser runs the simulation and exchanges controls and boards with each guest. The room server coordinates membership, invitations, readiness and stars in both modes.

Keep **Vercel 伺服器** available as the fallback. A browser without data channel support defaults to server mode when creating a room. For an existing direct room, the host can choose the fallback in the lobby or round instructions. The server then runs the simulation and carries gameplay traffic over WebSockets. The room keeps its invitation, seats and stars.

## Consequences

Direct play depends on the host's browser and working links to its guests. The direct host can see private round state and controls the scores, so use direct mode with trusted players. Server mode moves the simulation and gameplay traffic to the server, and gives players an option when they cannot connect directly or want the simulation off the host's device.

See the [glossary](../../CONTEXT.md) for room vocabulary, the [operations guide](../vercel.md#what-runs-where) for transport and recovery details, and the [direct play check](../../tests/direct_play.py) for the default, retry and fallback cases.
