# Design: 02-room-transport-fsm

## Overview

```
 Phone tab / phone                         Host tab (laptop, TV)
 ┌──────────────────────┐                  ┌──────────────────────────────────┐
 │ <DynamicController/> │                  │ app (Couch Arena / Stage Pulse)  │
 │   ▲ manifest  │input │                  │   ▲ effects, state    │ morph,   │
 │ PhoneSession  ▼      │                  │ RoomHost             ▼ score    │
 │   codec (Spec 1)     │                  │   codec ─ reducer (pure FSM)     │
 │ PhoneTransport ──────┼── strings ──────►│ HostTransport[] (bc + rtc)       │
 └──────────────────────┘                  └──────────────────────────────────┘
```

The three tiers are transport (moves strings), protocol (Spec 1 codec validates every string) and room (pure reducer). Transports never see typed messages and the reducer never sees strings.

## Package layout

```
src/
├── index.ts          # schema + room + transport + phone (no React)
├── schema/           # Spec 1, extended (Requirement 1)
├── room/             # types, copy, reducer, selectors, host, arbitraries (test-only), tests
├── transport/        # types, frame, broadcast, webrtc, room-code, tests
├── phone/            # session, identity
└── react/            # DynamicController, controls, banner, toasts, QR, hooks  → "@screenlink/core/react"
```

`@screenlink/core/react` is a separate subpath export so a Node consumer (for example a chaos-test harness) can use the protocol and room without React. React is a peer dependency.

## Room state machine

### Seat lifecycle

```mermaid
stateDiagram-v2
  [*] --> active: JOIN (seat free)
  active --> ghost: transport closed / heartbeat timeout (3.5 s)
  ghost --> active: any message from the player (REJOIN, JOIN, HEARTBEAT, input)
  ghost --> [*]: tick after grace window (30 s)
  active --> [*]: DISCONNECT reason=user
```

### State

```ts
interface RoomState {
  config: RoomConfig            // capacity, grace, timeouts, roles, limits, notice copy
  now: number                   // max event time seen (monotonic)
  revision: number              // stamped onto every stored manifest
  seats: Seat[]                 // ordered; IDs unique (Property 1)
  presence: Record<id, { lastSeq, lastSeenAt }>   // hot path, split from seats
  roleManifests: Record<role, ControllerManifest>
  seatManifests: Record<id, ControllerManifest>    // per-seat override (lobby colour state)
  ballots: Record<ballotId, Ballot>                // votes per option + voter → option
  questions: Question[]
  nextQuestion: number
}
```

`presence` changes on every joystick packet; `seats`, `ballots`, `questions` and the manifest maps keep their object identity unless they really change. `RoomHost` notifies React subscribers only when one of those identities changes, so 60 FPS input never re-renders the host UI.

### Events and effects

Events: `phone` (a decoded `PhoneMessage`), `transport-closed`, `tick`, `morph`, `score`, `lock-ballot`. Every event carries `at`; the reducer uses `max(state.now, at)`.

Effects: `send` (a `HostMessage` to one player), `input` (an accepted input for the app), `joined`, `ghosted`, `left`, `rejected` (with a reason). The app reads effects for toasts and game logic; `RoomHost` turns `send` effects into transport calls.

### Ordering rules

- Continuous and button inputs (`JOYSTICK`, `BUTTON`, `LASER_MOVE`, `SLIDE_NAV`, `LOBBY_UPDATE`) need `seq > lastSeq`.
- Votes, upvotes and Q&A submits are idempotent by key (voter + ballot, voter + question, author + seq), so they are processed in any order and only raise `lastSeq`.
- The phone starts `seq` at `Date.now()`, so a reloaded tab's inputs are never mistaken for stale ones.

### Ballots

A `poll` manifest opens the ballot `pollId`; a `choice-cards` manifest opens `roundId`. Re-sending a manifest with the same options keeps the tally; different options reset it. `lock-ballot` closes it and updates any `poll` manifest that shows it.

### Roles

`config.roles` lists extra roles with a seat cap and an optional key (Stage Pulse's presenter). A JOIN asking for a role it cannot have is seated in the default role and gets a `ROLE_DENIED` notice.

## Transports

```ts
interface HostTransport {
  id: string; status: TransportStatus
  onMessage(fn: (peerId, raw) => void); onPeerClose(fn: (peerId) => void); onStatus(fn)
  send(peerId, raw); close()
}
interface PhoneTransport {
  id: string; status: TransportStatus
  onMessage(fn: (raw) => void); onStatus(fn); send(raw); close()
}
```

**BroadcastChannel.** Channel `screenlink:<roomCode>`. Frames are `{ sl: 1, kind: 'hello' | 'data' | 'bye', from, to, data? }`, validated with Zod. The host answers a phone's `hello` so the phone knows a host is listening; phones send `bye` on `pagehide`.

**WebRTC (PeerJS).** The host registers peer ID `screenlink-<app>-<ROOMCODE>` on the broker; phones connect to it with `serialization: 'raw'`, reliable and ordered. PeerJS is loaded with a dynamic `import()` so tests and the BroadcastChannel path never load it. A factory parameter lets tests inject a fake peer.

`RoomHost` binds each connection to the first `playerId` it JOINs with and drops messages from that connection that claim another ID. A new connection for the same player (a reconnect) replaces the old binding.

## Phone session

`PhoneSession` owns the transport, identity (`playerId` and a generated display name in `sessionStorage`), `seq`, heartbeats every 1 s, and reconnects with backoff (WebRTC). It exposes a snapshot `{ status, manifest, notices, playerId }` for `useSyncExternalStore`. A host is treated as gone when nothing arrives for 4 s; the host answers each HEARTBEAT with `PONG`.

## React renderer

`<DynamicController manifest onInput status notices />` is presentational; `usePhoneSession()` supplies its props. Each mode is its own component. Controls use Pointer Events with pointer capture; the joystick and laser pad send at most one packet per animation frame and only when the value changed. Styling is Tailwind; apps add `@source` for the core package so its classes are generated.

## Correctness properties

**Property 1, seat integrity.** For any event sequence, after every step: seat IDs are unique, `seats.length ≤ maxSeats`, the keys of `presence` equal the seat IDs, and `revision` never decreases. _Validates 3.2–3.6, 6.1_

**Property 2, score integrity.** For any event sequence, for every seat present before and after a step: its score is unchanged unless the step is a `score` event for that seat, in which case it equals `max(0, before + delta)`. New seats start at 0. _Validates 3.11, 6.2_

**Property 3, tally conservation.** For any poll and any list of vote packets from joined voters, with duplicates and shuffled order: `sum(votes) === Object.keys(voters).length`, each voter's option is the option of their first valid packet in arrival order, and every count is a non-negative integer. _Validates 3.8, 6.3_

**Property 4, determinism.** For any event sequence, reducing it twice gives deep-equal states and effects. _Validates 3.1, 6.4_

**Property 5, renderer totality.** For any valid manifest, `renderToString(<DynamicController manifest={m} />)` does not throw. _Validates 5.1, 6.5_

Ballot integrity (every count equals the number of voters who chose that option, voters only choose listed options) is checked inside Property 1's step loop too, because random sequences also vote.

## Alternatives considered

- **Seats keyed by ID in a map.** Duplicate IDs would be impossible by construction, which makes Property 1 meaningless. An ordered array keeps seat order for the UI and keeps the property honest.
- **A hand-written WebSocket signaling server.** It needs hosting. PeerJS's public broker is free, keyless and replaceable by env vars.
- **Dropping every out-of-order packet.** Simple, but it would lose real votes. Key-based idempotency keeps them.
