import { useEffect, useRef, useCallback, useState, useMemo } from 'react'
import * as THREE from 'three'
import { prepareTexture, SMALL_SCREEN, TEX_SCALE, globeMaterial, addAtmosphere, addLights, oceanGradient, landColor, SHALLOW_OUTER, SHALLOW_INNER } from '../utils/globeFx'
import { createGlobeDetail, startMap, lineScale, dragScale, drawSharpBase } from '../utils/globeDetail'
import { geoEquirectangular, geoPath, geoCentroid } from 'd3-geo'
import GlobeControls from './GlobeControls'
import { t } from '../i18n'
import { plain } from '../utils/plain'

const CANVAS_W = 4096   // drawing coordinates (the texture is drawn in these units)
const CANVAS_H = 2048



// Countries that get a semi-transparent white ellipse marker.
// Includes accent variants since Natural Earth NAME field varies by version.
// Countries that get a convex-hull territory blob instead of an ellipse
const HULL_COUNTRIES = new Set(['Bahamas', 'Solomon Islands', 'Marshall Islands', 'Comoros', 'Mauritius'])
// Extra canvas-pixel padding around each hull point (inflates the blob)
const HULL_PAD = 2

// Collect all projected [x,y] points from every ring of a feature's geometry
function collectProjectedPoints(feature, proj) {
  const pts = []
  const geom = feature.geometry
  const rings = geom.type === 'Polygon'
    ? [geom.coordinates[0]]
    : geom.type === 'MultiPolygon'
      ? geom.coordinates.map(p => p[0])
      : []
  for (const ring of rings) {
    for (const coord of ring) {
      const p = proj(coord)
      if (p && isFinite(p[0]) && isFinite(p[1])) pts.push(p)
    }
  }
  return pts
}

// Gift-wrapping convex hull — returns ordered hull points
function convexHull(pts) {
  const n = pts.length
  if (n < 3) return pts
  const cross = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0])
  let l = 0
  for (let i = 1; i < n; i++) if (pts[i][0] < pts[l][0]) l = i
  const hull = []; let p = l, itr = 0
  do {
    hull.push(pts[p])
    let q = (p + 1) % n
    for (let i = 0; i < n; i++) if (cross(pts[p], pts[q], pts[i]) < 0) q = i
    p = q
    if (++itr > n + 2) break
  } while (p !== l)
  return hull
}

// Inflate each hull point outward from the centroid by `pad` pixels
function expandHull(hull, pad) {
  const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length
  const cy = hull.reduce((s, p) => s + p[1], 0) / hull.length
  return hull.map(([x, y]) => {
    const dx = x - cx, dy = y - cy
    const d = Math.sqrt(dx*dx + dy*dy) || 1
    return [x + (dx/d)*pad, y + (dy/d)*pad]
  })
}

// Draw the hull as a smooth closed bezier curve (midpoint method)
function drawSmoothHull(ctx, hull) {
  if (hull.length < 2) return
  const n = hull.length
  const mid = (a, b) => [(a[0]+b[0])/2, (a[1]+b[1])/2]
  ctx.beginPath()
  const start = mid(hull[n-1], hull[0])
  ctx.moveTo(start[0], start[1])
  for (let i = 0; i < n; i++) {
    const m = mid(hull[i], hull[(i+1)%n])
    ctx.quadraticCurveTo(hull[i][0], hull[i][1], m[0], m[1])
  }
  ctx.closePath()
}

const ELLIPSE_COUNTRIES = new Set([
  'Malta',
  'Cabo Verde', 'Cape Verde',
  'Sao Tome and Principe',
  'Seychelles', 'Maldives',
  'Fiji', 'Kiribati', 'Tuvalu', 'Nauru', 'Palau', 'Tonga',
  'Vanuatu', 'Marshall Is.',
  'Federated States of Micronesia', 'Micronesia', 'Samoa',
])

// ── Island ellipses ──────────────────────────────────────────────────────────
// Each island group of a country gets its own ellipse (Fiji: main islands + Rotuma,
// Kiribati: Gilbert / Phoenix / Line Islands…). Computed from the geometry in degrees,
// antimeridian-aware, so nothing is cut at ±180°.
const PX_PER_DEG = CANVAS_W / 360
const ELL_GAP = 3       // islands closer than this (°) share one ellipse
const ELL_SPECK = 0.06  // a lone reef this small (°) is dropped when the country has real islands
const ELL_PAD = 0.55    // padding around a group (°, ≈ 6 px on the canvas)
const ELL_MIN = 1.05    // minimum half-axis (°, ≈ 12 px) so single islets stay visible
const ELL_MAX = 2       // maximum half-axis (°, ≈ 23 px) — a marker, not a territory map
// Groups the 1:50m data barely draws (Tuvalu is a single dot there): real extent instead
const ELLIPSE_OVERRIDES = {
  'Tuvalu': [{ lon: 177.9, lat: -8.2, rlon: 1.4, rlat: 2 }],
}

// Where the marker goes when the country's biggest island isn't its heart (Kiritimati is
// Kiribati's largest atoll, but the country is Tarawa and the Gilbert Islands)
const ELLIPSE_MAIN = { 'Kiribati': [173, 1.4] }

