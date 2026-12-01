/**
 * Result cards as images (1080×1350, the 4:5 size Instagram, WhatsApp and X all show whole).
 * Drawn on a canvas in the site's colours and fonts; then shared as a file on phones
 * (system share sheet) or downloaded elsewhere.
 */
import { SITE_URL } from './share'
import { openShare } from './shareStore'
import { t } from '../i18n'

const W = 1080, H = 1350
// the site's paper look: cream paper with a map grid, ink, one orange
const C = { paper: '#EFE4CF', card: '#FBF6EC', ink: '#1B2433', dim: '#5E5A52', rust: '#C2501C', accent: '#E8622A', line: 'rgba(27,36,51,0.06)' }
const DISPLAY = "'Big Shoulders', 'Arial Narrow', sans-serif"
const BODY = "'Public Sans', system-ui, sans-serif"
const MONO = "'Plex Mono', ui-monospace, monospace"
// canvas has no colour emoji on many systems: keep the text plain
const noEmoji = (s) => String(s ?? '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/\s+/g, ' ').trim()

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}
// shrink the font until the text fits the width
function fit(ctx, text, font, size, maxW) {
  let s = size
  do { ctx.font = font.replace('{s}', s) } while (ctx.measureText(text).width > maxW && (s -= 2) > 12)
  return s
}

/**
 * @param {object} o
 * @param {string} o.kicker   small line at the top ("Febra zilei #28 · Europa")
 * @param {string} o.big      the score ("9")
 * @param {string} [o.bigSmall] after it, smaller ("/10")
 * @param {string} [o.sub]    under the score ("90% · 1:23 · 3 zile de febră")
 * @param {string[]} [o.squares] one colour per answer / guess
 * @param {string} [o.verdict]
 * @param {string} [o.cta]    the invitation at the bottom ("Poți mai bine?")
 * @param {string} [o.path]   link shown under it ("/daily")
 * @returns {Promise<Blob>}
 */
