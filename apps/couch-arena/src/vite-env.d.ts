/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public address phones should open, e.g. https://couch-arena.example.com/ (the QR code uses it). */
  readonly VITE_PUBLIC_URL?: string
  /** Optional self-hosted PeerJS broker; the free public broker is used when unset. */
  readonly VITE_PEERJS_HOST?: string
  readonly VITE_PEERJS_PORT?: string
  readonly VITE_PEERJS_PATH?: string
  readonly VITE_PEERJS_SECURE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
