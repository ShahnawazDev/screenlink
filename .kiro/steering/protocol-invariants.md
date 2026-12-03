## Protocol Invariants

These rules are strictly enforced and must be followed in all contributions.

### Architectural Boundaries

- **apps/couch-arena** and **apps/stage-pulse** MUST NEVER import from each other
- Both applications may only import from **packages/screenlink-core**
- Violating this boundary creates a circular dependency and breaks the monorepo structure

### Message Validation

- All host-to-phone and phone-to-host messages **must** be validated through Zod schemas
- These schemas must be defined in **packages/screenlink-core/src**
- See the core package's exports for available validation types

### Security

- Zero paid API keys or hardcoded secrets are allowed anywhere in the codebase
- All sensitive configuration must be managed through environment variables
- No credentials, tokens, or keys of any kind should ever be committed

### Code References

- All specifications must reference real types from **packages/screenlink-core/src**
- When designing features, start by examining the core package's exported interfaces and schemas
- Types in the core package act as the single source of truth for data structures