/**
 * The picture shared at the end of a World Conquest match (1080×1350, feed and story friendly):
 * the globe painted in every player's colour, the final ranking and the link. Drawn on a canvas
 * in the browser: the globe is an orthographic projection turned towards the conquered lands.
 */
import { geoOrthographic, geoPath, geoGraticule10, geoCentroid } from 'd3-geo'
import { t, locale } from '../i18n'

const W = 1080, H = 1350
const PAPER = '#EFE4CF', CARD = '#FBF6EC', INK = '#1B2433', DIM = '#5E5A52', RUST = '#C2501C', ORANGE = '#E8622A'
const DISPLAY = "'Big Shoulders', 'Arial Narrow', sans-serif"
const BODY = "'Public Sans', system-ui, sans-serif"
const MONO = "'Plex Mono', ui-monospace, monospace"

const loadImage = (src) => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src })
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}
/** The largest font size (down to min) at which text fits in maxW */
function fitFont(ctx, text, weight, family, size, min, maxW) {
  let s = size
  do { ctx.font = `${weight} ${s}px ${family}`; if (ctx.measureText(text).width <= maxW) break; s -= 2 } while (s > min)
  return s
}
const fmtArea = (km2) => (km2 >= 1e6 ? `${(km2 / 1e6).toLocaleString(locale, { maximumFractionDigits: 1 })}M km²` : `${Math.round(km2 / 1000).toLocaleString(locale)}k km²`)

/** Where the globe should face: of a few candidate centres (the mean of the conquests and each
 *  conquered country), the one that shows the most of every player's land on the front of the globe */
function viewCentre(features, claims, areaOf) {
  const pts = []
  for (const f of features) {
    const n = f.properties.NAME
    if (claims[n]) pts.push({ c: geoCentroid(f), w: areaOf[n] ?? 1, who: claims[n] })
  }
  if (!pts.length) return [15, 25]
  const rad = Math.PI / 180
  const vec = ([lon, lat]) => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)]
  let x = 0, y = 0, z = 0
  for (const p of pts) { const v = vec(p.c), w = Math.sqrt(p.w); x += w * v[0]; y += w * v[1]; z += w * v[2] }
  const mean = [Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad]
  // every player's visible land counts with a square root, so a view that leaves somebody out loses
  const shown = (c) => {
    const v = vec(c), by = {}
    for (const p of pts) { const u = vec(p.c), d = v[0] * u[0] + v[1] * u[1] + v[2] * u[2]; if (d > 0.2) by[p.who] = (by[p.who] ?? 0) + p.w * d }
    return Object.values(by).reduce((s, a) => s + Math.sqrt(a), 0)
  }
  let best = mean, top = shown(mean)
  for (const p of pts) { const s = shown(p.c); if (s > top * 1.05) { best = p.c; top = s } }
  return [best[0], Math.max(-40, Math.min(50, best[1]))]
}

/**
 * @param players  [{ id, name, color, n, km2 }] in final order
 * @param claims   { countryName: playerId }
 * → a PNG Blob
 */
