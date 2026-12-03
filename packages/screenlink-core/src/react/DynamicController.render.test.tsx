import fc from 'fast-check'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ControllerManifest } from '../schema'
import { arbControllerManifest } from '../schema/arbitraries'
import { DynamicController } from './DynamicController'
import { QrCode } from './QrCode'

describe('<DynamicController />', () => {
  // Property 5: every valid manifest renders.
  it('For any valid manifest, the controller renders without throwing', () => {
    fc.assert(
      fc.property(arbControllerManifest, fc.constantFrom('connecting', 'live', 'reconnecting', 'closed' as const), (manifest, status) => {
        const html = renderToString(<DynamicController manifest={manifest} status={status} displayName="Neon Wraith" />)
        expect(html.length).toBeGreaterThan(0)
      }),
      { numRuns: 1000 },
    )
  })

  it('For any manifest, a closed session shows why and offers Rejoin instead of the old controller', () => {
    fc.assert(
      fc.property(arbControllerManifest, (manifest) => {
        const html = renderToString(
          <DynamicController manifest={manifest} status="closed" error="Your controller floated off to another tab." onRejoin={() => {}} />,
        )
        expect(html).toContain('Your controller floated off to another tab.')
        expect(html).toContain('Rejoin')
        expect(html).not.toContain('inert')
      }),
      { numRuns: 200 },
    )
  })

  it('dims and disables the controller while reconnecting, so taps are not confirmed', () => {
    const manifest: ControllerManifest = {
      mode: 'poll',
      manifestId: 'p',
      revision: 1,
      pollId: 'p',
      question: 'Q?',
      options: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
      locked: false,
    }
    expect(renderToString(<DynamicController manifest={manifest} status="reconnecting" />)).toMatch(/<main[^>]* inert=""/)
    expect(renderToString(<DynamicController manifest={manifest} status="live" />)).not.toMatch(/<main[^>]* inert/)
  })

  it('shows the Signal Ghost banner only while reconnecting', () => {
    expect(renderToString(<DynamicController manifest={null} status="reconnecting" />)).toContain('Signal Ghost')
    expect(renderToString(<DynamicController manifest={null} status="live" />)).not.toContain('Signal Ghost')
  })

  it('draws a QR code', () => {
    expect(renderToString(<QrCode value="https://example.com/?phone=1&room=ABCDE" />)).toMatch(/<svg[^>]+role="img"/)
  })
})
