## Project Structure

```
screenlink/
├── packages/screenlink-core/     # Shared SDK (@screenlink/core)
│   └── src/
│       ├── schema/      # Zod protocol schemas, codec, fast-check arbitraries (test-only)
│       ├── room/        # Pure room state machine (reducer), RoomHost, selectors, notice copy
│       ├── transport/   # HostTransport/PhoneTransport, WebRTC (PeerJS), BroadcastChannel, room codes and links
│       ├── phone/       # PhoneSession, phone identity
│       └── react/       # DynamicController, one control per mode, QR code, pairing UI, hooks
├── apps/
│   ├── couch-arena/     # Couch party game (phones as game controllers)
│   └── stage-pulse/     # Presentation companion (polls, laser pad, Q&A)
├── portal/              # Landing page linking both apps, plus a 15-line SDK quickstart
├── .kiro/               # steering, specs, hooks, agents, settings (MCP), powers
├── README.md
├── tsconfig.json        # TypeScript project references
├── vitest.config.ts     # One Vitest project per workspace
└── package.json         # npm workspaces and scripts
```

## Workspace Packages

- **@screenlink/core**: `.` exports the protocol, room, transports and phone session (no React); `./react` exports the phone renderer and the hooks
- **@screenlink/couch-arena**, **@screenlink/stage-pulse**, **@screenlink/portal**: Vite + React apps

## Application Structure

- `src/App.tsx`: one bundle, two screens. `readPhoneLink(location.search)` shows the phone controller for `?phone=1&room=CODE` URLs, otherwise the host screen
- `src/host/`: the host screen and the app's logic (Couch Arena `match.ts`; Stage Pulse `show.ts` and `sim.ts`)
- `src/phone/PhoneApp.tsx`: `usePhoneSession` + `<DynamicController />`
- `src/config.ts`: app slug, limits and copy
- Couch Arena `src/game/`: physics engine, AI racers, canvas drawing. Stage Pulse `src/deck/`: Markdown deck parsing and rendering
- `src/index.css`: Tailwind (`@import "tailwindcss"`) plus `@source` for the core package, so the phone controller's classes are generated

## Configuration

- TypeScript uses project references (`tsconfig.json` references every workspace)
- Vite builds the apps. Dev ports: 5173 portal, 5174 Couch Arena, 5175 Stage Pulse
- Vitest runs every workspace as a project: core tests in Node, app tests in jsdom
