import type { PollSpec } from './deck/parse'

export const APP_SLUG = 'stage-pulse'
export const AUDIENCE = 'audience'
export const PRESENTER = 'presenter'
export const MAX_SEATS = 300
export const SIM_VOTERS = 20
export const LASER_IDLE_MS = 2_000
export const DECK_STORAGE_KEY = 'stage-pulse:deck'

export const FALLBACK_POLL: PollSpec = {
  question: 'How is the talk going?',
  options: ['🔥 Loving it', '🙂 Good so far', '😴 Wake me at the demo'],
}

export const PHANTOM_LINE = 'Nice try, phantom voter—one soul, one vote.'
