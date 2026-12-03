## Project Structure

```
screenlink/
├── packages/                # Shared packages
│   └── screenlink-core/     # Shared SDK with common utilities
├── apps/                    # Standalone applications
│   ├── couch-arena/         # Couch party game (phones as game controllers)
│   └── stage-pulse/         # Presentation companion (polls, laser pad, Q&A)
├── portal/                  # Central dashboard application
├── .kiro/                   # AI assistant configuration
│   └── steering/            # Steering documents
├── node_modules/
├── tsconfig.json            # TypeScript project references config
├── vitest.config.ts         # Vitest configuration
├── package.json             # Root workspace configuration
└── package-lock.json
```

## Workspace Packages

- **@screenlink/core**: Core package containing shared code, exports from `./src/index.ts`
- **@screenlink/portal**: Portal application (dashboard)
- **@screenlink/couch-arena**: Couch Arena application
- **@screenlink/stage-pulse**: Stage Pulse application

## Application Structure

Each application follows a consistent structure:
- `src/App.tsx`: Main React component
- `src/main.tsx`: Application entry point
- `src/index.css`: CSS imports (Tailwind CSS via @import "tailwindcss")
- `src/vite-env.d.ts`: Vite environment type declarations

## Configuration

- TypeScript uses project references (`tsconfig.json` references all sub-projects)
- Vite is used as the build tool for applications
- Vitest is configured to run tests across all packages and apps