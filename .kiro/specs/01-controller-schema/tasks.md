# Tasks: 01-controller-schema

- [ ] 1. Primitives and errors
  - Create `schema/primitives.ts` (`PROTOCOL_VERSION`, `Id`, `label(max)`, `SignedUnit`, `UnitInterval`, `Seq`, `Timestamp`).
  - Create `schema/errors.ts` (`DecodeErrorCode`, `DecodeError`, `fromZodError`, `decodeError(code, message)`).
  - _Requirements: 1.1–1.2, 3.3, 5.5_

- [ ] 2. ControllerManifest schemas
  - Create `schema/manifest.ts` with `JoystickManifest`, `PollManifest`, `LaserPadManifest`, `ChoiceCardsManifest`, `ControllerManifest` and `HostMessage`, using `z.strictObject` and `superRefine` for uniqueness and slide bounds.
  - Export inferred types.
  - _Requirements: 2.1–2.7_

- [ ] 3. Phone → Host event schemas
  - Create `schema/events.ts` with the eight input events, four lifecycle events and the `PhoneMessage` discriminated union.
  - _Requirements: 3.1–3.3, 4.1–4.2_

- [ ] 4. Codec
  - Create `schema/codec.ts` implementing the six-step decode pipeline and validating encoders.
  - Create `schema/index.ts` barrel and re-export it from `src/index.ts` (exclude `arbitraries.ts`).
  - _Requirements: 1.3–1.4, 5.1–5.6_

- [ ] 5. Example-based edge-case tests
  - `schema/schema.examples.test.ts`: option count 1 and 7 rejected, duplicate option IDs rejected, `slideIndex === slideCount` rejected, NaN/Infinity rejected, unknown key rejected, wrong `v` gives `UNSUPPORTED_VERSION`, unknown `type` gives `UNKNOWN_TYPE`, 17 KiB string gives `PACKET_TOO_LARGE`, non-string gives `NOT_A_STRING`.
  - _Requirements: 1.3–1.4, 2.4–2.7, 3.3, 5.3–5.5_

- [ ] 6. Arbitraries
  - Create `schema/arbitraries.ts` with `arbControllerManifest`, `arbHostMessage`, `arbPhoneMessage`, `arbMutatedPacket`, `arbJunk`.
  - Add a sanity test that each valid arbitrary passes its schema (1,000 runs).
  - _Requirements: 6.4_

- [ ] 7. Property tests
  - `codec.roundtrip.test.ts`: Properties 1 and 2, `numRuns: 1000`.
  - `codec.never-throw.test.ts`: Property 3, `numRuns: 1000`.
  - _Requirements: 6.1–6.4_

- [ ] 8. Verify
  - `npm run typecheck` and `npm run test` pass from the repo root.