const wrapLon = (x) => ((x + 540) % 360) - 180
const ELL_CACHE = new WeakMap()
/** [{ lon, lat, rlon, rlat }] in degrees — one ellipse, over the country's main island group. */
export function islandEllipses(feature) {
  let out = ELL_CACHE.get(feature)
  if (out) return out
  const name = feature.properties?.NAME
  if (ELLIPSE_OVERRIDES[name]) { ELL_CACHE.set(feature, ELLIPSE_OVERRIDES[name]); return ELLIPSE_OVERRIDES[name] }
  const g = feature.geometry
  const polys = !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
  // bbox per island, longitudes unwrapped around the island's first point
  let boxes = polys.map(p => {
    const ring = p[0], ref = ring[0][0]
    let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity
    for (const [x, y] of ring) {
      let u = x
      while (u - ref > 180) u -= 360
      while (u - ref < -180) u += 360
      if (u < w) w = u; if (u > e) e = u; if (y < s) s = y; if (y > n) n = y
    }
    let area = 0
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])
    return Object.assign([w, s, e, n], { area: Math.abs(area) / 2 })
  })
  // reefs / specks: they group with each other (Phoenix Islands), but join a real island
  // only when very close — a lone far-off reef doesn't stretch the main ellipse
  const isSpeck = ([w, s, e, n]) => e - w < ELL_SPECK && n - s < ELL_SPECK
  boxes = boxes.map(b => Object.assign(b, { speck: isSpeck(b), count: 1, area: b.area }))
  const shiftOf = (A, B) => {   // ±360 that brings B next to A
    const ca = (A[0] + A[2]) / 2, cb = (B[0] + B[2]) / 2
    return [-360, 0, 360].reduce((best, t) => Math.abs(cb + t - ca) < Math.abs(cb + best - ca) ? t : best, 0)
  }
  const gap = (A, B) => {
    const t = shiftOf(A, B)
    const dx = Math.max(0, B[0] + t - A[2], A[0] - (B[2] + t))
    const dy = Math.max(0, B[1] - A[3], A[1] - B[3])
    return Math.hypot(dx, dy)
  }
  for (let merged = true; merged;) {
    merged = false
    for (let i = 0; i < boxes.length && !merged; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i], B = boxes[j]
        if (gap(A, B) >= (A.speck === B.speck ? ELL_GAP : ELL_GAP / 2)) continue
        const t = shiftOf(A, B)
        boxes[i] = Object.assign([Math.min(A[0], B[0] + t), Math.min(A[1], B[1]), Math.max(A[2], B[2] + t), Math.max(A[3], B[3])],
          { speck: A.speck && B.speck, count: A.count + B.count, area: A.area + B.area })
        boxes.splice(j, 1)
        merged = true
        break
      }
    }
  }
  // one marker per country: the group with the most land (Fiji's main islands, Kiribati's
  // Gilbert Islands with Tarawa, Pohnpei for Micronesia…)
  const main = ELLIPSE_MAIN[name]
  const near = (b) => main && main[0] >= b[0] - 1 && main[0] <= b[2] + 1 && main[1] >= b[1] - 1 && main[1] <= b[3] + 1
  if (boxes.length > 1) boxes = [boxes.find(near) ?? boxes.reduce((a, b) => (b.area > a.area ? b : a))]
  out = boxes.map(([w, s, e, n]) => {
    const lat = (s + n) / 2
    // a degree of longitude shrinks with cos(lat) on the sphere: pad / minimum in true
    // distance, so the ellipse looks round on the globe (not squashed)
    const k = Math.max(0.3, Math.cos(lat * Math.PI / 180))
    return {
      lon: wrapLon((w + e) / 2), lat,
      rlon: Math.min(ELL_MAX / k, Math.max(ELL_MIN / k, (e - w) / 2 + ELL_PAD / k)),
      rlat: Math.min(ELL_MAX, Math.max(ELL_MIN, (n - s) / 2 + ELL_PAD)),
    }
  })
  ELL_CACHE.set(feature, out)
  return out
}

/** Is (lon, lat) inside one of the feature's island ellipses (with some slack for clicks)? */
export function hitsIslandEllipse(feature, lon, lat, slack = 1.4) {
  if (!ELLIPSE_COUNTRIES.has(feature.properties?.NAME)) return false
  return islandEllipses(feature).some(e => {
    const dx = wrapLon(lon - e.lon) / e.rlon
    const dy = (lat - e.lat) / e.rlat
    return dx * dx + dy * dy <= slack * slack
  })
}

export const HULL_COUNTRY_NAMES = new Set([
  'Bahamas', 'Solomon Islands', 'Marshall Islands', 'Comoros', 'Mauritius',
])

// When a country is guessed, these satellite countries get the same color
const LINKED_COUNTRIES = {
  'Greenland': 'Denmark',
}

// These territories are drawn merged into their host country (same canvas path → no visible border)
const DISPLAY_MERGE = {
  'W. Sahara': 'Mauritania',
}