export async function makeResultCard({ kicker, big, bigSmall = '', sub = '', squares = [], verdict = '', cta = '', path = '/' }) {
  try { await Promise.all([document.fonts.load(`900 100px ${DISPLAY}`), document.fonts.load(`600 40px ${BODY}`), document.fonts.load(`600 30px ${MONO}`)]) } catch { /* system fonts then */ }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const ctx = cv.getContext('2d')

  // paper with a faint map grid
  ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = C.line; ctx.lineWidth = 2
  for (let x = 0; x <= W; x += 96) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke() }
  for (let y = 0; y <= H; y += 96) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke() }

  const X = 84, maxW = W - 2 * X
  ctx.textBaseline = 'alphabetic'
  // the stamp, top right, a little tilted
  const stamp = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = '/icons/stamp.png' })
  if (stamp) { ctx.save(); ctx.translate(W - X - 115, 170); ctx.rotate(-0.1); ctx.drawImage(stamp, -115, -115, 230, 230); ctx.restore() }
  // brand
  ctx.font = `900 76px ${DISPLAY}`
  ctx.fillStyle = C.ink; ctx.fillText('GEO', X, 150)
  ctx.fillStyle = C.accent; ctx.fillText('FEVERR', X + ctx.measureText('GEO').width, 150)
  // kicker
  ctx.fillStyle = C.rust
  const k = noEmoji(kicker).toUpperCase()
  fit(ctx, k, `600 {s}px ${MONO}`, 34, maxW - 270)   // clear of the stamp
  ctx.fillText(k, X, 230)

  // the score
  let y = 580
  const bigFont = `900 {s}px ${DISPLAY}`
  // the number and its smaller suffix together must fit the width
  const width = (s) => { ctx.font = bigFont.replace('{s}', s); const a = ctx.measureText(big).width; ctx.font = bigFont.replace('{s}', Math.round(s * 0.42)); return a + 10 + ctx.measureText(bigSmall).width }
  let bs = 340
  while (bs > 60 && width(bs) > maxW) bs -= 6
  ctx.font = bigFont.replace('{s}', bs); ctx.fillStyle = C.ink
  ctx.fillText(big, X - 4, y)
  if (bigSmall) {
    const bw = ctx.measureText(big).width
    ctx.font = bigFont.replace('{s}', Math.round(bs * 0.42)); ctx.fillStyle = C.dim
    ctx.fillText(bigSmall, X + bw + 10, y)
  }
  if (sub) {
    y += 84; ctx.fillStyle = C.dim
    fit(ctx, noEmoji(sub), `600 {s}px ${BODY}`, 44, maxW)
    ctx.fillText(noEmoji(sub), X, y)
  }

  // one square per answer, outlined in ink
  if (squares.length) {
    y += 64
    const n = squares.length, gap = 14
    const size = Math.min(78, Math.floor((maxW - gap * (Math.min(n, 10) - 1)) / Math.min(n, 10)))
    squares.forEach((col, i) => {
      const r = Math.floor(i / 10), c = i % 10
      roundRect(ctx, X + c * (size + gap), y + r * (size + gap), size, size, 10)
      ctx.fillStyle = col; ctx.fill()
      ctx.lineWidth = 3; ctx.strokeStyle = C.ink; ctx.stroke()
    })
    y += Math.ceil(n / 10) * (size + gap)
  }

  if (verdict) {
    y += 90; ctx.fillStyle = C.ink
    const v = noEmoji(verdict).toUpperCase()
    fit(ctx, v, `900 {s}px ${DISPLAY}`, 64, maxW)
    ctx.fillText(v, X, y)
  }

  // footer: a ticket with the invitation and the link
  const host = SITE_URL.replace(/^https?:\/\//, '')
  const fy = H - 250, fh = 160, stub = 150
  ctx.fillStyle = C.card; roundRect(ctx, X, fy, maxW, fh, 10); ctx.fill()
  ctx.lineWidth = 4; ctx.strokeStyle = C.ink; ctx.stroke()
  ctx.save(); ctx.setLineDash([14, 10]); ctx.lineWidth = 4
  ctx.beginPath(); ctx.moveTo(X + maxW - stub, fy + 12); ctx.lineTo(X + maxW - stub, fy + fh - 12); ctx.stroke(); ctx.restore()
  ctx.fillStyle = C.ink
  const c = noEmoji(cta).toUpperCase()
  fit(ctx, c, `900 {s}px ${DISPLAY}`, 62, maxW - stub - 70)
  ctx.fillText(c, X + 36, fy + 78)
  ctx.font = `600 30px ${MONO}`; ctx.fillStyle = C.accent
  ctx.fillText(`${host}${path === '/' ? '' : path}`, X + 36, fy + 126)
  // the arrow on the stub
  const ax = X + maxW - stub / 2, ay = fy + fh / 2
  ctx.strokeStyle = C.accent; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.beginPath(); ctx.moveTo(ax - 30, ay); ctx.lineTo(ax + 28, ay); ctx.moveTo(ax + 6, ay - 22); ctx.lineTo(ax + 30, ay); ctx.lineTo(ax + 6, ay + 22); ctx.stroke()

  return new Promise((ok, fail) => cv.toBlob(b => (b ? ok(b) : fail(new Error('toBlob'))), 'image/png'))
}

/**
 * Phones: share the image (with the text) through the system share sheet.
 * Elsewhere: download it. → 'shared' | 'downloaded' | 'cancelled' | 'failed'
 */
export async function shareImage(blob, { text = '', filename = 'geofeverr.png', title } = {}) {
  if (openShare({ title: title || t('Share your result'), text, image: blob, filename })) return 'panel'
  const file = new File([blob], filename, { type: 'image/png' })
  const touch = window.matchMedia?.('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return 'shared' } catch (e) { if (e?.name === 'AbortError') return 'cancelled' }
  }
  try {
    const url = URL.createObjectURL(blob)
    const a = Object.assign(document.createElement('a'), { href: url, download: filename })
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    return 'downloaded'
  } catch { return 'failed' }
}

export const SQUARE = { ok: '#3E9B6A', bad: '#D5CBB8', near: '#E5484D', mid: '#F08A3C', far: '#E9C46A', farthest: '#4F8FD6' }
