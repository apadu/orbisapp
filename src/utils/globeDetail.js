import * as THREE from 'three'
import { globeMaterial, prepareTexture, SMALL_SCREEN } from './globeFx'

/**
 * Sharp zoom for every globe. The whole globe is painted once on a 4096 px map (2048 px on phones): enough from
 * afar, a blur from close up. A map with enough pixels for full zoom would be far too big for any phone, so when
 * the camera gets close, only the part in view is painted again, on a canvas of its own, and laid over the globe.
 *
 * Every globe already has a function that paints its map on a canvas, in 4096 × 2048 units. It starts with
 * startMap(canvas), which aims those units at the whole map or, on the detail canvas, at the part in view.
 */
const MAP_W = 4096, MAP_H = 2048
const DEG = Math.PI / 180
const R = 1.0004                       // just above the globe, under its haze (1.004)
const MARGIN = 1.3                     // paint a little more than what's in view, so small turns need no new picture
const PIXELS = SMALL_SCREEN ? 2.2e6 : 5.5e6

export function startMap(canvas) {
  const ctx = canvas.getContext('2d')
  ctx.setTransform(...(canvas.view ?? [canvas.width / MAP_W, 0, 0, canvas.height / MAP_H, 0, 0]))
  return ctx
}
/** Border and river widths: thinner from close up, or a crisp border would be as wide as a county. */
export const lineScale = (canvas) => canvas.lineScale ?? 1

/** How fast a drag turns the globe: slower from close up, so the map stays under the finger. 1 at the usual distance. */
export const dragScale = (camera) => Math.min(1, Math.max(0.12, ((camera?.position.z ?? 3) - 1) / 2))

// ── Sharp land tiles (scripts/build-globe-tiles.py): 4 rows × 8 columns of 45° ──────────────────────────────
const TILE_UNITS = MAP_W / 8, TILE_PX = 1350, TILE_PAD = 2
const tiles = new Map()                // 'photo/1-4' → { img, ok }
const listeners = new Set()
const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '')

function tile(key) {
  let e = tiles.get(key)
  if (e) return e
  e = { img: new Image(), ok: false }
  tiles.set(key, e)
  e.img.onload = () => { e.ok = true; for (const f of listeners) f() }
  e.img.onerror = () => { tiles.delete(key); e.failed = true }         // offline: the ordinary picture stays; tried again later
  e.img.src = `${base}/data/globe/${key}.webp`
  return e
}

/**
 * The detail canvas's background: sharp land cut along the coastline (`land`, a Path2D), `sea` under it.
 * Until its tiles arrive, `fallback` (the ordinary picture) fills in for them.
 */
export function drawSharpBase(ctx, canvas, set, land, sea, fallback) {
  const [w, n, e, s] = canvas.box
  ctx.fillStyle = '#000'
  ctx.fill(land)
  ctx.globalCompositeOperation = 'source-atop'
  let missing = false
  const found = []
  for (let r = Math.max(0, Math.floor(n / TILE_UNITS)); r < 4 && r * TILE_UNITS < s; r++) {
    for (let c = Math.max(0, Math.floor(w / TILE_UNITS)); c < 8 && c * TILE_UNITS < e; c++) {
      const it = tile(`${set}/${r}-${c}`)
      if (it.ok) found.push([it.img, r, c]); else missing = true
    }
  }
  if (missing && fallback) ctx.drawImage(fallback, 0, 0, MAP_W, MAP_H)
  const pad = TILE_PAD / TILE_PX * TILE_UNITS
  for (const [img, r, c] of found) ctx.drawImage(img, c * TILE_UNITS - pad, r * TILE_UNITS - pad, TILE_UNITS + 2 * pad, TILE_UNITS + 2 * pad)
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = sea
  ctx.fillRect(0, 0, MAP_W, MAP_H)
  ctx.globalCompositeOperation = 'source-over'
}

// ── What the camera sees ────────────────────────────────────────────────────────────────────────────────────
/** Angle on the globe between the middle of the view and a point `a` radians off the camera's axis (or the horizon). */
function reach(z, a) {
  const s = z * Math.sin(a)
  return s >= 1 ? Math.acos(1 / z) : Math.asin(s) - a
}

/** → { lon, lat, dLon, dLat, need } in degrees: centre and half sizes of the part in view, screen pixels per degree */
export function viewOf(camera, sphere, heightPx) {
  const q = new THREE.Vector3(0, 0, 1).applyQuaternion(sphere.quaternion.clone().invert())
  const lat = Math.asin(Math.max(-1, Math.min(1, q.y))) / DEG
  const lon = ((Math.atan2(q.z, -q.x) / DEG + 360) % 360) - 180
  const z = camera.position.z, half = camera.fov / 2 * DEG
  const up = reach(z, half), side = reach(z, Math.atan(Math.tan(half) * camera.aspect))
  const k = Math.cos(Math.min(89, Math.abs(lat) + up / DEG * 0.7) * DEG)
  const x = Math.sin(side) / Math.max(k, 1e-3)
  return { lon, lat, dLat: up / DEG, dLon: x >= 1 ? 180 : Math.asin(x) / DEG, need: heightPx / 2 / Math.tan(half) / (z - 1) * DEG }
}

