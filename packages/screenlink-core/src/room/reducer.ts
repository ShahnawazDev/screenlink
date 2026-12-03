import {
  type ControllerManifest,
  type HostMessage,
  type InputEvent,
  type NoticeCode,
  type PhoneMessage,
  PROTOCOL_VERSION,
} from '../schema'
import { DEFAULT_COPY, noticeMessage } from './copy'
import { effectiveManifest, findSeat, own, topQuestions } from './selectors'
import type {
  Ballot,
  LeaveReason,
  Presence,
  Question,
  RejectReason,
  RoomConfig,
  RoomConfigInput,
  RoomEffect,
  RoomEvent,
  RoomState,
  RoomStep,
  Seat,
} from './types'

export const DEFAULT_ROOM_CONFIG: Omit<RoomConfig, 'roomId'> = {
  maxSeats: 8,
  graceMs: 30_000,
  heartbeatTimeoutMs: 3_500,
  defaultRole: 'player',
  roles: {},
  maxQuestions: 50,
  maxQuestionsPerSeat: 3,
  copy: DEFAULT_COPY,
}

/** How many questions a `qa` manifest carries. */
export const QA_MANIFEST_QUESTIONS = 10

export function resolveRoomConfig(input: RoomConfigInput): RoomConfig {
  const { copy, ...rest } = input
  return { ...DEFAULT_ROOM_CONFIG, ...rest, copy: { ...DEFAULT_COPY, ...copy } }
}

export function createRoomState(input: RoomConfigInput, now = 0): RoomState {
  return {
    config: resolveRoomConfig(input),
    now,
    revision: 0,
    seats: [],
    presence: {},
    roleManifests: {},
    seatManifests: {},
    ballots: {},
    questions: [],
    nextQuestion: 1,
  }
}

interface Ctx {
  s: RoomState
  readonly effects: RoomEffect[]
}

/**
 * The room state machine. Pure: no clock, no randomness, no I/O.
 * Time arrives in `event.at`; the room's clock is the latest `at` it has seen.
 */
export function reduceRoom(state: RoomState, event: RoomEvent): RoomStep {
  const ctx: Ctx = { s: event.at > state.now ? { ...state, now: event.at } : state, effects: [] }
  switch (event.type) {
    case 'phone':
      onPhone(ctx, event.message)
      break
    case 'transport-closed':
      ghost(ctx, event.playerId)
      break
    case 'tick':
      onTick(ctx)
      break
    case 'morph':
      onMorph(ctx, event.role, event.manifest, event.playerId)
      break
    case 'score':
      onScore(ctx, event.playerId, event.delta)
      break
    case 'lock-ballot':
      onLock(ctx, event.ballotId, event.locked)
      break
  }
  return { state: ctx.s, effects: ctx.effects }
}

/** Reduce a whole event list; handy for tests and replays. */
export function reduceAll(state: RoomState, events: readonly RoomEvent[]): RoomStep {
  const effects: RoomEffect[] = []
  let s = state
  for (const e of events) {
    const step = reduceRoom(s, e)
    s = step.state
    effects.push(...step.effects)
  }
  return { state: s, effects }
}

// ---------------------------------------------------------------- phone messages

function onPhone(ctx: Ctx, m: PhoneMessage): void {
  const id = m.playerId
  if (m.type === 'JOIN') return onJoin(ctx, m)

  const seat = findSeat(ctx.s, id)
  if (!seat) {
    reject(ctx, id, 'unknown-seat')
    // Tell a phone that keeps talking to us that it has no seat, so it JOINs again.
    if (m.type === 'HEARTBEAT' || m.type === 'REJOIN') notice(ctx, id, 'SEAT_EXPIRED')
    return
  }
  if (m.type === 'DISCONNECT') {
    if (m.reason === 'user') removeSeat(ctx, id, 'user')
    else ghost(ctx, id)
    return
  }

  touch(ctx, id)
  const wasGhost = seat.status === 'ghost'
  if (wasGhost) reactivate(ctx, seat)

  switch (m.type) {
    case 'REJOIN':
      raiseSeq(ctx, id, m.lastSeq)
      if (!wasGhost) pushManifest(ctx, id)
      return
    case 'HEARTBEAT':
      send(ctx, id, { v: PROTOCOL_VERSION, ts: stamp(ctx), type: 'PONG' })
      return
    case 'POLL_VOTE':
      return vote(ctx, m, m.pollId, 'poll', m.optionId)
    case 'CARD_VOTE':
      return vote(ctx, m, m.roundId, 'cards', m.cardId)
    case 'QA_SUBMIT':
      return submitQuestion(ctx, m)
    case 'QA_UPVOTE':
      return upvote(ctx, m)
    default:
      return orderedInput(ctx, m)
  }
}

