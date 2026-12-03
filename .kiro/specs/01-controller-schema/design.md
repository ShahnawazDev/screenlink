# Design: 01-controller-schema

## Overview

A pure TypeScript module with one runtime dependency (`zod@4`). No DOM or Node APIs, so both apps, the portal and future transports can import it. Every type is inferred from its Zod schema (`z.infer`), so schema and type cannot drift.

## File layout

```
packages/screenlink-core/src/
├── index.ts                      # re-exports ./schema
└── schema/
    ├── index.ts                  # public barrel
    ├── primitives.ts             # PROTOCOL_VERSION, Id, Label(n), UnitInterval, SignedUnit, Seq, Timestamp
    ├── manifest.ts               # 4 mode schemas + ControllerManifest union + HostMessage
    ├── events.ts                 # input events, lifecycle events, PhoneMessage union
    ├── errors.ts                 # DecodeError type, codes, zod-issue → DecodeError mapper
    ├── codec.ts                  # encode*/decode*, MAX_PACKET_BYTES
    ├── arbitraries.ts            # fast-check arbitraries (test-only, but exported for Spec 2 tests)
    ├── codec.roundtrip.test.ts   # Properties 1 and 2
    ├── codec.never-throw.test.ts # Property 3
    └── schema.examples.test.ts   # example-based edge cases (bounds, uniqueness, NaN)
```

`arbitraries.ts` is not re-exported from `schema/index.ts`, so app bundles never pull in `fast-check`. Tests import it by path.

## Data model

### Envelope

```ts
// Host → Phone
type HostMessage = { v: 1; ts: number; type: 'MANIFEST'; manifest: ControllerManifest }

// Phone → Host
type PhoneMessage = InputEvent | LifecycleEvent   // each: { v: 1; ts: number; type: ...; playerId: string; ... }
```

`MANIFEST` is the only Host → Phone type in this spec. Spec 2 may add host-side system messages (e.g. `ROOM_STATE`) to the same union.

### ControllerManifest

`z.discriminatedUnion('mode', [Joystick, Poll, LaserPad, ChoiceCards])`, all variants sharing `{ manifestId, revision }`.

Cross-field rules use `.superRefine` on the variant:
- Poll: option IDs unique.
- ChoiceCards: card IDs unique.
- LaserPad: `slideIndex < slideCount`.

All object schemas use `z.strictObject` so unknown keys are rejected. This keeps round-trip equality exact and blocks prototype-pollution keys from reaching consumers.

### Numbers

`z.number().finite()` everywhere (rejects NaN/±Infinity). Coordinates use bounded helpers: `SignedUnit = z.number().min(-1).max(1)`, `UnitInterval = z.number().min(0).max(1)`. `-0` survives `JSON.stringify` as `0`, so arbitraries normalize `-0` to `0` (see Testing).

## Codec

```ts
export const MAX_PACKET_BYTES = 16 * 1024

type DecodeResult<T> = { ok: true; value: T } | { ok: false; error: DecodeError }

export function decodeHostMessage(raw: unknown): DecodeResult<HostMessage>
export function decodePhoneMessage(raw: unknown): DecodeResult<PhoneMessage>
export function encodeHostMessage(msg: HostMessage): string
export function encodePhoneMessage(msg: PhoneMessage): string
```

Decode pipeline, each step returning early with a DecodeError:

1. `typeof raw !== 'string'` → `NOT_A_STRING`
2. `raw.length * 3 > MAX_PACKET_BYTES` (cheap upper bound) then exact `TextEncoder` byte length check → `PACKET_TOO_LARGE`
3. `JSON.parse` inside try/catch → `INVALID_JSON`
4. Envelope pre-check with a loose schema `{ v, type }` → `UNSUPPORTED_VERSION` / `UNKNOWN_TYPE`
5. `schema.safeParse(parsed)` → `INVALID_PAYLOAD` with mapped issues
6. Outer `try/catch` around the whole function as a last line of defence → `INVALID_PAYLOAD` with message `"internal validation error"`

`safeParse` never throws for data errors, and step 6 covers stack overflows from pathological nesting. The packet size cap bounds nesting depth in practice.

Encode always calls `schema.parse` before `JSON.stringify`. Core has no build-mode flag, and the cost is small at these payload sizes. Encoding an invalid message is a programmer error and throwing there is intended.

### DecodeError

```ts
type DecodeErrorCode = 'NOT_A_STRING' | 'PACKET_TOO_LARGE' | 'INVALID_JSON'
  | 'UNSUPPORTED_VERSION' | 'UNKNOWN_TYPE' | 'INVALID_PAYLOAD'
interface DecodeError { code: DecodeErrorCode; message: string; issues: { path: (string | number)[]; message: string }[] }
```

Zod 4 issue paths may contain symbols; the mapper converts them with `String()` so the error stays JSON-serializable.

## Correctness properties

Each property maps to Requirement 6 and runs with `{ numRuns: 1000 }`.

**Property 1, manifest round-trip.** For any `m` from `arbHostMessage`, `decodeHostMessage(encodeHostMessage(m))` deep-equals `{ ok: true, value: m }`.
_Validates: 2.1–2.7, 5.1–5.2, 5.6, 6.1_

**Property 2, phone message round-trip.** For any `e` from `arbPhoneMessage`, `decodePhoneMessage(encodePhoneMessage(e))` deep-equals `{ ok: true, value: e }`.
_Validates: 3.1–3.3, 4.1–4.2, 6.2_

**Property 3, never throw.** For any input `x` drawn from `fc.oneof(fc.anything(), fc.string(), fc.json(), mutatedValidPacket, oversizedString, protoPollutionPacket)`, calling `decodeHostMessage(x)` and `decodePhoneMessage(x)` does not throw, and the result satisfies exactly one of:
- `ok: true` and the value passes the corresponding schema's `safeParse`; or
- `ok: false`, `error.code` is a known code, `error.issues` is an array, and `JSON.parse(JSON.stringify(error))` deep-equals `error`.
_Validates: 1.3–1.4, 5.3–5.5, 6.3_

`mutatedValidPacket` takes an encoded valid message, parses it, then applies one random mutation (delete a key, replace a value with `fc.anything()`, add an unknown key, flip `v`) before re-stringifying. This exercises near-valid packets, which random junk rarely reaches.

## Arbitraries

Built by hand in `arbitraries.ts`, mirroring each schema, rather than derived from Zod at runtime. Rules:
- Unique IDs via `fc.uniqueArray(arbId, { minLength, maxLength })`.
- Doubles via `fc.double({ min, max, noNaN: true, noDefaultInfinity: true })` then `.map(n => (Object.is(n, -0) ? 0 : n))`.
- `laser-pad` generates `slideCount` first, then `slideIndex` in `[0, slideCount)` with `fc.chain`.

A sanity test asserts every arbitrary's output passes its schema, so an arbitrary that drifts from its schema fails loudly instead of silently weakening the round-trip property.

## Alternatives considered

- **Deriving arbitraries from Zod (e.g. `zod-fast-check`).** Less code, but no maintained Zod 4 support at the time of writing and weaker control over cross-field constraints. Rejected.
- **`z.object` (strip unknown keys) instead of `z.strictObject`.** More forward-compatible, but breaks exact round-trip on extra keys and silently drops data. Rejected for v1; a version bump handles evolution.
- **Throwing decode + caller try/catch.** Simpler, but every transport adapter would need its own guard. Rejected in favour of a result type.

## Risks

- 1,000 runs × 3 properties with `fc.anything()` should stay under a few seconds. If CI time grows, `numRuns` can be read from an env var.
