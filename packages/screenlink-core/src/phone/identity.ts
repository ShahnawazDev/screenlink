import { randomToken } from '../transport/links'

export interface PhoneIdentity {
  readonly playerId: string
  readonly displayName: string
}

const ADJECTIVES = ['Neon', 'Turbo', 'Velvet', 'Static', 'Midnight', 'Cosmic', 'Rusty', 'Glitchy', 'Spectral', 'Feral', 'Lunar', 'Hollow']
const NOUNS = ['Wraith', 'Phantom', 'Banshee', 'Specter', 'Ghoul', 'Wisp', 'Shade', 'Revenant', 'Haunt', 'Spook', 'Gremlin', 'Poltergeist']

export function spookyName(): string {
  const [a = 0, b = 0] = globalThis.crypto.getRandomValues(new Uint8Array(2))
  return `${ADJECTIVES[a % ADJECTIVES.length]} ${NOUNS[b % NOUNS.length]}`
}

const KEY = 'screenlink:identity'

/**
 * One identity per browser tab. sessionStorage survives a reload, so a reloaded phone gets its
 * held seat back; a new tab is a new player. A tab duplicated by the browser copies it: same soul.
 */
export function loadPhoneIdentity(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeSessionStorage()): PhoneIdentity {
  try {
    const saved = storage?.getItem(KEY)
    if (saved) {
      const parsed: unknown = JSON.parse(saved)
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'playerId' in parsed &&
        'displayName' in parsed &&
        typeof parsed.playerId === 'string' &&
        typeof parsed.displayName === 'string' &&
        /^p[0-9a-f]{12}$/.test(parsed.playerId) &&
        parsed.displayName.length >= 1 &&
        parsed.displayName.length <= 24
      ) {
        return { playerId: parsed.playerId, displayName: parsed.displayName }
      }
    }
  } catch {
    // unreadable storage: fall through to a fresh identity
  }
  const identity = { playerId: `p${randomToken(6)}`, displayName: spookyName() }
  try {
    storage?.setItem(KEY, JSON.stringify(identity))
  } catch {
    // private mode or quota: the identity just won't survive a reload
  }
  return identity
}

function safeSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}