function onJoin(ctx: Ctx, m: Extract<PhoneMessage, { type: 'JOIN' }>): void {
  const id = m.playerId
  const existing = findSeat(ctx.s, id)
  if (existing) {
    // A repeated JOIN never makes a second seat. It comes from a phone that thinks it is new (a reload, a
    // second tab), so say it is seated even before the host has picked a controller.
    touch(ctx, id)
    if (existing.status === 'ghost') {
      reactivate(ctx, existing)
    } else {
      notice(ctx, id, 'WELCOME_BACK')
      pushManifest(ctx, id)
    }
    return
  }
  const { config, seats, presence, now } = ctx.s
  if (seats.length >= config.maxSeats) {
    reject(ctx, id, 'room-full')
    notice(ctx, id, 'ROOM_FULL')
    return
  }
  const { role, denied } = resolveRole(ctx.s, m.role, m.key)
  const seat: Seat = {
    id,
    displayName: m.displayName,
    role,
    status: 'active',
    joinedAt: now,
    ghostSince: null,
    score: 0,
  }
  ctx.s = {
    ...ctx.s,
    seats: [...seats, seat],
    presence: { ...presence, [id]: { lastSeq: -1, lastSeenAt: now } },
  }
  ctx.effects.push({ type: 'joined', playerId: id, rejoined: false })
  if (denied) {
    reject(ctx, id, 'role-denied')
    notice(ctx, id, 'ROLE_DENIED')
  } else {
    notice(ctx, id, 'WELCOME')
  }
  pushManifest(ctx, id)
}

function resolveRole(s: RoomState, requested: string | undefined, key: string | undefined) {
  const { defaultRole, roles } = s.config
  if (requested === undefined || requested === defaultRole) return { role: defaultRole, denied: false }
  const rule = own(roles, requested)
  const allowed =
    rule !== undefined &&
    (rule.key === undefined || rule.key === key) &&
    s.seats.filter((seat) => seat.role === requested).length < rule.max
  return allowed ? { role: requested, denied: false } : { role: defaultRole, denied: true }
}

type OrderedInput = Extract<InputEvent, { type: 'JOYSTICK' | 'BUTTON' | 'LASER_MOVE' | 'SLIDE_NAV' | 'LOBBY_UPDATE' }>

/** Continuous and button inputs: anything not newer than the last accepted seq is stale. */
function orderedInput(ctx: Ctx, m: OrderedInput): void {
  const p = presenceOf(ctx.s, m.playerId)
  if (m.seq <= p.lastSeq) return reject(ctx, m.playerId, 'stale-seq')
  setPresence(ctx, m.playerId, { ...p, lastSeq: m.seq })
  ctx.effects.push({ type: 'input', playerId: m.playerId, event: m })
}

/** Votes are idempotent by (voter, ballot), so they are taken in any arrival order. */
function vote(
  ctx: Ctx,
  m: Extract<InputEvent, { type: 'POLL_VOTE' | 'CARD_VOTE' }>,
  ballotId: string,
  kind: Ballot['kind'],
  optionId: string,
): void {
  const id = m.playerId
  raiseSeq(ctx, id, m.seq)
  const ballot = own(ctx.s.ballots, ballotId)
  if (!ballot || ballot.kind !== kind) return reject(ctx, id, 'unknown-ballot')
  if (ballot.locked) {
    reject(ctx, id, 'ballot-closed')
    return notice(ctx, id, 'BALLOT_CLOSED')
  }
  if (!ballot.optionIds.includes(optionId)) return reject(ctx, id, 'invalid-option')
  if (Object.hasOwn(ballot.voters, id)) {
    reject(ctx, id, 'duplicate-vote')
    return notice(ctx, id, 'DUPLICATE_VOTE')
  }
  setBallot(ctx, {
    ...ballot,
    votes: { ...ballot.votes, [optionId]: (own(ballot.votes, optionId) ?? 0) + 1 },
    voters: { ...ballot.voters, [id]: optionId },
  })
  ctx.effects.push({ type: 'input', playerId: id, event: m })
}

