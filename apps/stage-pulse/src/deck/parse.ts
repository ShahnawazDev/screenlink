export interface PollSpec {
  readonly question: string
  readonly options: readonly string[]
}

export interface Slide {
  readonly index: number
  /** Markdown to render, with the poll block taken out. */
  readonly body: string
  readonly title: string
  readonly poll: PollSpec | null
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w-]*)/

/**
 * Split a deck into slides on lines that are exactly `---` outside fenced code,
 * and pull out each slide's title and its ```poll block.
 */
export function parseDeck(markdown: string): Slide[] {
  const chunks: string[][] = [[]]
  let fence: string | null = null
  for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const m = FENCE.exec(line)
    if (m) {
      const marker = m[1]!
      if (fence === null) fence = marker[0]!.repeat(marker.length)
      else if (marker.startsWith(fence)) fence = null
    }
    if (fence === null && line.trim() === '---') chunks.push([])
    else chunks.at(-1)!.push(line)
  }
  const slides = chunks
    .map((lines) => lines.join('\n').trim())
    .filter((text) => text.length > 0)
    .map((text, index) => toSlide(text, index))
  return slides.length > 0 ? slides : [toSlide('# Empty deck\n\nPaste some Markdown to get started.', 0)]
}

function toSlide(text: string, index: number): Slide {
  const { body, poll } = extractPoll(text)
  return { index, body, title: titleOf(body, index), poll }
}

function titleOf(body: string, index: number): string {
  let inFence = false
  for (const line of body.split('\n')) {
    if (FENCE.test(line)) inFence = !inFence
    if (inFence) continue
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading) return plain(heading[1]!)
  }
  const first = body.split('\n').find((l) => l.trim().length > 0 && !FENCE.test(l))
  return first ? plain(first) : `Slide ${index + 1}`
}

/** Strip the most common inline Markdown so a title reads cleanly on a phone. */
const plain = (s: string) =>
  s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim()
    .slice(0, 120)

function extractPoll(text: string): { body: string; poll: PollSpec | null } {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => {
    const m = FENCE.exec(l)
    return m !== null && m[2]?.toLowerCase() === 'poll'
  })
  if (start === -1) return { body: text, poll: null }
  const marker = FENCE.exec(lines[start]!)![1]!
  let end = lines.findIndex((l, i) => i > start && l.trim().startsWith(marker[0]!.repeat(marker.length)))
  if (end === -1) end = lines.length
  const inner = lines.slice(start + 1, end).map((l) => l.trim()).filter((l) => l.length > 0)
  const question = inner.find((l) => !/^[-*+]\s+/.test(l))
  const options = [...new Set(inner.filter((l) => /^[-*+]\s+/.test(l)).map((l) => l.replace(/^[-*+]\s+/, '').trim().slice(0, 60)))]
    .filter((o) => o.length > 0)
    .slice(0, 6)
  const body = [...lines.slice(0, start), ...lines.slice(end + 1)].join('\n').trim()
  if (!question || options.length < 2) return { body: text, poll: null }
  return { body, poll: { question: question.slice(0, 200), options } }
}
