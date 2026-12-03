import { z } from 'zod'

export const PROTOCOL_VERSION = 1 as const

/** Non-empty identifier, max 64 chars. */
export const Id = z.string().min(1).max(64)

/**
 * Free text may not carry C0 control characters other than tab, line feed and carriage return, DEL, or
 * unpaired surrogates. JSON escapes those to 6 bytes each, which would let a full Q&A board outgrow
 * MAX_PACKET_BYTES, and an unpaired surrogate is not valid Unicode.
 */
const refused = (c: number): boolean => (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) || c === 0x7f
const isHigh = (c: number): boolean => c >= 0xd800 && c <= 0xdbff
const isLow = (c: number): boolean => c >= 0xdc00 && c <= 0xdfff

export function isCleanText(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (isHigh(c)) {
      if (!isLow(s.charCodeAt(i + 1))) return false
      i++
    } else if (isLow(c) || refused(c)) {
      return false
    }
  }
  return true
}

/** Cut to at most `max` UTF-16 units without splitting a surrogate pair. */
export function clipText(s: string, max: number): string {
  const out = s.length > max ? s.slice(0, max) : s
  return out.length > 0 && isHigh(out.charCodeAt(out.length - 1)) ? out.slice(0, -1) : out
}

/** Make any string acceptable as free text: drop the characters `text()` refuses, then clip to `max`. */
export function cleanText(s: string, max: number): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (isHigh(c)) {
      if (isLow(s.charCodeAt(i + 1))) {
        out += s.slice(i, i + 2)
        i++
      }
    } else if (!isLow(c) && !refused(c)) {
      out += s.charAt(i)
    }
  }
  return clipText(out, max)
}

/** Free text of `min` to `max` UTF-16 units. */
export const text = (max: number, min = 0) =>
  z.string().min(min).max(max).refine(isCleanText, { message: 'text contains control characters or unpaired surrogates' })

/** Non-empty free text. */
export const label = (max: number) => text(max, 1)

/** Zod 4 numbers already reject NaN and +/-Infinity. */
export const SignedUnit = z.number().min(-1).max(1)
export const UnitInterval = z.number().min(0).max(1)
export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/)
export const Seq = z.number().int().min(0)
export const Timestamp = z.number().int().min(0)

export const hasUniqueIds = (items: readonly { id: string }[]): boolean =>
  new Set(items.map((i) => i.id)).size === items.length
