import type { ControllerManifest, HostMessage, InputEvent, NoticeCode, PhoneMessage } from '../schema'

export interface RoleRule {
  /** Most seats this role may hold at once. */
  readonly max: number
  /** When set, a JOIN must carry this key to be given the role. */
  readonly key?: string
}

/**
 * Text for each notice the room sends on its own. An empty string silences a notice, except the ones the
 * phone acts on (ACTION_NOTICES in copy.ts), which fall back to the default line.
 */
export type NoticeCopy = Readonly<Record<Exclude<NoticeCode, 'INFO'>, string>>

export interface RoomConfig {
  readonly roomId: string
  /** Seats include ghost seats being held. */
  readonly maxSeats: number
  readonly graceMs: number
  readonly heartbeatTimeoutMs: number
  readonly defaultRole: string
  /** Roles other than the default one. */
  readonly roles: Readonly<Record<string, RoleRule>>
  readonly maxQuestions: number
  readonly maxQuestionsPerSeat: number
  readonly copy: NoticeCopy
}

export type RoomConfigInput = Partial<Omit<RoomConfig, 'copy'>> & {
  readonly roomId: string
  readonly copy?: Partial<NoticeCopy>
}

export type SeatStatus = 'active' | 'ghost'

export interface Seat {
  readonly id: string
  readonly displayName: string
  readonly role: string
  readonly status: SeatStatus
  readonly joinedAt: number
  /** When the seat became a ghost; null while active. */
  readonly ghostSince: number | null
  readonly score: number
}

export interface Presence {
  /** Highest accepted input seq; -1 before the first input. */
  readonly lastSeq: number
  readonly lastSeenAt: number
}

export interface Ballot {
  readonly id: string
  readonly kind: 'poll' | 'cards'
  readonly optionIds: readonly string[]
  /** optionId -> number of voters who chose it. */
  readonly votes: Readonly<Record<string, number>>
  /** playerId -> the optionId they chose. Votes outlive the voter's seat. */
  readonly voters: Readonly<Record<string, string>>
  readonly locked: boolean
}

export interface Question {
  readonly id: string
  readonly authorId: string
  /** The submit packet's seq; (authorId, seq) makes a retransmit idempotent. */
  readonly seq: number
  readonly text: string
  readonly askedAt: number
  readonly upvoters: readonly string[]
}

export interface RoomState {
  readonly config: RoomConfig
  /** The latest event time seen; never decreases. */
  readonly now: number
  /** Stamped onto every stored manifest; never decreases. */
  readonly revision: number
  readonly seats: readonly Seat[]
  /** Changes on every packet, so it is kept apart from `seats`. */
  readonly presence: Readonly<Record<string, Presence>>
  readonly roleManifests: Readonly<Record<string, ControllerManifest>>
  /** Per-seat overrides; morphing a whole role clears them for that role. */
  readonly seatManifests: Readonly<Record<string, ControllerManifest>>
  readonly ballots: Readonly<Record<string, Ballot>>
  readonly questions: readonly Question[]
  readonly nextQuestion: number
}

export type RoomEvent =
  | { readonly type: 'phone'; readonly at: number; readonly message: PhoneMessage }
  | { readonly type: 'transport-closed'; readonly at: number; readonly playerId: string }
  | { readonly type: 'tick'; readonly at: number }
  | {
      readonly type: 'morph'
      readonly at: number
      readonly role: string
      readonly manifest: ControllerManifest
      /** Morph one seat only, instead of the whole role. */
      readonly playerId?: string
    }
  | { readonly type: 'score'; readonly at: number; readonly playerId: string; readonly delta: number }
  | { readonly type: 'lock-ballot'; readonly at: number; readonly ballotId: string; readonly locked: boolean }

export type RejectReason =
  | 'unknown-seat'
  | 'stale-seq'
  | 'room-full'
  | 'role-denied'
  | 'duplicate-vote'
  | 'unknown-ballot'
  | 'ballot-closed'
  | 'invalid-option'
  | 'qa-closed'
  | 'invalid-question'
  | 'duplicate-question'
  | 'unknown-question'
  | 'rate-limited'

export type LeaveReason = 'user' | 'expired'

export type RoomEffect =
  | { readonly type: 'send'; readonly to: string; readonly message: HostMessage }
  | { readonly type: 'input'; readonly playerId: string; readonly event: InputEvent }
  | { readonly type: 'joined'; readonly playerId: string; readonly rejoined: boolean }
  | { readonly type: 'ghosted'; readonly playerId: string; readonly until: number }
  | { readonly type: 'left'; readonly playerId: string; readonly reason: LeaveReason }
  | { readonly type: 'rejected'; readonly playerId: string; readonly reason: RejectReason }

export interface RoomStep {
  readonly state: RoomState
  readonly effects: readonly RoomEffect[]
}
