import { useEffect, useRef, useCallback } from 'react'
import * as THREE from 'three'
import { prepareTexture, globeMaterial, addAtmosphere, addLights, oceanGradient, landColor, SHALLOW_OUTER, SHALLOW_INNER, SMALL_SCREEN, TEX_SCALE } from '../utils/globeFx'
import { createGlobeDetail, startMap, lineScale, dragScale } from '../utils/globeDetail'
import { geoEquirectangular, geoPath } from 'd3-geo'
import GlobeControls from './GlobeControls'

const CANVAS_W = 4096
const CANVAS_H = 2048

// River visual config
const RIVER_UNFOUND = { stroke: 'rgba(130, 210, 255, 0.75)', width: 2.5 }
const RIVER_FOUND   = { stroke: '#5BD18B',                   width: 3.5 }
const RIVER_MISSED  = { stroke: '#ef4444',                   width: 3.0 }

function redrawRivers(canvas, countries, rivers, foundNames, missedNames) {
  const ctx = startMap(canvas), k = lineScale(canvas)
  const proj = geoEquirectangular()
    .scale(CANVAS_W / (2 * Math.PI))
    .translate([CANVAS_W / 2, CANVAS_H / 2])
  const path = geoPath().projection(proj).context(ctx)

  // Ocean
  ctx.fillStyle = oceanGradient(ctx, CANVAS_H)
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  // Land
  for (const f of countries) {
    ctx.beginPath()
    path(f)
    ctx.fillStyle = landColor(f.properties.NAME)
    ctx.fill()
    ctx.strokeStyle = '#071a42'
    ctx.lineWidth = 0.7 * k
    ctx.stroke()
  }

  // Draw unfound rivers first (they sit below found/missed)
  for (const f of rivers) {
    const name = f.properties.NAME
    if (foundNames.has(name) || missedNames.has(name)) continue
    ctx.beginPath()
    path(f)
    ctx.strokeStyle = RIVER_UNFOUND.stroke
    ctx.lineWidth   = RIVER_UNFOUND.width * k
    ctx.lineCap     = 'round'
    ctx.lineJoin    = 'round'
    ctx.stroke()
  }

  // Found rivers — bright green
  for (const f of rivers) {
    if (!foundNames.has(f.properties.NAME)) continue
    ctx.beginPath()
    path(f)
    ctx.strokeStyle = RIVER_FOUND.stroke
    ctx.lineWidth   = RIVER_FOUND.width * k
    ctx.lineCap     = 'round'
    ctx.lineJoin    = 'round'
    ctx.stroke()
  }

  // Missed rivers — red
  for (const f of rivers) {
    if (!missedNames.has(f.properties.NAME)) continue
    ctx.beginPath()
    path(f)
    ctx.strokeStyle = RIVER_MISSED.stroke
    ctx.lineWidth   = RIVER_MISSED.width * k
    ctx.lineCap     = 'round'
    ctx.lineJoin    = 'round'
    ctx.stroke()
  }
}

