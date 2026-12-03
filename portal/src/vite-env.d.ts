/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Deployed Couch Arena URL; in dev the portal links to port 5174 on its own host. */
  readonly VITE_COUCH_ARENA_URL?: string
  /** Deployed Stage Pulse URL; in dev the portal links to port 5175 on its own host. */
  readonly VITE_STAGE_PULSE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
