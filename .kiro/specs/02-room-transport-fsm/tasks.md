# Tasks: 02-room-transport-fsm

- [x] 1. Protocol extensions
  - Add `lobby`, `follow`, `qa` modes and laser-pad `actions` to `schema/manifest.ts`; `NOTICE`, `HAPTIC`, `PONG` host messages.
  - Add `LOBBY_UPDATE`, `LASER_MOVE.active`, `JOIN.role/key` to `schema/events.ts`.
  - Extend `schema/arbitraries.ts` and the coverage tests so every mode and message type is generated.
  - _Requirements: 1.1–1.5_

- [x] 2. Room state machine
  - `room/types.ts`, `room/copy.ts` (default Signal Ghost micro-copy), `room/reducer.ts`, `room/selectors.ts`.
  - _Requirements: 3.1–3.11_

- [x] 3. Room property tests
  - `room/arbitraries.ts` (event sequences over a small player pool).
  - `room/reducer.invariants.test.ts`: Properties 1, 2 and 4 at 1,000 runs.
  - `room/reducer.tally.test.ts`: Property 3 at 1,000 runs.
  - `room/reducer.examples.test.ts`: grace window, rejoin, room full, presenter key, Q&A limits.
  - _Requirements: 6.1–6.4_

- [x] 4. Transports
  - `transport/types.ts`, `transport/frame.ts`, `transport/broadcast.ts`, `transport/webrtc.ts` (PeerJS, injectable for tests), `transport/room-code.ts`.
  - Tests: BroadcastChannel addressing and junk-frame rejection; WebRTC adapter against a fake peer.
  - _Requirements: 2.1–2.7_

- [x] 5. Room host and phone session
  - `room/host.ts` (`RoomHost`: binds peers to players, runs the reducer, sends effects, ticks).
  - `phone/session.ts`, `phone/identity.ts`.
  - Integration test: host and two phones over BroadcastChannel, including a duplicate vote notice and a ghost-then-rejoin.
  - _Requirements: 3.4–3.6, 4.1–4.4_

- [x] 6. React renderer
  - `react/DynamicController.tsx` and one control per mode, `SignalGhostBanner`, `Toasts`, `QrCode`, `usePhoneSession`, `useRoomHost`.
  - Render property test: Property 5.
  - _Requirements: 5.1–5.5, 6.5_

- [x] 7. Verify
  - `npm run typecheck` and `npm run test` pass from the repo root.