export default function RiverGlobe({ countries, rivers, foundNames, missedNames, spinEnabled = true }) {
  const mountRef   = useRef(null)
  const rendRef    = useRef(null)
  const sphereRef  = useRef(null)
  const texRef     = useRef(null)
  const canvasRef  = useRef(null)
  const detailRef = useRef(null)   // the sharp picture of the part in view, from close up
  const paintRef = useRef(null)
  const camRef     = useRef(null)
  const animRef    = useRef(null)
  const drag       = useRef({ active: false, prev: { x: 0, y: 0 } })
  const autoRotate = useRef(true)
  const autoTimer  = useRef(null)
  const spinRef    = useRef(spinEnabled)
  useEffect(() => { spinRef.current = spinEnabled }, [spinEnabled])

  useEffect(() => {
    if (!mountRef.current || countries.length === 0) return
    const el = mountRef.current
    const W  = el.clientWidth
    const H  = el.clientHeight

    const offscreen = document.createElement('canvas')
    offscreen.width  = CANVAS_W * TEX_SCALE
    offscreen.height = CANVAS_H * TEX_SCALE
    canvasRef.current = offscreen

    const scene = new THREE.Scene()
    scene.background = null  // transparent — the starfield behind the canvas is CSS

    const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 500)
    camera.position.z = 3.0
    camRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(W, H)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    el.appendChild(renderer.domElement)
    rendRef.current = renderer

    const texture = prepareTexture(new THREE.CanvasTexture(offscreen))
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
    texture.minFilter  = SMALL_SCREEN ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter
    texture.generateMipmaps = !SMALL_SCREEN
    texRef.current = texture
    redrawRivers(offscreen, countries, rivers, new Set(), new Set())
    texture.needsUpdate = true

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 72, 72),
      globeMaterial(texture)
    )
    scene.add(sphere)
    sphereRef.current = sphere

    addAtmosphere(scene)

    addLights(scene)

    // Starfield
    const starPos = new Float32Array(3000 * 3)
    for (let i = 0; i < starPos.length; i++) starPos[i] = (Math.random() - 0.5) * 200
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06 })))

    const detail = detailRef.current = createGlobeDetail({ camera, sphere, renderer, paint: (c) => paintRef.current?.(c) })

    const animate = () => {
      animRef.current = requestAnimationFrame(animate)
      if (autoRotate.current && !drag.current.active && spinRef.current) sphere.rotation.y += 0.0008 * dragScale(camera)
      detail.update()
      renderer.render(scene, camera)
    }
    animate()

    const onResize = () => {
      const w = el.clientWidth, h = el.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      renderer.render(scene, camera)   // a resized canvas stays blank until drawn
    }
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(animRef.current)
      detail.dispose()
      renderer.dispose()
      if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement)
    }
  }, [countries, rivers])

  useEffect(() => {
    if (!canvasRef.current || !texRef.current) return
    paintRef.current = (c) => redrawRivers(c, countries, rivers, foundNames, missedNames)
    paintRef.current(canvasRef.current)
    texRef.current.needsUpdate = true
    detailRef.current?.refresh()
  }, [foundNames, missedNames, countries, rivers])

  const pauseAutoRotate = useCallback(() => {
    autoRotate.current = false
    clearTimeout(autoTimer.current)
    autoTimer.current = setTimeout(() => { autoRotate.current = true }, 4000)
  }, [])

  const onMouseDown = useCallback((e) => {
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
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      drag.current.active = false
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }, [pauseAutoRotate])

  const onTouchStart = useCallback((e) => {
    if (e.touches.length !== 1) return
    const t = e.touches[0]
    drag.current = { active: true, prev: { x: t.clientX, y: t.clientY } }
    pauseAutoRotate()
  }, [pauseAutoRotate])

  const onTouchMove = useCallback((e) => {
    if (!drag.current.active || e.touches.length !== 1) return
    e.preventDefault()
    const t = e.touches[0]
    const dx = t.clientX - drag.current.prev.x
    const dy = t.clientY - drag.current.prev.y
    const sphere = sphereRef.current
    if (sphere) {
      sphere.rotation.y += dx * 0.005 * dragScale(camRef.current)
      sphere.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, sphere.rotation.x + dy * 0.005 * dragScale(camRef.current)))
    }
    drag.current.prev = { x: t.clientX, y: t.clientY }
  }, [])

  const onTouchEnd  = useCallback(() => { drag.current.active = false }, [])

  const onWheel = useCallback((e) => {
    const cam = camRef.current
    if (cam) cam.position.z = Math.max(1.4, Math.min(5, cam.position.z + e.deltaY * 0.003))
  }, [])

  return (
    <>
      <div
        ref={mountRef}
        style={{ width: '100%', height: '100%', cursor: 'grab', touchAction: 'none' }}
        onMouseDown={onMouseDown}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onWheel={onWheel}
      />
      <GlobeControls camRef={camRef} sphereRef={sphereRef} spinRef={spinRef} />
    </>
  )
}