// ── The homepage globe: brighter sea and a colourful political map, like a desk globe ──
const VIVID_LAND = ['#F4BC4C', '#EC7C4A', '#8FCF6A', '#F6DA68', '#DD8E58', '#B9E07C', '#F7A06A', '#EAB86A', '#A2D47E', '#F8C97C']
function vividLand(name) {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return VIVID_LAND[h % VIVID_LAND.length]
}
/** '#5BD18B' → 'rgba(91,209,139,a)' (other colours pass through) */
function withAlpha(c, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(c)
  if (!m) return c
  const n = parseInt(m[1], 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`
}
function vividOcean(ctx, H) {
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0.00, '#1F5A8A')
  g.addColorStop(0.25, '#2B78B0')
  g.addColorStop(0.50, '#3A93CC')
  g.addColorStop(0.75, '#2B78B0')
  g.addColorStop(1.00, '#1F5A8A')
  return g
}

// ── The satellite-photo base for the game globe (NASA Blue Marble, public domain) ──
let PHOTO = null
const photoReady = typeof Image === 'undefined' ? Promise.resolve(null) : new Promise(res => {
  const img = new Image()
  img.onload = () => { PHOTO = img; res(img) }
  img.onerror = () => res(null)
  img.src = '/data/earth-photo-2.jpg'
})
// a hidden country (Blind Map) is painted with the sea's own gradient, the one baked into earth-photo.jpg
// (#3B7FC4 at the equator → #2C5F9E at the poles, eased by |y|^1.6), so it can't be told apart
function photoSea(ctx, H) {
  const g = ctx.createLinearGradient(0, 0, 0, H)
  const mid = [0x3B, 0x7F, 0xC4], pole = [0x2C, 0x5F, 0x9E]
  for (let i = 0; i <= 20; i++) {
    const y = i / 20, t = Math.abs(y * 2 - 1) ** 1.6
    const c = mid.map((m, k) => Math.round(m * (1 - t) + pole[k] * t))
    g.addColorStop(y, `rgb(${c[0]},${c[1]},${c[2]})`)
  }
  return g
}
const CLEAR = 'rgba(0,0,0,0)'

const PATH_CACHE = new WeakMap()   // feature → Path2D in canvas pixels
function projectedPath(feature, proj) {
  let p = PATH_CACHE.get(feature)
  if (!p) {
    p = new Path2D()
    geoPath(proj, p)(feature)
    PATH_CACHE.set(feature, p)
  }
  return p
}

// ─── Draw all countries + tiny-country markers onto an offscreen canvas ──────
function redrawTexture(canvas, countries, guessMap, mysteryName, gameWon, highlightedName, missedSet, locateMarker, hiddenSet, soloMode, locateCorrectMarker, overlay, vivid = false) {
  const photo = !vivid && !soloMode && PHOTO
  const ctx = startMap(canvas), k = lineScale(canvas)
  const proj = geoEquirectangular()
    .scale(CANVAS_W / (2 * Math.PI))
    .translate([CANVAS_W / 2, CANVAS_H / 2])
  // Projected country outlines are cached as Path2D objects (the projection never
  // changes), so a redraw only fills/strokes — no re-projecting thousands of vertices.
  let cur = new Path2D()
  const begin = () => { cur = new Path2D() }
  const path = (f) => cur.addPath(projectedPath(f, proj))

  // Ocean — vertical gradient (deep at the poles). Hidden countries are filled
  // with this same gradient object, so they stay pixel-identical to the sea.
  const OCEAN = photo ? photoSea(ctx, CANVAS_H) : vivid ? vividOcean(ctx, CANVAS_H) : oceanGradient(ctx, CANVAS_H)
  if (photo && canvas.view) {
    begin()
    for (const f of countries) path(f)
    drawSharpBase(ctx, canvas, 'photo', cur, OCEAN, PHOTO)
  } else if (photo) ctx.drawImage(PHOTO, 0, 0, CANVAS_W, CANVAS_H)
  else { ctx.fillStyle = OCEAN; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H) }

  // ── Arctic ice cap (gradient band at top of equirectangular canvas) ────────
  // Skipped in soloMode so the blank-map games don't show a white polar glow
  if (!soloMode && !photo) {
    const arcticY = (90 - 72) / 180 * CANVAS_H
    const arcticGrad = ctx.createLinearGradient(0, 0, 0, arcticY)
    arcticGrad.addColorStop(0,   'rgba(220,240,255,0.96)')
    arcticGrad.addColorStop(0.65,'rgba(200,230,255,0.55)')
    arcticGrad.addColorStop(1,   'rgba(200,230,255,0)')
    ctx.fillStyle = arcticGrad
    ctx.fillRect(0, 0, CANVAS_W, arcticY)
  }


  // Build a lookup of merged-territory features keyed by host name
  const mergedFeatures = {}
  for (const feature of countries) {
    const host = DISPLAY_MERGE[feature.properties.NAME]
    if (host) {
      if (!mergedFeatures[host]) mergedFeatures[host] = []
      mergedFeatures[host].push(feature)
    }
  }
  const isMergedTerritory = name => DISPLAY_MERGE[name] != null

  // Hidden by the game (Blind Map). A linked territory follows its country: Greenland is
  // hidden while Denmark is, and comes back with it.
  const inHiddenSet = (name) => !!hiddenSet && (hiddenSet.has(name) || (LINKED_COUNTRIES[name] != null && hiddenSet.has(LINKED_COUNTRIES[name])))

  // ── Pass 0: light "shallow water" halo around every visible coastline ─────
  const isHiddenName = (name) => {
    const linked = LINKED_COUNTRIES[name]
    const guessed = guessMap[name] ?? (linked ? guessMap[linked] : null)
    return inHiddenSet(name) ||
      (soloMode && !guessed && name !== highlightedName && !missedSet?.has(name) && !(gameWon && name === mysteryName))
  }
  for (const [width, color] of photo ? [] : [[14, SHALLOW_OUTER], [6, SHALLOW_INNER]]) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.lineJoin = 'round'
    for (const feature of countries) {
      const name = feature.properties.NAME
      if (isHiddenName(name) || ELLIPSE_COUNTRIES.has(name)) continue
      begin()
      path(feature)
      ctx.stroke(cur)
    }
  }

  // ── Pass 1: fill + stroke all country polygons ───────────────────────────
  // For hosts with merged territories: fill combined path (no internal border
  // in the fill), then stroke the HOST outline only (not merged territory outlines).
  // Track fill color per host for the post-pass below.
  const hostFillColors = {}

  for (const feature of countries) {
    const name = feature.properties.NAME
    if (isMergedTerritory(name)) continue

    // Linked countries (e.g. Greenland follows Denmark's color)
    const linkedName = LINKED_COUNTRIES[name]
    const effectiveColor = guessMap[name] ?? (linkedName ? guessMap[linkedName] : null)

    // Antarctica: solid white landmass, no game logic — not drawn at all on the empty globe
    if (name === 'Antarctica') {
      if (soloMode || photo) continue
      begin()
      path(feature)
      ctx.fillStyle = '#ffffff'
      ctx.fill(cur)
      ctx.strokeStyle = '#ccddee'
      ctx.lineWidth = 0.7 * k
      ctx.stroke(cur)
      continue
    }

    // In solo mode every country defaults to ocean unless it's highlighted / guessed / missed
    const isOcean =
      inHiddenSet(name) ||
      (soloMode &&
        !effectiveColor &&
        name !== highlightedName &&
        !missedSet?.has(name) &&
        !(gameWon && name === mysteryName))

    let fillStyle
    if (isOcean) {
      fillStyle = OCEAN
    } else if (gameWon && name === mysteryName) {
      fillStyle = '#5BD18B'
    } else if (name === highlightedName) {
      fillStyle = '#f97316'
    } else if (effectiveColor) {
      fillStyle = effectiveColor
    } else if (missedSet?.has(name) || (linkedName && missedSet?.has(linkedName))) {
      fillStyle = '#ef4444'
    } else {
      fillStyle = photo ? CLEAR : vivid ? vividLand(name) : landColor(name)
    }

    // Fill: combined path includes merged territories (no internal border visible)
    begin()
    path(feature)
    if (mergedFeatures[name]) {
      for (const mf of mergedFeatures[name]) path(mf)
      hostFillColors[name] = fillStyle
    }
    ctx.fillStyle = photo && fillStyle !== CLEAR && fillStyle !== OCEAN ? withAlpha(fillStyle, 0.82) : fillStyle
    ctx.fill(cur)

    // Stroke: host polygon ONLY — avoids drawing the shared edge with merged territory
    // Ocean-colored countries get an ocean stroke so borders are invisible too
    begin()
    path(feature)
    ctx.strokeStyle = fillStyle === OCEAN ? OCEAN : photo ? 'rgba(255,255,255,0.55)' : vivid ? '#5A4630' : '#071a42'
    ctx.lineWidth = (photo ? 0.9 : 0.7) * k
    ctx.stroke(cur)
  }

  // ── Pass 1b: erase internal borders + restore exterior edges for merged territories
  //
  // Problem: the host's stroke (pass 1) draws a ~0.7px line along the shared
  // boundary (0.35px into each polygon). We need to erase that internal line
  // while keeping the exterior borders (Morocco + coast for W. Sahara).
  //
  // Strategy:
  //  1. Stroke the merged territory with the FILL color at 2× lineWidth → erases
  //     all its border strokes on both sides of every edge (1px coverage > 0.35px)
  //  2. Re-fill the merged territory so its interior is clean
  //  3. Clip to the complement of (host ∪ merged), then stroke at 2× lineWidth →
  //     only the external half of the stroke is visible, but at 2× width that
  //     half equals a normal 0.7px border
  for (const [hostName, fillColor] of Object.entries(hostFillColors)) {
    if (fillColor === CLEAR) continue
    const hostFeature = countries.find(f => f.properties.NAME === hostName)
    const mfs = mergedFeatures[hostName]
    if (!hostFeature || !mfs) continue

    // Step 1: paint over every edge of the merged territory with fill color
    for (const mf of mfs) {
      begin()
      path(mf)
      ctx.strokeStyle = fillColor
      ctx.lineWidth = 2.0 * k   // 1px on each side — fully covers 0.35px host stroke
      ctx.stroke(cur)
    }

    // Step 2: re-fill merged territory (clean fill over any bleed)
    for (const mf of mfs) {
      begin()
      path(mf)
      ctx.fillStyle = fillColor
      ctx.fill(cur)
    }

    // Step 3: restore exterior borders with clip to complement of (host + merged).
    // Stroking at 1.4px means 0.7px goes into the neighboring country (drawn) and
    // 0.7px into the merged area (clipped) → net visible width = normal 0.7px.
    ctx.save()
    begin()
    cur.rect(0, 0, CANVAS_W, CANVAS_H)
    path(hostFeature)           // Mauritania
    for (const mf of mfs) path(mf)  // W. Sahara
    ctx.clip(cur, 'evenodd')         // clip = everything OUTSIDE (Mauritania ∪ W. Sahara)

    for (const mf of mfs) {
      begin()
      path(mf)
      ctx.strokeStyle = hostFillColors[hostName] === OCEAN ? OCEAN : '#071a42'
      ctx.lineWidth = 1.4 * k       // doubled so only external half → 0.7px apparent width
      ctx.stroke(cur)
    }
    ctx.restore()
  }

  // ── Pass 2a: convex-hull territory blob for archipelago countries ────────
  for (const feature of countries) {
    const name = feature.properties.NAME
    if (!HULL_COUNTRIES.has(name)) continue

    const pts = collectProjectedPoints(feature, proj)
    if (pts.length < 3) continue
    const hull = expandHull(convexHull(pts), HULL_PAD)
    if (hull.length < 3) continue

    const linkedName = LINKED_COUNTRIES[name]
    const guessColor = guessMap[name] ?? (linkedName ? guessMap[linkedName] : null)
    const isWinner   = gameWon && name === mysteryName
    const isHidden   = inHiddenSet(name) ||
      (soloMode && !guessColor && name !== highlightedName && !missedSet?.has(name) && !isWinner)

    if (isHidden) continue   // nothing to draw — the sea is already there
    let blobFill, blobStroke
    if (isWinner) {
      blobFill   = '#5BD18B'; blobStroke = '#5BD18B'
    } else if (name === highlightedName) {
      blobFill   = '#f97316'; blobStroke = '#f97316'
    } else if (guessColor) {
      blobFill   = guessColor; blobStroke = guessColor
    } else if (missedSet?.has(name)) {
      blobFill   = '#ef4444'; blobStroke = '#ef4444'
    } else {
      blobFill   = 'rgba(255,255,255,0.38)'; blobStroke = 'rgba(255,255,255,0.55)'
    }

    drawSmoothHull(ctx, hull)
    ctx.fillStyle = blobFill
    const tintedBlob = isWinner || name === highlightedName || guessColor || missedSet?.has(name)
    ctx.globalAlpha = tintedBlob ? 0.38 : 1
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.strokeStyle = blobStroke
    ctx.lineWidth = (tintedBlob ? 2.5 : 1.2) * k
    ctx.stroke()
  }

  // ── Pass 2: semi-transparent ellipse over small / island countries ──────
  for (const feature of countries) {
    const name = feature.properties.NAME
    if (!ELLIPSE_COUNTRIES.has(name)) continue

    // Ellipse color: guess color when guessed, white semi-transparent otherwise
    const linkedName = LINKED_COUNTRIES[name]
    const guessColor = guessMap[name] ?? (linkedName ? guessMap[linkedName] : null)
    const isWinner = gameWon && name === mysteryName
    const isEllipseHidden = inHiddenSet(name) ||
      (soloMode && !guessColor && name !== highlightedName && !missedSet?.has(name) && !isWinner)
    // Hidden → don't draw anything (the sea is already underneath). Painting it with the
    // ocean gradient here would be offset by the translate() below and show a ghost ellipse.
    if (isEllipseHidden) continue

    // Fill / outline for this country's state
    let fill
    if (isWinner) fill = '#5BD18B'
    else if (name === highlightedName) fill = '#f97316'
    else if (guessColor) fill = guessColor
    else if (missedSet?.has(name)) fill = '#ef4444'
    else fill = 'rgba(255, 255, 255, 0.45)'
    const tinted = isWinner || name === highlightedName || guessColor || missedSet?.has(name)

    ctx.beginPath()
    for (const e of islandEllipses(feature)) {
      const c = proj([e.lon, e.lat])
      if (!c) continue
      const rx = e.rlon * PX_PER_DEG, ry = e.rlat * PX_PER_DEG
      // Draw a wrapped copy when the ellipse crosses the texture edge (±180°)
      for (const dx of [0, -CANVAS_W, CANVAS_W]) {
        const x = c[0] + dx
        if (x + rx < 0 || x - rx > CANVAS_W) continue
        ctx.moveTo(x + rx, c[1])
        ctx.ellipse(x, c[1], rx, ry, 0, 0, Math.PI * 2)
      }
    }
    ctx.fillStyle = fill
    if (tinted) {
      // Coloured states: translucent fill + crisp outline, so the islands stay visible underneath
      ctx.globalAlpha = 0.38
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.strokeStyle = fill
      ctx.lineWidth = 2.5 * k
      ctx.stroke()
    } else {
      ctx.fill()
    }
  }

  // Lines + pins (drawn under the locate pin, so the pin stays on top)
  const pin = Math.sqrt(k)   // pins and labels: a little smaller from close up
  if (overlay) drawOverlay(ctx, overlay, pin)

  // ── Locate marker: dot where the user clicked ────────────────────────────
  if (locateMarker) {
    const proj2 = geoEquirectangular()
      .scale(CANVAS_W / (2 * Math.PI))
      .translate([CANVAS_W / 2, CANVAS_H / 2])
    const pt = proj2([locateMarker.lon, locateMarker.lat])
    if (pt) {
      const [mx, my] = pt
      const r = 13   // head radius
      const stem = 32 // stem length

      ctx.save()
      ctx.translate(mx, my)
      ctx.scale(pin, pin)

      // Drop shadow
      ctx.shadowColor = 'rgba(0,0,0,0.5)'
      ctx.shadowBlur = 12
      ctx.shadowOffsetX = 4
      ctx.shadowOffsetY = 6

      // Pin body (teardrop): circle + triangle pointing down
      ctx.beginPath()
      ctx.arc(0, -stem + r, r, Math.PI * 0.15, Math.PI * 0.85, true)  // top arc
      ctx.lineTo(0, 0)  // tip
      ctx.closePath()
      ctx.fillStyle = '#ff3366'
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 3
      ctx.stroke()

      ctx.shadowColor = 'transparent'

      // Inner dot (hole in pin head)
      ctx.beginPath()
      ctx.arc(0, -stem + r, r * 0.38, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.fill()

      ctx.restore()
    }
  }

}

// ── Generic overlay: lines (great-circle arcs, parallels, meridians) + pins ──
// overlay = { lines: [{ type: 'arc'|'parallel'|'meridian', from, to, lat, lon, color, width, dash }],
//             pins:  [{ lon, lat, color, label, ring }] }
function drawOverlay(ctx, { lines = [], pins = [] }, q = 1) {
  const proj = geoEquirectangular().scale(CANVAS_W / (2 * Math.PI)).translate([CANVAS_W / 2, CANVAS_H / 2])
  const path = geoPath(proj, ctx)
  ctx.save()
  ctx.lineCap = 'round'
  for (const l of lines) {
    ctx.beginPath()
    if (l.type === 'parallel') {
      const y = proj([0, l.lat])[1]
      ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y)
    } else if (l.type === 'meridian') {
      const x = proj([l.lon, 0])[0]
      ctx.moveTo(x, 0); ctx.lineTo(x, CANVAS_H)
    } else if (l.type === 'arc') {
      path({ type: 'LineString', coordinates: [l.from, l.to] })
    }
    ctx.setLineDash((l.dash ?? []).map(d => d * q))
    // dark halo first so the line reads on both land and sea
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'
    ctx.lineWidth = ((l.width ?? 4) + 4) * q
    ctx.stroke()
    ctx.strokeStyle = l.color ?? '#facc15'
    ctx.lineWidth = (l.width ?? 4) * q
    ctx.stroke()
  }
  ctx.setLineDash([])
  for (const p of pins) {
    const pt = proj([p.lon, p.lat])
    if (!pt) continue
    const [x, y] = pt
    if (p.ring) {
      ctx.beginPath(); ctx.arc(x, y, p.ring * q, 0, Math.PI * 2)
      ctx.strokeStyle = p.color ?? '#fff'; ctx.lineWidth = 3 * q; ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1
    }
    ctx.beginPath(); ctx.arc(x, y, 9 * q, 0, Math.PI * 2)
    ctx.fillStyle = p.color ?? '#fff'; ctx.fill()
    ctx.lineWidth = 3 * q; ctx.strokeStyle = '#ffffff'; ctx.stroke()
    if (p.label) {
      ctx.font = `bold ${26 * q}px system-ui, sans-serif`
      ctx.lineWidth = 6 * q; ctx.strokeStyle = 'rgba(0,0,0,0.75)'
      ctx.strokeText(p.label, x + 14 * q, y - 12 * q)
      ctx.fillStyle = '#ffffff'; ctx.fillText(p.label, x + 14 * q, y - 12 * q)
    }
  }
  ctx.restore()
}

// ─── Globe Component ─────────────────────────────────────────────────────────
export default function Globe({ countries, guesses, mystery, gameWon, highlighted, missed, onGlobeClick, locateMarker, locateCorrectMarker, spinEnabled = true, hiddenCountries, soloMode, flyToFeature, overlay, flyToPoint, confirmTap = true, vivid = false }) {
  const mountRef  = useRef(null)
  const rendRef   = useRef(null)
  const sphereRef = useRef(null)
  const texRef    = useRef(null)
  const canvasRef = useRef(null)
  const sigRef    = useRef({})   // what the texture currently shows (to skip identical redraws)
  const camRef    = useRef(null)
  const detailRef = useRef(null)   // the sharp picture of the part in view, from close up
  const paintRef  = useRef(null)
  const animRef   = useRef(null)
  const sceneRef  = useRef(null)
  const drag      = useRef({ active: false, prev: { x: 0, y: 0 } })
  const autoRotate = useRef(true)
  const autoTimer  = useRef(null)
  const raycaster  = useRef(new THREE.Raycaster())
  const spinRef    = useRef(spinEnabled)
  const flyTarget  = useRef(null) // { y, x } target rotation in radians
  const camTargetZ = useRef(null) // smooth camera zoom target
  const touch = useRef({ x: 0, y: 0, t: 0, moved: false, pinch: null })
  const [photoOn, setPhotoOn] = useState(!!PHOTO)   // the satellite base has loaded
  useEffect(() => { if (!PHOTO) photoReady.then(img => { if (img) setPhotoOn(true) }) }, [])
  const [noGL, setNoGL] = useState(false)            // the browser can't draw 3D (WebGL off or unavailable)
  const [pending, setPending] = useState(null)          // { lon, lat } waiting for confirmation
  useEffect(() => { setPending(null) }, [onGlobeClick])  // new round / game → drop it
  // Provisional (touch) pin drawn on top of whatever the game draws
  const drawOverlayMerged = useMemo(() => {
    if (!pending || !overlay) return overlay
    return { ...overlay, pins: [...(overlay.pins ?? []), { lon: pending.lon, lat: pending.lat, color: '#ff3366', ring: 18 }] }
  }, [overlay, pending])

  // ── Init Three.js scene ──────────────────────────────────────────────────
  useEffect(() => {
    if (!mountRef.current || countries.length === 0) return
    const el = mountRef.current
    const W = el.clientWidth
    const H = el.clientHeight

    const offscreen = document.createElement('canvas')
    offscreen.width  = CANVAS_W * TEX_SCALE
    offscreen.height = CANVAS_H * TEX_SCALE
    canvasRef.current = offscreen

    const scene = new THREE.Scene()
    scene.background = null  // transparent — the starfield behind the canvas is CSS
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 500)
    camera.position.z = 3.0
    camRef.current = camera

    let renderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) }
    catch { setNoGL(true); return }
    renderer.setSize(W, H)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    el.appendChild(renderer.domElement)
    rendRef.current = renderer

    const texture = prepareTexture(new THREE.CanvasTexture(offscreen))
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
    // Mipmaps are rebuilt on every upload: worth it on a desktop, too slow on a phone
    texture.minFilter = SMALL_SCREEN ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter
    texture.generateMipmaps = !SMALL_SCREEN
    texRef.current = texture
    redrawTexture(offscreen, countries, {}, null, false, null, undefined, undefined, undefined, undefined, undefined, undefined, vivid)
    texture.needsUpdate = true

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 72, 72),
      globeMaterial(texture)
    )
    scene.add(sphere)
    sphereRef.current = sphere

    addAtmosphere(scene)

    addLights(scene)
    // a brighter, more even light: the whole globe stays readable, not just the sunny side
    scene.add(new THREE.AmbientLight(0xffffff, 0.55))
    scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe8f2, 0.35))

    // Starfield
    const starPos = new Float32Array(3000 * 3)
    for (let i = 0; i < starPos.length; i++) starPos[i] = (Math.random() - 0.5) * 200
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06 })))

    const detail = detailRef.current = createGlobeDetail({ camera, sphere, renderer, paint: (c) => paintRef.current?.(c) })

    const animate = () => {
      animRef.current = requestAnimationFrame(animate)
      // Hidden (quiz pages keep the globe mounted under display:none): don't spend GPU on it
      if (!el.offsetWidth) return
      if (flyTarget.current) {
        const t = flyTarget.current
        // Shortest-path lerp on Y (handles wrapping)
        let dy = t.y - sphere.rotation.y
        if (dy >  Math.PI) dy -= Math.PI * 2
        if (dy < -Math.PI) dy += Math.PI * 2
        sphere.rotation.y += dy * 0.06
        sphere.rotation.x += (t.x - sphere.rotation.x) * 0.06
        // Stop when close enough
        if (Math.abs(dy) < 0.001 && Math.abs(t.x - sphere.rotation.x) < 0.001) {
          sphere.rotation.y = t.y
          sphere.rotation.x = t.x
          flyTarget.current = null
        }
      } else if (autoRotate.current && !drag.current.active && spinRef.current) {
        sphere.rotation.y += 0.0008 * dragScale(camera)
      }
      // Smooth camera zoom
      if (camTargetZ.current !== null) {
        camera.position.z += (camTargetZ.current - camera.position.z) * 0.14
        if (Math.abs(camera.position.z - camTargetZ.current) < 0.005) {
          camera.position.z = camTargetZ.current
          camTargetZ.current = null
        }
      }
      detail.update()
      renderer.render(scene, camera)
    }
    animate()

    const onResize = () => {
      const w = el.clientWidth; const h = el.clientHeight
      if (!w || !h) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      renderer.render(scene, camera)   // draw right away: a resized canvas is blank until the next frame
    }
    window.addEventListener('resize', onResize)

    // Also watch the container directly so layout changes (panel show/hide) trigger a resize
    const ro = new ResizeObserver(onResize)
    ro.observe(el)

    return () => {
      window.removeEventListener('resize', onResize)
      ro.disconnect()
      cancelAnimationFrame(animRef.current)
      detail.dispose()
      renderer.dispose()
      if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement)
    }
  }, [countries])

  // ── Redraw texture when game state changes ───────────────────────────────
  useEffect(() => {
    if (!canvasRef.current || !texRef.current || countries.length === 0) return
    const guessMap = {}
    for (const g of guesses) guessMap[g.name] = g.color
    const missedSet = missed?.length ? new Set(missed.map(f => f.properties.NAME)) : null
    // Parents often pass fresh arrays with the same content (every timer tick re-renders the
    // game): only redraw when something on the map actually changed
    const sig = [
      guesses.map(g => `${g.name}:${g.color}`).join('|'), missedSet ? [...missedSet].join('|') : '',
      hiddenCountries ? [...hiddenCountries].join('|') : '', mystery?.properties?.NAME ?? '', gameWon, highlighted?.properties?.NAME ?? '', soloMode,
    ].join('#')
    const same = sigRef.current.sig === sig && sigRef.current.countries === countries && sigRef.current.locateMarker === locateMarker &&
      sigRef.current.locateCorrectMarker === locateCorrectMarker && sigRef.current.overlay === drawOverlayMerged && sigRef.current.pending === pending
    if (same) return
    // Coalesce bursts of state changes (e.g. several answers in one tick) into one redraw per frame
    const raf = requestAnimationFrame(() => {
      if (!canvasRef.current || !texRef.current) return
      paintRef.current = (c) => redrawTexture(c, countries, guessMap, mystery?.properties?.NAME, gameWon, highlighted?.properties?.NAME ?? null, missedSet, pending && !overlay ? pending : locateMarker, hiddenCountries, soloMode, locateCorrectMarker, drawOverlayMerged, vivid)
      paintRef.current(canvasRef.current)
      texRef.current.needsUpdate = true
      detailRef.current?.refresh()
      sigRef.current = { sig, countries, locateMarker, locateCorrectMarker, overlay: drawOverlayMerged, pending }
    })
    return () => cancelAnimationFrame(raf)
  }, [guesses, mystery, gameWon, countries, highlighted, missed, locateMarker, locateCorrectMarker, hiddenCountries, soloMode, drawOverlayMerged, pending, vivid, photoOn])

  // ── Fly to an arbitrary point { lon, lat, zoom? } ───────────────────────
  useEffect(() => {
    if (!flyToPoint) { camTargetZ.current = 3.0; return }
    flyTarget.current = {
      y: -(Math.PI / 2) - flyToPoint.lon * (Math.PI / 180),
      x:  flyToPoint.lat * (Math.PI / 180),
    }
    autoRotate.current = false
    clearTimeout(autoTimer.current)
    autoTimer.current = setTimeout(() => { autoRotate.current = true }, flyToPoint.hold ?? 6000)
    if (flyToPoint.zoom) camTargetZ.current = flyToPoint.zoom
  }, [flyToPoint])

  // ── Fly to feature when a guess is made ─────────────────────────────────
  useEffect(() => {
    if (!flyToFeature || !sphereRef.current) return
    const [lon, lat] = geoCentroid(flyToFeature)
    // Three.js SphereGeometry UV: rotation.y=0 shows ~90°W (Americas).
    // To center longitude L: targetY = -π/2 - L*(π/180)
    flyTarget.current = {
      y: -(Math.PI / 2) - lon * (Math.PI / 180),
      x:  lat * (Math.PI / 180),
    }
    autoRotate.current = false
    clearTimeout(autoTimer.current)
    autoTimer.current = setTimeout(() => { autoRotate.current = true }, 6000)
  }, [flyToFeature])

  // ── Zoom out + fly to correct country on a wrong locate guess ───────────
  useEffect(() => {
    if (!locateCorrectMarker) {
      camTargetZ.current = 3.0  // zoom back in when cleared
      return
    }
    flyTarget.current = {
      y: -(Math.PI / 2) - locateCorrectMarker.lon * (Math.PI / 180),
      x:  locateCorrectMarker.lat * (Math.PI / 180),
    }
    autoRotate.current = false
    clearTimeout(autoTimer.current)
    autoTimer.current = setTimeout(() => { autoRotate.current = true }, 6000)
    camTargetZ.current = 3.7
  }, [locateCorrectMarker])

  // ── Sync spinEnabled prop → ref ─────────────────────────────────────────
  useEffect(() => { spinRef.current = spinEnabled }, [spinEnabled])

  // Scene background is transparent; the light/dark backdrop is drawn in CSS (.layout)

  // ── Pause auto-rotate on interaction ────────────────────────────────────
  const pauseAutoRotate = useCallback(() => {
    autoRotate.current = false
    clearTimeout(autoTimer.current)
    autoTimer.current = setTimeout(() => { autoRotate.current = true }, 4000)
  }, [])

  // ── Mouse drag to rotate ─────────────────────────────────────────────────
  // Screen point → { lon, lat } on the globe (or null if the click missed it)
  const pickLonLat = useCallback((clientX, clientY) => {
    const el = mountRef.current, cam = camRef.current, sphere = sphereRef.current
    if (!el || !cam || !sphere) return null
    const rect = el.getBoundingClientRect()
    const nx = ((clientX - rect.left) / rect.width)  * 2 - 1
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1
    raycaster.current.setFromCamera({ x: nx, y: ny }, cam)
    // straight from the round globe (not from the meshes: the sharp close-up picture has coordinates of its own)
    const hit = raycaster.current.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), new THREE.Vector3())
    if (!hit) return null
    const q = sphere.worldToLocal(hit).normalize(), D = 180 / Math.PI
    return { lon: ((Math.atan2(q.z, -q.x) * D + 360) % 360) - 180, lat: Math.asin(Math.max(-1, Math.min(1, q.y))) * D }
  }, [])

  const onMouseDown = useCallback((e) => {
    const startX = e.clientX, startY = e.clientY
    drag.current = { active: true, prev: { x: e.clientX, y: e.clientY } }
    pauseAutoRotate()

    const onMove = (e2) => {
      if (!drag.current.active) return
      const dx = e2.clientX - drag.current.prev.x
      const dy = e2.clientY - drag.current.prev.y
      const sphere = sphereRef.current
      if (sphere) {
        sphere.rotation.y += dx * 0.004 * dragScale(camRef.current)
        sphere.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, sphere.rotation.x + dy * 0.004 * dragScale(camRef.current)))
      }
      drag.current.prev = { x: e2.clientX, y: e2.clientY }
    }
    const onUp = (e2) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      drag.current.active = false
      // If the mouse barely moved, it's a click
      if (Math.hypot(e2.clientX - startX, e2.clientY - startY) < 5 && onGlobeClick) {
        const p = pickLonLat(e2.clientX, e2.clientY)
        if (p) onGlobeClick(p.lon, p.lat)
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [pauseAutoRotate, onGlobeClick, pickLonLat])

  // ── Touch drag ───────────────────────────────────────────────────────────
  // ── Touch: one finger rotates, two fingers pinch-zoom, a tap places a pin ──
  // On touch screens a tap doesn't answer straight away: it drops a provisional pin
  // and shows "Confirm", so a slightly-off tap while rotating doesn't cost a round.

  const onTouchStart = useCallback((e) => {
    pauseAutoRotate()
    if (e.touches.length === 2) {
      const [a, b] = e.touches
      touch.current.pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: camRef.current?.position.z ?? 3 }
      touch.current.moved = true
      drag.current.active = false
      return
    }
    if (e.touches.length !== 1) return
    const t = e.touches[0]
    drag.current = { active: true, prev: { x: t.clientX, y: t.clientY } }
    touch.current = { x: t.clientX, y: t.clientY, t: Date.now(), moved: false, pinch: null }
  }, [pauseAutoRotate])

  const onTouchMove = useCallback((e) => {
    const cam = camRef.current
    if (e.touches.length === 2 && touch.current.pinch && cam) {
      const [a, b] = e.touches
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      cam.position.z = Math.max(1.4, Math.min(5, touch.current.pinch.z * (touch.current.pinch.d / Math.max(d, 1))))
      return
    }
    if (!drag.current.active || e.touches.length !== 1) return
    const t = e.touches[0]
    if (Math.hypot(t.clientX - touch.current.x, t.clientY - touch.current.y) > 8) touch.current.moved = true
    const dx = t.clientX - drag.current.prev.x
    const dy = t.clientY - drag.current.prev.y
    const sphere = sphereRef.current
    if (sphere) {
      sphere.rotation.y += dx * 0.005 * dragScale(camRef.current)
      sphere.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, sphere.rotation.x + dy * 0.005 * dragScale(camRef.current)))
    }
    drag.current.prev = { x: t.clientX, y: t.clientY }
  }, [])

  const onTouchEnd = useCallback((e) => {
    drag.current.active = false
    if (e.touches.length === 0) touch.current.pinch = null
    const tc = touch.current
    if (!onGlobeClick || tc.moved || tc.pinch || Date.now() - tc.t > 450 || e.changedTouches.length !== 1) return
    const p = pickLonLat(tc.x, tc.y)
    if (!p) return
    if (confirmTap) setPending(p); else onGlobeClick(p.lon, p.lat)
  }, [onGlobeClick, pickLonLat, confirmTap])

  const confirmPending = () => { if (pending && onGlobeClick) { onGlobeClick(pending.lon, pending.lat); setPending(null) } }

  // ── Scroll to zoom ───────────────────────────────────────────────────────
  const onWheel = useCallback((e) => {
    const cam = camRef.current
    if (cam) cam.position.z = Math.max(1.4, Math.min(5, cam.position.z + e.deltaY * 0.003))
  }, [])

  return (
    <>
      <div
        ref={mountRef}
        style={{ width: '100%', height: '100%', cursor: onGlobeClick ? 'crosshair' : 'grab', touchAction: 'none' }}
        onMouseDown={onMouseDown}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onWheel={onWheel}
      />
      {noGL && (
        <div className="globe-nogl" role="status">{t("Your browser can't show the 3D globe (WebGL is turned off or not supported). The quizzes still work.")}</div>
      )}
      <GlobeControls camRef={camRef} sphereRef={sphereRef} spinRef={spinRef} />
      {pending && onGlobeClick && (
        <div className="globe-confirm" onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}>
          <button className="arc-primary" onClick={confirmPending}>{plain(t('✓ Confirm pin'))}</button>
          <button className="arc-secondary" onClick={() => setPending(null)} aria-label={t('Cancel')}>✕</button>
        </div>
      )}
    </>
  )
}
