## Build System & Tech Stack

- **Package Manager**: npm with workspaces
- **Runtime**: Node.js >=20.19
- **Language**: TypeScript 7.0+
- **Frontend Framework**: React 19.3+ with React DOM
- **Styling**: Tailwind CSS 4.3+ (using @tailwindcss/vite plugin and @tailwindcss/oxide)
- **Build Tool**: Vite 8.4+
- **Type Checking**: tsc -b (project references)
- **Testing**: Vitest 5.1+ with fast-check for property-based testing

## Common Commands

- `npm run dev:portal`: Start the Portal development server
- `npm run dev:couch-arena`: Start the Couch Arena development server
- `npm run dev:stage-pulse`: Start the Stage Pulse development server
- `npm run build`: Build TypeScript projects and workspace packages
- `npm run typecheck`: Run TypeScript type checking
- `npm run test`: Run all tests
- `npm run test:watch`: Run tests in watch mode
- `npm run clean`: Clean TypeScript build cache

## Dependencies

- **Zod**: Used in @screenlink/core for schema validation
- **React/React DOM**: UI framework for all applications