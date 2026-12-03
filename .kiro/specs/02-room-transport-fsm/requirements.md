# Requirements: 02-room-transport-fsm

## Introduction

This spec adds the runtime half of `@screenlink/core`: a transport interface with two adapters, a deterministic room state machine, a phone session client and the `<DynamicController />` React renderer. It also extends the Spec 1 protocol with what Couch Arena (Spec 3) and Stage Pulse (Spec 4) need.

## Glossary

- **Seat**: a player's place in the room. A seat is `active` or `ghost` (disconnected, held for the grace window).
- **Ballot**: the vote tally behind a `poll` or `choice-cards` manifest.
- **Role**: a group of seats that share a manifest (`player`, `audience`, `presenter`).
- **Signal Ghost**: the product name for a disconnected seat being held.

## Requirement 1: Protocol extensions

1. THE ControllerManifest union SHALL add three modes: `lobby` (title, 2–8 colors with `taken` flags, `selectedColorId`, `ready`), `follow` (slide index/count, title, optional caption) and `qa` (prompt, `canSubmit`, up to 10 questions with vote counts).
2. THE `laser-pad` mode SHALL accept up to 3 optional `actions` buttons (e.g. "Launch Poll").
3. THE Phone → Host union SHALL add `LOBBY_UPDATE` (`colorId`, `ready`); `LASER_MOVE` SHALL accept an optional `active` flag; `JOIN` SHALL accept an optional `role` and `key`.
4. THE Host → Phone union SHALL add `NOTICE` (code, tone, text ≤ 160 chars), `HAPTIC` (1–10 durations, each 0–1000 ms) and `PONG`. Notices the phone acts on (`WELCOME`, `WELCOME_BACK`, `SEAT_EXPIRED`, `ROOM_FULL`, `SEAT_MOVED`) SHALL always be sent; an app's empty line for one of them falls back to the default.
5. The Spec 1 round-trip and never-throw properties SHALL cover every new variant.

## Requirement 2: Transport interface

1. THE core package SHALL define `HostTransport` and `PhoneTransport` interfaces that move encoded strings and report connection status. Transports SHALL NOT parse protocol messages.
2. THE BroadcastChannel adapter SHALL work with no server and no network, between same-origin tabs or windows.
3. THE BroadcastChannel adapter SHALL validate its frame wrapper with a Zod schema and SHALL deliver a frame only to its addressee.
4. WHEN a phone tab closes, THE BroadcastChannel phone adapter SHALL send a best-effort `bye` frame so the host can ghost the seat at once.
5. THE WebRTC adapter SHALL use PeerJS DataChannels with the free public PeerJS broker by default, overridable through `VITE_PEERJS_*` settings, and SHALL need no API key.
6. THE WebRTC adapter SHALL accept only string payloads and SHALL report peer closes.
7. IF the PeerJS broker is unreachable, THEN THE host SHALL keep the BroadcastChannel adapter working and report the WebRTC adapter's error status.

## Requirement 3: Room state machine