function submitQuestion(ctx: Ctx, m: Extract<InputEvent, { type: 'QA_SUBMIT' }>): void {
  const id = m.playerId
  raiseSeq(ctx, id, m.seq)
  const manifest = effectiveManifest(ctx.s, id)
  if (manifest?.mode !== 'qa' || !manifest.canSubmit) {
    reject(ctx, id, 'qa-closed')
    return notice(ctx, id, 'QA_CLOSED')
  }
  const text = m.text.trim()
  if (text.length === 0) return reject(ctx, id, 'invalid-question')
  const { questions, config } = ctx.s
  if (questions.some((q) => q.authorId === id && q.seq === m.seq)) return reject(ctx, id, 'duplicate-question')
  const mine = questions.filter((q) => q.authorId === id).length
  if (questions.length >= config.maxQuestions || mine >= config.maxQuestionsPerSeat) {
    reject(ctx, id, 'rate-limited')
    return notice(ctx, id, 'RATE_LIMITED')
  }
  const question: Question = {
    id: `q${ctx.s.nextQuestion}`,
    authorId: id,
    seq: m.seq,
    text,
    askedAt: ctx.s.now,
    upvoters: [],
  }
  ctx.s = { ...ctx.s, questions: [...questions, question], nextQuestion: ctx.s.nextQuestion + 1 }
  ctx.effects.push({ type: 'input', playerId: id, event: m })
  notice(ctx, id, 'QUESTION_RECEIVED')
  refreshQa(ctx)
}

function upvote(ctx: Ctx, m: Extract<InputEvent, { type: 'QA_UPVOTE' }>): void {
  const id = m.playerId
  raiseSeq(ctx, id, m.seq)
  if (effectiveManifest(ctx.s, id)?.mode !== 'qa') {
    reject(ctx, id, 'qa-closed')
    return notice(ctx, id, 'QA_CLOSED')
  }
  const question = ctx.s.questions.find((q) => q.id === m.questionId)
  if (!question) return reject(ctx, id, 'unknown-question')
  if (question.upvoters.includes(id)) {
    reject(ctx, id, 'duplicate-vote')
    return notice(ctx, id, 'DUPLICATE_VOTE')
  }
  const updated: Question = { ...question, upvoters: [...question.upvoters, id] }
  ctx.s = { ...ctx.s, questions: ctx.s.questions.map((q) => (q === question ? updated : q)) }
  ctx.effects.push({ type: 'input', playerId: id, event: m })
  refreshQa(ctx)
}

// ---------------------------------------------------------------- host events

function onTick(ctx: Ctx): void {
  const { seats, now, config } = ctx.s
  for (const seat of seats) {
    if (seat.status === 'active') {
      if (now - presenceOf(ctx.s, seat.id).lastSeenAt > config.heartbeatTimeoutMs) ghost(ctx, seat.id)
    } else if (seat.ghostSince !== null && now - seat.ghostSince >= config.graceMs) {
      removeSeat(ctx, seat.id, 'expired')
    }
  }
}

