import { useMemo } from 'react'
import { encode } from 'uqr'

export interface QrCodeProps {
  readonly value: string
  /** Rendered width and height in CSS pixels. */
  readonly size?: number
  readonly label?: string
  readonly className?: string
}

/** A scannable QR code drawn as one SVG path: dark modules on white, with the quiet zone included. */
export function QrCode({ value, size = 220, label = 'QR code to join from your phone', className }: QrCodeProps) {
  const { path, modules } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 2 })
    let d = ''
    qr.data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`
      }),
    )
    return { path: d, modules: qr.size }
  }, [value])

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${modules} ${modules}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={modules} height={modules} fill="#ffffff" />
      <path d={path} fill="#09090b" />
    </svg>
  )
}
