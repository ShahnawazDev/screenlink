export const APP_SLUG = 'couch-arena'

export const ARENA = { width: 1600, height: 900, carRadius: 28 } as const

export const MAX_RACERS = 4
export const TOTAL_ROUNDS = 3
export const COUNTDOWN_MS = 3_000
export const ROUND_MS = 45_000
export const VOTE_MS = 10_000

export const COLORS = [
  { id: 'ecto', label: 'Ecto', hex: '#a3e635' },
  { id: 'phantom', label: 'Phantom', hex: '#a78bfa' },
  { id: 'pumpkin', label: 'Pumpkin', hex: '#fb923c' },
  { id: 'haunt', label: 'Haunt', hex: '#22d3ee' },
  { id: 'blood', label: 'Blood Moon', hex: '#fb7185' },
  { id: 'bone', label: 'Bone', hex: '#e7e5e4' },
  { id: 'wisp', label: 'Wisp', hex: '#facc15' },
  { id: 'crypt', label: 'Crypt', hex: '#60a5fa' },
] as const

export type ColorId = (typeof COLORS)[number]['id']

export const colorHex = (id: string | null): string => COLORS.find((c) => c.id === id)?.hex ?? '#a1a1aa'

export const MODIFIERS = {
  'low-gravity': { title: 'Low Gravity', body: 'Grip drops away. Every corner becomes a drift.' },
  'reverse-boost': { title: 'Reverse Boost', body: 'Boost fires backwards. Good luck out there.' },
  'shrinking-ring': { title: 'Shrinking Ring', body: 'The arena closes in. Stay inside the glow.' },
  'turbo-ghosts': { title: 'Turbo Ghosts', body: 'Everyone moves 30% faster. Tags come quick.' },
} as const

export type ModifierId = keyof typeof MODIFIERS
export const MODIFIER_IDS = Object.keys(MODIFIERS) as ModifierId[]

export const BOT_NAMES = ['Bot Boo', 'Bot Banshee', 'Bot Gremlin', 'Bot Wisp'] as const
