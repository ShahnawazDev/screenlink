import { z } from 'zod'

export const PROTOCOL_VERSION = 1 as const

/** Non-empty identifier, max 64 chars. */
export const Id = z.string().min(1).max(64)
export const label = (max: number) => z.string().min(1).max(max)

/** Zod 4 numbers already reject NaN and +/-Infinity. */
export const SignedUnit = z.number().min(-1).max(1)
export const UnitInterval = z.number().min(0).max(1)
export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/)
export const Seq = z.number().int().min(0)
export const Timestamp = z.number().int().min(0)

export const hasUniqueIds = (items: readonly { id: string }[]): boolean =>
  new Set(items.map((i) => i.id)).size === items.length