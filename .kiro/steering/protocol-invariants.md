---
inclusion: always
---

## Protocol Invariants

These rules are strictly enforced and must be followed in all contributions.

### Architectural Boundaries

- **apps/couch-arena** and **apps/stage-pulse** MUST NEVER import from each other
- Apps may only import shared code from **packages/screenlink-core**, through `@screenlink/core` and `@screenlink/core/react`
- Crossing this boundary couples the apps and breaks the monorepo structure. The `verify-skeleton-isolation` hook checks it at the end of every agent turn

### Message Validation

- All host-to-phone and phone-to-host messages **must** be validated through Zod schemas
- These schemas must be defined in **packages/screenlink-core/src/schema**
- Never hand-build packets: send through `RoomHost` and `PhoneSession`, which encode and decode with the codec
- A new controller mode or message type needs fast-check arbitraries and round-trip tests in the same change

### Security

- Zero paid API keys or hardcoded secrets are allowed anywhere in the codebase
- All sensitive configuration must be managed through environment variables
- No credentials, tokens, or keys of any kind should ever be committed

### Code References

- All specifications must reference real types from **packages/screenlink-core/src**
- When designing features, start by examining the core package's exported interfaces and schemas
- Types in the core package act as the single source of truth for data structures. The current protocol schemas:

#[[file:packages/screenlink-core/src/schema/manifest.ts]]

#[[file:packages/screenlink-core/src/schema/events.ts]]
