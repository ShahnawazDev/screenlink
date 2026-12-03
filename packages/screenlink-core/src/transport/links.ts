// Room codes, secrets and phone links.
import { isCleanText } from '../schema/primitives'

/** No I, L, O, 0 or 1, so a code read aloud or off a TV is hard to get wrong. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

function randomBytes(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n))
}

export function generateRoomCode(length = 5): string {
  const limit = 256 - (256 % ROOM_CODE_ALPHABET.length) // reject the biased tail
  let code = ''
  while (code.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < limit && code.length < length) code += ROOM_CODE_ALPHABET[byte % ROOM_CODE_ALPHABET.length]
    }
  }
  return code
}

export function normalizeRoomCode(input: string): string | null {
  const code = input.trim().toUpperCase()
  return code.length >= 4 && code.length <= 8 && [...code].every((c) => ROOM_CODE_ALPHABET.includes(c)) ? code : null
}

/** A random hex token, e.g. the presenter key. Generated at runtime; never stored in code. */
export function randomToken(bytes = 12): string {
  return [...randomBytes(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type LinkTransport = 'bc' | 'rtc'

export interface PhoneLinkParams {
  readonly room: string
  readonly transport: LinkTransport
  readonly role?: string
  readonly key?: string
}

/** The URL a phone opens. `base` is the app's public URL (the QR code must not point at localhost). */
export function buildPhoneUrl(base: string, params: PhoneLinkParams): string {
  const url = new URL(base)
  url.search = ''
  url.hash = ''
  url.searchParams.set('phone', '1')
  url.searchParams.set('room', params.room)
  url.searchParams.set('t', params.transport)
  if (params.role) url.searchParams.set('role', params.role)
  if (params.key) url.searchParams.set('key', params.key)
  return url.toString()
}

/** Reads phone-link params from a query string; null when this page is not a phone link. */
export function readPhoneLink(search: string): PhoneLinkParams | null {
  const q = new URLSearchParams(search)
  if (q.get('phone') !== '1') return null
  const room = normalizeRoomCode(q.get('room') ?? '')
  if (!room) return null
  const transport: LinkTransport = q.get('t') === 'bc' ? 'bc' : 'rtc'
  // A value the JOIN schema would refuse is dropped, so a mangled link still joins (in the default role).
  const role = q.get('role')
  const key = q.get('key')
  const okRole = role !== null && role.length >= 1 && role.length <= 64
  const okKey = key !== null && key.length >= 1 && key.length <= 128 && isCleanText(key)
  return { room, transport, ...(okRole ? { role } : {}), ...(okKey ? { key } : {}) }
}