function onMorph(ctx: Ctx, role: string, manifest: ControllerManifest, playerId: string | undefined): void {
  // The room owns Q&A, so a qa manifest always shows the room's own questions.
  const m: ControllerManifest = manifest.mode === 'qa' ? { ...manifest, questions: qaView(ctx.s) } : manifest
  if (m.mode === 'poll') upsertBallot(ctx, m.pollId, 'poll', m.options.map((o) => o.id), m.locked)
  if (m.mode === 'choice-cards') upsertBallot(ctx, m.roundId, 'cards', m.cards.map((c) => c.id), undefined)

  if (playerId !== undefined) {
    if (findSeat(ctx.s, playerId)) storeSeatManifest(ctx, playerId, m)
    return
  }
  const cleared = ctx.s.seats.filter((seat) => seat.role === role && Object.hasOwn(ctx.s.seatManifests, seat.id))
  if (cleared.length > 0) {
    const seatManifests = { ...ctx.s.seatManifests }
    for (const seat of cleared) delete seatManifests[seat.id]
    ctx.s = { ...ctx.s, seatManifests }
  }
  storeRoleManifest(ctx, role, m)
}

function onScore(ctx: Ctx, playerId: string, delta: number): void {
  const seat = findSeat(ctx.s, playerId)
  if (!seat || !Number.isSafeInteger(delta)) return
  const score = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, seat.score + delta))
  if (score !== seat.score) setSeat(ctx, playerId, { score })
}

function onLock(ctx: Ctx, ballotId: string, locked: boolean): void {
  const ballot = own(ctx.s.ballots, ballotId)
  if (!ballot || ballot.locked === locked) return
  setBallot(ctx, { ...ballot, locked })
  for (const [role, m] of Object.entries(ctx.s.roleManifests)) {
    if (m.mode === 'poll' && m.pollId === ballotId) storeRoleManifest(ctx, role, { ...m, locked })
  }
  for (const [id, m] of Object.entries(ctx.s.seatManifests)) {
    if (m.mode === 'poll' && m.pollId === ballotId) storeSeatManifest(ctx, id, { ...m, locked })
  }
}

// ---------------------------------------------------------------- helpers

function upsertBallot(
  ctx: Ctx,
  id: string,
  kind: Ballot['kind'],
  optionIds: readonly string[],
  locked: boolean | undefined,
): void {
  const existing = own(ctx.s.ballots, id)
  const sameOptions =
    existing !== undefined &&
    existing.kind === kind &&
    existing.optionIds.length === optionIds.length &&
    existing.optionIds.every((o, i) => o === optionIds[i])
  if (existing && sameOptions) {
    if (locked !== undefined && locked !== existing.locked) setBallot(ctx, { ...existing, locked })
    return
  }
  // New ballot, or the options changed: start the tally from zero.
  setBallot(ctx, {
    id,
    kind,
    optionIds: [...optionIds],
    votes: Object.fromEntries(optionIds.map((o) => [o, 0])),
    voters: {},
    locked: locked ?? false,
  })
}

function qaView(s: RoomState) {
  return topQuestions(s.questions, QA_MANIFEST_QUESTIONS).map((q) => ({
    id: q.id,
    text: q.text,
    votes: q.upvoters.length,
  }))
}

/** Rebuild every stored qa manifest after the questions change, and resend it. */
function refreshQa(ctx: Ctx): void {
  const questions = qaView(ctx.s)
  for (const [role, m] of Object.entries(ctx.s.roleManifests)) {
    if (m.mode === 'qa') storeRoleManifest(ctx, role, { ...m, questions })
  }
  for (const [id, m] of Object.entries(ctx.s.seatManifests)) {
    if (m.mode === 'qa') storeSeatManifest(ctx, id, { ...m, questions })
  }
}

function nextRevision(ctx: Ctx): number {
  const revision = ctx.s.revision + 1
  ctx.s = { ...ctx.s, revision }
  return revision
}

function storeRoleManifest(ctx: Ctx, role: string, manifest: ControllerManifest): void {
  const stamped: ControllerManifest = { ...manifest, revision: nextRevision(ctx) }
  ctx.s = { ...ctx.s, roleManifests: { ...ctx.s.roleManifests, [role]: stamped } }
  for (const seat of ctx.s.seats) {
    if (seat.role === role && seat.status === 'active' && !Object.hasOwn(ctx.s.seatManifests, seat.id)) {
      sendManifest(ctx, seat.id, stamped)
    }
  }
}