1. THE room reducer SHALL be a pure function `(state, event) → { state, effects }` with no clock, randomness or I/O; time arrives in events.
2. WHEN a JOIN arrives for an unknown player AND a seat is free, THE room SHALL seat the player in the requested role if allowed, else in the default role.
3. IF the room is full, THEN THE room SHALL reject the JOIN and send a `ROOM_FULL` notice.
4. WHEN a JOIN, REJOIN, HEARTBEAT or input arrives for an existing seat, THE room SHALL NOT create a second seat; a ghost seat SHALL become active again and receive its current manifest and a `WELCOME_BACK` notice. A JOIN for an active seat (a reload, a second tab) SHALL get the same notice and manifest.
5. WHEN a seat's transport closes, OR no message arrives within the heartbeat timeout (3.5 s), THE room SHALL mark the seat `ghost` and hold it for the grace window (30 s).
6. WHEN the grace window passes without a message, THE room SHALL free the seat. A `DISCONNECT` with reason `user` SHALL free it at once.
7. THE room SHALL drop continuous and button inputs whose `seq` is not greater than the last accepted `seq` for that seat.
8. THE room SHALL record at most one vote per voter per ballot, whatever the arrival order. Duplicate votes SHALL be rejected with a `DUPLICATE_VOTE` notice; votes on a locked ballot with `BALLOT_CLOSED`.
9. WHEN the host morphs a role (or one seat) into a manifest, THE room SHALL stamp a room-wide monotonic `revision`, store it and send it to every active seat it applies to. A `poll` or `choice-cards` manifest SHALL open its ballot.
10. THE room SHALL own Q&A: one question per `(player, seq)`, per-seat and total limits, one upvote per voter per question, and live refresh of every `qa` manifest.
11. Scores SHALL change only through host `score` events whose delta is a safe integer, and SHALL stay within [0, `Number.MAX_SAFE_INTEGER`]; any other delta (a fraction, NaN, ±Infinity) is ignored. Scores SHALL survive a ghost-then-rejoin.
12. WHEN a second connection joins with the player id of a seat that another live connection holds, THE host SHALL move the seat to the new connection, send the old connection `SEAT_MOVED`, and ignore everything the old connection sends afterwards, so two tabs sharing one identity cannot trade the seat back and forth.

## Requirement 4: Phone session

1. THE phone session SHALL send JOIN on first connect and REJOIN after a reconnect, a HEARTBEAT every second, and stamp each input with a `seq` that keeps increasing across page reloads.
2. THE phone session SHALL expose status `connecting | live | reconnecting | closed`; `reconnecting` drives the Signal Ghost banner.
3. WHEN a `SEAT_EXPIRED` notice arrives, THE session SHALL send a fresh JOIN. WHEN `SEAT_MOVED` or `ROOM_FULL` arrives, THE session SHALL stop and show why. IF its own JOIN cannot be encoded (a mangled link), THEN THE session SHALL stop with an error instead of retrying.
4. THE session SHALL offer `simulateDrop(ms)` so a tester can watch the Signal Ghost flow on one device.

## Requirement 5: `<DynamicController />`

1. THE component SHALL render every manifest mode on a 320 px-wide viewport with touch targets of at least 48 px.
2. WHEN a new manifest arrives, THE component SHALL swap the controller in place with no reload.
3. THE component SHALL call `navigator.vibrate` on button presses and on `HAPTIC` messages where the API exists, and do nothing where it does not.
4. THE component SHALL show the Signal Ghost banner while the session is reconnecting, and toast notices.
5. THE component SHALL respect `prefers-reduced-motion`.
6. WHILE the session is not live, THE component SHALL dim the controller and make it inert, so it never confirms a tap that was not sent. WHEN the session has closed, it SHALL offer a Rejoin action.
7. THE stick and the laser pad SHALL also work from a keyboard (arrow keys; WASD for the stick).

## Requirement 6: Correctness properties (fast-check)

1. FOR ANY sequence of 1–80 room events (JOIN, REJOIN, DISCONNECT, transport close, HEARTBEAT, INPUT, votes, MORPH, score, lock, tick) over 1,000+ runs, after every step: seat IDs are unique, seats never exceed capacity, every seat has exactly one presence entry, and the revision never decreases.
2. FOR ANY such sequence, a seat's score changes only by a `score` event aimed at it with a safe-integer delta, and then becomes `min(MAX_SAFE_INTEGER, max(0, score + delta))`.
3. FOR ANY ballot and any list of vote packets with duplicates and shuffled order, `sum(votes) === uniqueVoters`, each voter's recorded option is their first valid packet's option, and no count is negative.
4. FOR ANY event sequence, replaying it yields a deep-equal state and effect list (determinism).
5. FOR ANY valid manifest, `<DynamicController />` renders to a string without throwing.

## Non-goals

- TURN relays. Phones on networks that block peer-to-peer fall back to the virtual phone.
- Persisting rooms across host reloads.
