import type { ControllerManifest } from '../schema'
import type { Ballot, Question, RoomState, Seat } from './types'

/** Read an own property only, so ids like "constructor" never reach Object.prototype. */
export function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}

export const findSeat = (state: RoomState, playerId: string): Seat | undefined =>
  state.seats.find((s) => s.id === playerId)

export const activeSeats = (state: RoomState): Seat[] => state.seats.filter((s) => s.status === 'active')

export const seatsInRole = (state: RoomState, role: string): Seat[] => state.seats.filter((s) => s.role === role)

/** The manifest a seat should be showing: its own override, else its role's. */
export function effectiveManifest(state: RoomState, playerId: string): ControllerManifest | undefined {
  const seat = findSeat(state, playerId)
  if (!seat) return undefined
  return own(state.seatManifests, playerId) ?? own(state.roleManifests, seat.role)
}

/** Seconds left before a ghost seat is freed, or null for an active seat. Pass `now` for a live countdown. */
export function ghostSecondsLeft(state: RoomState, seat: Seat, now = state.now): number | null {
  if (seat.ghostSince === null) return null
  return Math.max(0, Math.ceil((seat.ghostSince + state.config.graceMs - now) / 1000))
}

export interface OptionResult {
  readonly id: string
  readonly votes: number
  /** 0..1 share of all votes; 0 when nobody has voted. */
  readonly share: number
}

export function ballotResults(ballot: Ballot): { total: number; options: OptionResult[] } {
  const total = Object.keys(ballot.voters).length
  return {
    total,
    options: ballot.optionIds.map((id) => {
      const votes = own(ballot.votes, id) ?? 0
      return { id, votes, share: total === 0 ? 0 : votes / total }
    }),
  }
}

/** Most upvoted first; ties go to the earlier question. */
export function topQuestions(questions: readonly Question[], limit: number): Question[] {
  return [...questions]
    .sort((a, b) => b.upvoters.length - a.upvoters.length || a.askedAt - b.askedAt || (a.id < b.id ? -1 : 1))
    .slice(0, limit)
}
