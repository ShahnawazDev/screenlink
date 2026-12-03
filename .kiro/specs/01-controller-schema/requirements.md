# Requirements: 01-controller-schema

## Introduction

The Declarative Dynamic Controller-Morph Protocol defines every message exchanged between a Host (laptop/TV screen running Couch Arena or Stage Pulse) and a Phone (controller). The Host sends a `ControllerManifest` that tells the Phone which UI to render. The Phone re-renders in place, with no page reload, whenever a new manifest arrives. The Phone sends input events and lifecycle events back.

All schemas live in `packages/screenlink-core/src/schema/` and are written with Zod 4. This spec covers schemas, the wire codec and property-based tests. Transport, room state and React rendering are out of scope (see `02-room-transport-fsm`).

## Glossary

- **Host**: the app instance that owns the room and the shared screen.
- **Phone**: a connected controller client.
- **ControllerManifest**: a Host → Phone message describing the UI the Phone must render.
- **Mode**: one of `joystick`, `poll`, `laser-pad`, `choice-cards`.
- **Packet**: one serialized protocol message on the wire (a JSON string).
- **DecodeError**: a structured, serializable error object returned instead of throwing.

## Requirement 1: Protocol envelope

**User story:** As a developer, I want every packet to share one envelope, so that any receiver can identify direction, version and type before validating the body.

1. THE schema module SHALL define a protocol version constant `PROTOCOL_VERSION = 1`.
2. EVERY packet SHALL contain `v` (protocol version), `type` (string discriminator) and `ts` (non-negative integer milliseconds).
3. WHEN a packet's `v` differs from `PROTOCOL_VERSION`, THE decoder SHALL return a DecodeError with code `UNSUPPORTED_VERSION`.
4. WHEN a packet's `type` is not a known type for the expected direction, THE decoder SHALL return a DecodeError with code `UNKNOWN_TYPE`.

## Requirement 2: ControllerManifest (Host → Phone)

**User story:** As a Host, I want to send a typed manifest, so that a Phone morphs into the right controller instantly.

1. THE ControllerManifest SHALL be a discriminated union on `mode` with exactly four variants: `joystick`, `poll`, `laser-pad`, `choice-cards`. (Spec `02-room-transport-fsm`, Requirement 1, later adds `lobby`, `follow` and `qa`.)
2. EVERY manifest SHALL carry `manifestId` (non-empty string, max 64 chars) and `revision` (non-negative integer) so receivers can discard stale manifests.
3. THE `joystick` variant SHALL contain: a stick config (`deadzone` in [0, 1)), 1–4 action buttons with unique ids (each with `id`, `label` 1–24 chars, optional `kind: "action" | "boost"`), and `tilt: { enabled: boolean }` that is optional.
4. THE `poll` variant SHALL contain: `pollId`, `question` (1–200 chars), 2–6 options each with a unique `id` and `label` (1–60 chars), and `locked: boolean`.
5. THE `laser-pad` variant SHALL contain: `slideIndex` and `slideCount` (integers, `0 ≤ slideIndex < slideCount`), `showPrevNext: boolean`, and `haptics: { pulseMs: integer 0–500 }`.
6. THE `choice-cards` variant SHALL contain: `roundId`, `purpose: "modifier" | "qa-upvote"`, and 2–4 cards each with a unique `id`, `title` (1–40 chars) and optional `body` (≤ 140 chars).
7. IF button, option or card IDs within a manifest are not unique, THEN THE validator SHALL reject the manifest with code `INVALID_PAYLOAD`.
8. Free-text fields (labels, questions, titles, captions, card bodies, notice text, the JOIN key) SHALL reject C0 control characters other than tab, line feed and carriage return, DEL, and unpaired surrogates. JSON escapes those to 6 bytes each, so this keeps every valid manifest under `MAX_PACKET_BYTES`.

## Requirement 3: Phone → Host input events

**User story:** As a Host, I want typed input events, so that game and presentation logic never handles unvalidated data.

1. THE schema module SHALL define input events: `JOYSTICK` (`x`, `y` each finite in [-1, 1]), `BUTTON` (`buttonId`, `pressed: boolean`), `POLL_VOTE` (`pollId`, `optionId`), `LASER_MOVE` (`x`, `y` each finite in [0, 1]), `SLIDE_NAV` (`direction: "prev" | "next"`), `QA_SUBMIT` (`text` 1–280 chars), `QA_UPVOTE` (`questionId`), `CARD_VOTE` (`roundId`, `cardId`).
2. EVERY input event SHALL carry `playerId` (non-empty string, max 64 chars) and `seq` (non-negative integer, monotonically assigned by the Phone) so receivers can order and de-duplicate events.
3. THE schema module SHALL reject `NaN` and `±Infinity` in all numeric fields.

## Requirement 4: Lifecycle events

**User story:** As a Host, I want explicit lifecycle events, so that the room can track presence and reconnects.

1. THE schema module SHALL define `JOIN` (`playerId`, `displayName` 1–24 chars), `HEARTBEAT` (`playerId`), `DISCONNECT` (`playerId`, `reason: "user" | "timeout" | "transport"`), and `REJOIN` (`playerId`, `lastSeq` non-negative integer).
2. THE Phone → Host union SHALL be the combination of input events (Req. 3) and lifecycle events (Req. 4), discriminated on `type`.

## Requirement 5: Codec

**User story:** As a transport author, I want encode/decode functions, so that adapters move strings without knowing the schemas.

1. THE codec SHALL expose `encodeHostMessage`, `decodeHostMessage`, `encodePhoneMessage` and `decodePhoneMessage`.
2. `decode*` SHALL accept `unknown` input and return a result `{ ok: true, value } | { ok: false, error: DecodeError }`.
3. `decode*` SHALL NEVER throw, for any input, including non-strings, invalid JSON, deeply nested objects, prototype-polluting keys (`__proto__`, `constructor`) and packets larger than `MAX_PACKET_BYTES` (16 KiB).
4. IF the input exceeds `MAX_PACKET_BYTES`, THEN THE decoder SHALL return code `PACKET_TOO_LARGE` without parsing.
5. A DecodeError SHALL contain `code` (`NOT_A_STRING | PACKET_TOO_LARGE | INVALID_JSON | UNSUPPORTED_VERSION | UNKNOWN_TYPE | INVALID_PAYLOAD`), `message` (string) and `issues` (array of `{ path: (string | number)[], message: string }`), and SHALL be JSON-serializable.
6. `encode*` SHALL accept only typed, valid messages and return a JSON string, and SHALL throw for a message whose encoding exceeds `MAX_PACKET_BYTES`, so every packet sent is one the receiver accepts.

## Requirement 6: Correctness properties (fast-check)

1. FOR ANY valid ControllerManifest, `decodeHostMessage(encodeHostMessage(m))` SHALL return `ok: true` with a value deep-equal to `m`.
2. FOR ANY valid Phone → Host message, `decodePhoneMessage(encodePhoneMessage(e))` SHALL return `ok: true` with a value deep-equal to `e`.
3. FOR ANY arbitrary input (junk strings, arbitrary JSON values, mutated valid packets), `decode*` SHALL NOT throw and SHALL return either `ok: true` with a schema-valid value or `ok: false` with a well-formed DecodeError.
4. Each property SHALL run at least 1,000 cases of the kind it is about (Property 1 runs 1,000 manifests, not 1,000 host messages of any type).

## Non-goals

- Transport, signaling, room state, React rendering (Spec 2).
- Binary encodings; JSON is sufficient for 60 FPS joystick input at this payload size.