export async function makeConquestCard({ features, claims, colorOf, areaOf, players, headline, minutes, path }) {
  await Promise.all([`900 80px ${DISPLAY}`, `700 30px ${BODY}`, `600 24px ${MONO}`].map(f => document.fonts?.load(f))).catch(() => {})
  const stamp = await loadImage('/icons/stamp.png')

  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')

  // paper with a faint map grid
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(27,36,51,0.05)'; ctx.lineWidth = 1
  for (let v = 0; v <= W; v += 96) { ctx.beginPath(); ctx.moveTo(v + 0.5, 0); ctx.lineTo(v + 0.5, H); ctx.stroke() }
  for (let v = 0; v <= H; v += 96) { ctx.beginPath(); ctx.moveTo(0, v + 0.5); ctx.lineTo(W, v + 0.5); ctx.stroke() }

  const X = 72
  // kicker and title
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'
  ctx.fillStyle = RUST; ctx.font = `600 26px ${MONO}`
  ctx.fillText(`${t('World Conquest').toUpperCase()} · ${minutes} MIN`, X, 108)
  if (stamp) ctx.drawImage(stamp, W - X - 170, 44, 170, 170)
  ctx.fillStyle = INK
  const hs = fitFont(ctx, headline.toUpperCase(), 900, DISPLAY, 92, 48, W - 2 * X - 190)
  ctx.font = `900 ${hs}px ${DISPLAY}`
  ctx.fillText(headline.toUpperCase(), X, 108 + hs * 0.95 + 6)

  // the globe
  const R = 285, cx = W / 2, cy = 568
  const [lon, lat] = viewCentre(features, claims, areaOf)
  const proj = geoOrthographic().scale(R).translate([cx, cy]).rotate([-lon, -lat]).clipAngle(90)
  const path2 = geoPath(proj, ctx)
  // soft shadow under it
  ctx.save(); ctx.shadowColor = 'rgba(27,36,51,0.25)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = '#3B7FC4'; ctx.fill(); ctx.restore()
  const sea = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R)
  sea.addColorStop(0, '#5C9BD8'); sea.addColorStop(1, '#2C5F9E')
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = sea; ctx.fill()
  ctx.beginPath(); path2(geoGraticule10()); ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1; ctx.stroke()
  for (const f of features) {
    const owner = claims[f.properties.NAME]
    ctx.beginPath(); path2(f)
    ctx.fillStyle = owner ? colorOf(owner) : '#E6D6B0'
    ctx.fill()
    ctx.strokeStyle = owner ? 'rgba(255,255,255,0.75)' : 'rgba(110,90,60,0.45)'
    ctx.lineWidth = owner ? 1.2 : 0.6
    ctx.stroke()
  }
  // light on the globe, and its rim
  const shine = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, 0, cx - R * 0.4, cy - R * 0.45, R * 1.2)
  shine.addColorStop(0, 'rgba(255,255,255,0.22)'); shine.addColorStop(0.5, 'rgba(255,255,255,0)'); shine.addColorStop(1, 'rgba(10,20,40,0.22)')
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = shine; ctx.fill()
  ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke()

  // the ranking
  const rows = players.slice(0, 6)
  const rowH = 58, top = 884 + (6 - rows.length) * rowH / 2
  rows.forEach((p, i) => {
    const y = top + i * rowH
    roundRect(ctx, X, y, W - 2 * X, rowH - 10, 8)
    ctx.fillStyle = i === 0 ? CARD : 'rgba(251,246,236,0.6)'; ctx.fill()
    ctx.lineWidth = i === 0 ? 2.5 : 1.5; ctx.strokeStyle = i === 0 ? INK : 'rgba(27,36,51,0.35)'; ctx.stroke()
    const mid = y + (rowH - 10) / 2
    ctx.textBaseline = 'middle'
    ctx.fillStyle = DIM; ctx.font = `600 22px ${MONO}`; ctx.textAlign = 'left'
    ctx.fillText(String(i + 1), X + 20, mid + 1)
    ctx.beginPath(); ctx.arc(X + 66, mid, 11, 0, Math.PI * 2); ctx.fillStyle = p.color; ctx.fill()
    ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke()
    ctx.fillStyle = INK; ctx.font = `700 28px ${BODY}`
    let name = p.name
    while (ctx.measureText(name).width > 470 && name.length > 2) name = name.slice(0, -1)
    ctx.fillText(name === p.name ? name : `${name.trimEnd()}…`, X + 92, mid + 1)
    ctx.textAlign = 'right'
    ctx.fillStyle = DIM; ctx.font = `500 22px ${BODY}`
    ctx.fillText(fmtArea(p.km2), W - X - 20, mid + 1)
    ctx.fillStyle = INK; ctx.font = `900 40px ${DISPLAY}`
    ctx.fillText(String(p.n), W - X - 170, mid + 3)
  })

  // the dare and the link
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center'
  ctx.fillStyle = INK; ctx.font = `800 34px ${BODY}`
  ctx.fillText(t('Can you build a bigger empire?'), W / 2, H - 62)
  ctx.fillStyle = ORANGE; ctx.font = `700 26px ${MONO}`
  ctx.fillText(`geofeverr.com${path === '/' ? '' : path}`, W / 2, H - 24)

  return new Promise(ok => c.toBlob(ok, 'image/png'))
}
