import { useEffect, useState } from 'react'

/** A QR code for `url`, as an SVG string ('' until it's ready) */
export function useQr(url, on = true) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    if (!on || !url) { setSvg(''); return }
    let live = true
    import('qrcode').then(QR => QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1B2433', light: '#FBF6EC' } }))
      .then(s => { if (live) setSvg(s) }).catch(() => {})
    return () => { live = false }
  }, [url, on])
  return svg
}