function storeSeatManifest(ctx: Ctx, playerId: string, manifest: ControllerManifest): void {
  const stamped: ControllerManifest = { ...manifest, revision: nextRevision(ctx) }
  ctx.s = { ...ctx.s, seatManifests: { ...ctx.s.seatManifests, [playerId]: stamped } }
  if (findSeat(ctx.s, playerId)?.status === 'active') sendManifest(ctx, playerId, stamped)
}

function pushManifest(ctx: Ctx, playerId: string): void {
  const manifest = effectiveManifest(ctx.s, playerId)
  if (manifest) sendManifest(ctx, playerId, manifest)
}

function sendManifest(ctx: Ctx, to: string, manifest: ControllerManifest): void {
  send(ctx, to, { v: PROTOCOL_VERSION, ts: stamp(ctx), type: 'MANIFEST', manifest })
}

function reactivate(ctx: Ctx, seat: Seat): void {
  setSeat(ctx, seat.id, { status: 'active', ghostSince: null })
  ctx.effects.push({ type: 'joined', playerId: seat.id, rejoined: true })
  notice(ctx, seat.id, 'WELCOME_BACK')
  pushManifest(ctx, seat.id)
}

function ghost(ctx: Ctx, playerId: string): void {
  const seat = findSeat(ctx.s, playerId)
  if (!seat || seat.status === 'ghost') return
  setSeat(ctx, playerId, { status: 'ghost', ghostSince: ctx.s.now })
  ctx.effects.push({ type: 'ghosted', playerId, until: ctx.s.now + ctx.s.config.graceMs })
}

function removeSeat(ctx: Ctx, playerId: string, reason: LeaveReason): void {
  const presence = { ...ctx.s.presence }
  delete presence[playerId]
  const seatManifests = { ...ctx.s.seatManifests }
  delete seatManifests[playerId]
  // Votes and questions stay: a ballot cast is cast.
  ctx.s = { ...ctx.s, seats: ctx.s.seats.filter((s) => s.id !== playerId), presence, seatManifests }
  ctx.effects.push({ type: 'left', playerId, reason })
}

function setSeat(ctx: Ctx, playerId: string, patch: Partial<Omit<Seat, 'id'>>): void {
  ctx.s = { ...ctx.s, seats: ctx.s.seats.map((s) => (s.id === playerId ? { ...s, ...patch } : s)) }
}

function setBallot(ctx: Ctx, ballot: Ballot): void {
  ctx.s = { ...ctx.s, ballots: { ...ctx.s.ballots, [ballot.id]: ballot } }
}

function presenceOf(s: RoomState, playerId: string): Presence {
  // Every seat has a presence entry (Property 1); the fallback only guards against misuse.
  return own(s.presence, playerId) ?? { lastSeq: -1, lastSeenAt: s.now }
}

function setPresence(ctx: Ctx, playerId: string, p: Presence): void {
  ctx.s = { ...ctx.s, presence: { ...ctx.s.presence, [playerId]: p } }
}

function touch(ctx: Ctx, playerId: string): void {
  const p = presenceOf(ctx.s, playerId)
  if (p.lastSeenAt !== ctx.s.now) setPresence(ctx, playerId, { ...p, lastSeenAt: ctx.s.now })
}

function raiseSeq(ctx: Ctx, playerId: string, seq: number): void {
  const p = presenceOf(ctx.s, playerId)
  if (seq > p.lastSeq) setPresence(ctx, playerId, { ...p, lastSeq: seq })
}

function reject(ctx: Ctx, playerId: string, reason: RejectReason): void {
  ctx.effects.push({ type: 'rejected', playerId, reason })
}

function notice(ctx: Ctx, to: string, code: Exclude<NoticeCode, 'INFO'>): void {
  const message = noticeMessage(ctx.s.config, code, stamp(ctx))
  if (message) send(ctx, to, message)
}

function send(ctx: Ctx, to: string, message: HostMessage): void {
  ctx.effects.push({ type: 'send', to, message })
}

/** Protocol timestamps are non-negative integers. */
const stamp = (ctx: Ctx): number => Math.max(0, Math.floor(ctx.s.now))
