import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { useMemo } from 'react'
import type { Slide } from './parse'

// A link on a slide must not navigate the projector away from the deck.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A' && node.hasAttribute('href')) {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

/** Renders one slide. Markdown is sanitized before it reaches the DOM, so a pasted deck cannot run script. */
export function SlideView({ slide }: { slide: Slide }) {
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(slide.body, { async: false, gfm: true })), [slide.body])
  return (
    <div className="flex h-full flex-col">
      <article className="slide-prose flex-1 overflow-hidden" dangerouslySetInnerHTML={{ __html: html }} />
      {slide.poll && (
        <aside className="mt-[2cqw] rounded-[1.2cqw] border-2 border-dashed border-fuchsia-300/60 bg-fuchsia-950/40 p-[1.6cqw]">
          <p className="text-[1.4cqw] font-semibold uppercase tracking-widest text-fuchsia-200">Poll ready</p>
          <p className="text-[2.4cqw] font-bold text-fuchsia-50">{slide.poll.question}</p>
        </aside>
      )}
    </div>
  )
}
