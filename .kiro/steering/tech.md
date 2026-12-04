## Build System & Tech Stack

- **Package Manager**: npm with workspaces
- **Runtime**: Node.js >=20.19
- **Language**: TypeScript 7.0+ (the native compiler), type-checked with `tsc -b` over project references
- **Frontend**: React 19.3+, Tailwind CSS 4.3+ (via @tailwindcss/vite), Vite 8.4+
- **Testing**: Vitest 5.1+ with fast-check; spec correctness properties run 1,000 cases each

## Common Commands

- `npm run dev:portal`, `npm run dev:couch-arena`, `npm run dev:stage-pulse`: dev servers on ports 5173, 5174 and 5175, listening on all network interfaces so phones on the LAN can connect
- `npm run build`: typecheck, then build every workspace into its `dist/`
- `npm run typecheck`: `tsc -b`
- `npm run test`: all tests once; `npm run test:watch` reruns on change
- `npm run clean`: clear the TypeScript build cache
- `vercel deploy --prod --project screenlink-couch-arena` (or `screenlink-stage-pulse`, `screenlink-portal`): deploy one app, always from the repository root. Each Vercel project's Root Directory is its app folder, whose `vercel.json` installs the whole workspace and builds that app. Live: https://screenlink-portal.vercel.app

## Dependencies

- **Zod 4**: the protocol schemas in @screenlink/core
- **PeerJS**: WebRTC data channels for real phones, through the free public PeerJS server (override with `VITE_PEERJS_*`); loaded only when used
- **uqr**: QR codes
- **marked + DOMPurify**: Stage Pulse's Markdown slides, always sanitized before rendering
- **React / React DOM**: the UI of every app and of the phone controller
