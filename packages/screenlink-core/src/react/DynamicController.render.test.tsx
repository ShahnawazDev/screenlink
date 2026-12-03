import fc from 'fast-check'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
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

  it('shows the Signal Ghost banner only while reconnecting', () => {
    expect(renderToString(<DynamicController manifest={null} status="reconnecting" />)).toContain('Signal Ghost')
    expect(renderToString(<DynamicController manifest={null} status="live" />)).not.toContain('Signal Ghost')
  })

  it('draws a QR code', () => {
    expect(renderToString(<QrCode value="https://example.com/?phone=1&room=ABCDE" />)).toMatch(/<svg[^>]+role="img"/)
  })
})