/**
 * paint(canvas): the globe's own drawing function, with the current state of the game.
 * → { update(), refresh(), dispose() }: update() on every frame, refresh() when the map itself changed
 */
export function createGlobeDetail({ camera, sphere, renderer, paint }) {
  let canvas = null, texture = null, mesh = null, shown = null, dirty = false, last = 0
  const onTile = () => { dirty = true }
  listeners.add(onTile)

  const hide = () => { if (mesh) mesh.visible = false; shown = null; delete renderer.domElement.dataset.sharp }

  function build(aspect) {
    canvas = document.createElement('canvas')
    const a = Math.min(1.7, Math.max(0.7, aspect))
    canvas.width = Math.round(Math.sqrt(PIXELS * a) / 4) * 4
    canvas.height = Math.round(Math.sqrt(PIXELS / a) / 4) * 4
    texture = prepareTexture(new THREE.CanvasTexture(canvas))
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
    texture.generateMipmaps = !SMALL_SCREEN
    texture.minFilter = SMALL_SCREEN ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter
    mesh = new THREE.Mesh(new THREE.BufferGeometry(), globeMaterial(texture))
    sphere.add(mesh)
  }

  function render(v) {
    if (!canvas) build(camera.aspect)
    const plain = SMALL_SCREEN ? 2048 / 360 : 4096 / 360                                 // the ordinary map's pixels per degree
    const dLat = Math.min(90, v.dLat * MARGIN)
    // towards the poles the view takes in ever more meridians: leave the far corners to the ordinary map
    const most = canvas.width / 2 / (plain * 1.7 * Math.max(0.2, Math.cos(v.lat * DEG)))
    const partial = v.dLon * MARGIN > most
    const dLon = Math.min(180, v.dLon * MARGIN, most)
    const north = Math.min(90, v.lat + dLat), south = Math.max(-90, v.lat - dLat)
    const west = dLon >= 180 ? -180 : v.lon - dLon, east = dLon >= 180 ? 180 : v.lon + dLon
    const kx = canvas.width / (east - west), ky = canvas.height / (north - south)       // pixels per degree
    // seen from afar the ordinary map is just as sharp
    if (Math.min(ky, kx / Math.max(0.25, Math.cos(v.lat * DEG))) < plain * 1.25) { hide(); return }
    const U = 360 / MAP_W                                                                // degrees per unit
    const ctx = canvas.getContext('2d')
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    canvas.lineScale = Math.max(0.22, Math.min(1, 2.6 / (ky * U)))
    // the 180° line can run through the view: the map is painted once for each side of it
    for (const turn of [-360, 0, 360]) {
      const w = Math.max(-180, west - turn), e = Math.min(180, east - turn)
      if (e - w < 1e-6) continue
      canvas.view = [kx * U, 0, 0, ky * U, (-180 + turn - west) * kx, (north - 90) * ky]
      canvas.box = [(w + 180) / U, (90 - north) / U, (e + 180) / U, (90 - south) / U]    // the part in view, in map units
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.beginPath()
      ctx.rect(Math.floor((w + turn - west) * kx), 0, Math.ceil((e - w) * kx) + 1, canvas.height)
      ctx.clip()
      paint(canvas)
      ctx.restore()
    }
    texture.needsUpdate = true
    mesh.geometry.dispose()
    mesh.geometry = new THREE.SphereGeometry(R, Math.max(24, Math.ceil(east - west)), Math.max(24, Math.ceil(north - south)),
      (west + 180) * DEG, (east - west) * DEG, (90 - north) * DEG, (north - south) * DEG)
    mesh.visible = true
    shown = { west, east, north, south, dLat, partial }
    renderer.domElement.dataset.sharp = [west, east, north, south].map(Math.round).join(' ')
  }

  /** Is all that's in view on the picture we have, at about the right sharpness? */
  function fits(v) {
    if (!shown || v.dLat * MARGIN < shown.dLat * 0.75) return false
    if (Math.min(90, v.lat + v.dLat) > shown.north + 0.01 || Math.max(-90, v.lat - v.dLat) < shown.south - 0.01) return false
    if (shown.east - shown.west >= 359.9) return true
    const mid = (shown.east + shown.west) / 2, off = ((v.lon - mid + 540) % 360 + 360) % 360 - 180
    if (shown.partial) return Math.abs(off) <= (shown.east - shown.west) * 0.1
    return Math.abs(off) + v.dLon <= (shown.east - shown.west) / 2 + 0.01
  }

  return {
    update(now = performance.now()) {
      if (camera.position.z > 2.45) { if (shown) hide(); return }
      const v = viewOf(camera, sphere, renderer.domElement.height)
      if (!dirty && fits(v)) return
      if (now - last < (SMALL_SCREEN ? 260 : 140)) return                                // at most a few pictures a second
      dirty = false
      render(v)
      last = performance.now()
    },
    refresh() { dirty = true; last = 0 },
    dispose() {
      listeners.delete(onTile)
      if (!mesh) return
      sphere.remove(mesh)
      mesh.geometry.dispose(); mesh.material.dispose(); texture.dispose()
    },
  }
}
