import { useEffect, useRef } from 'react'
import { SMALL_SCREEN } from '../utils/globeFx'

/**
 * The homepage globe: the satellite photo on a sphere, the borders, one country in orange and the
 * ones already named in green. A single WebGL shader instead of the games' three.js globe, so the
 * homepage doesn't have to download three.js.
 *
 * The country layer is a flat map painted on a canvas: green channel = borders, blue = named, red = asked.
 */
const W = SMALL_SCREEN ? 2048 : 4096, H = W / 2
const RAD = Math.PI / 180
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'
const FRAG = `precision highp float;uniform sampler2D photo,layer;uniform float size,glow;uniform vec2 view;
void main(){
  vec2 p=(gl_FragCoord.xy/size*2.-1.)*1.004; float r=dot(p,p);
  if(r>1.){gl_FragColor=vec4(0.);return;}
  float z=sqrt(1.-r);
  vec3 n=vec3(p.x,p.y*cos(view.y)+z*sin(view.y),z*cos(view.y)-p.y*sin(view.y));
  vec2 t=vec2(fract((view.x+atan(n.x,n.z))/6.2831853+.5),.5-asin(clamp(n.y,-1.,1.))/3.14159265);
  vec3 c=texture2D(photo,t).rgb, m=texture2D(layer,t).rgb;
  c=mix(c,vec3(.98,.94,.85),m.g*.55); c=mix(c,vec3(.18,.62,.42),m.b*.8); c=mix(c,vec3(.96,.40,.13),m.r*.93*glow);
  c*=.72+.34*z; c+=.10*pow(max(0.,dot(vec3(p,z),normalize(vec3(-.45,.55,.7)))),14.);
  gl_FragColor=vec4(c,1.)*smoothstep(1.,.985,r);
}`

const rings = (f) => (f.geometry?.type === 'Polygon' ? f.geometry.coordinates : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates.flat() : [])
function trace(ctx, ring) {
  ring.forEach(([lon, lat], i) => {
    const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H
    if (i && Math.abs(lon - ring[i - 1][0]) < 180) ctx.lineTo(x, y); else ctx.moveTo(x, y)
  })
}
const loadPhoto = () => new Promise((ok, fail) => {
  const img = new Image()
  img.onload = () => {
    if (!SMALL_SCREEN) { ok(img); return }
    const c = document.createElement('canvas'); c.width = W; c.height = H     // phones: a quarter of the pixels
    c.getContext('2d').drawImage(img, 0, 0, W, H)
    ok(c)
  }
  img.onerror = fail
  img.src = '/data/earth-photo-2.jpg'
})

function createGlobe(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false })
  if (!gl) return null
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }
  const prog = gl.createProgram()
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG))
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const a = gl.getAttribLocation(prog, 'a')
  gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
  const u = Object.fromEntries(['photo', 'layer', 'size', 'glow', 'view'].map(n => [n, gl.getUniformLocation(prog, n)]))
  const textures = [0, 1].map(unit => {
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(unit ? [0, 0, 0] : [59, 127, 196]))   // plain sea until the photo is here
    return tex
  })
  gl.uniform1i(u.photo, 0); gl.uniform1i(u.layer, 1)
  return {
    image(unit, src) { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src) },
    draw([lon, lat], glow) {
      const size = Math.max(2, Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1)))
      if (canvas.width !== size) { canvas.width = size; canvas.height = size }
      gl.viewport(0, 0, size, size)
      gl.uniform1f(u.size, size); gl.uniform1f(u.glow, glow); gl.uniform2f(u.view, lon, lat)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    free() { textures.forEach(x => gl.deleteTexture(x)); gl.deleteProgram(prog) },
  }
}

/** countries: every feature · target: the asked country's feature · center: [lon, lat] to turn to · solved: features named so far */
export default function HomeGlobe({ countries, target, center, solved, label }) {
  const ref = useRef(null)
  const globe = useRef(null)
  const view = useRef([15 * RAD, 25 * RAD])
  const glow = useRef(0)
  const raf = useRef(0)
  const grab = useRef(null)
  const layer = useRef(null)        // { canvas, borders }
  const repaint = useRef(() => {})
  const draw = () => globe.current?.draw(view.current, glow.current)

  useEffect(() => {
    const el = ref.current
    let dead = false
    const start = () => {
      globe.current = createGlobe(el)
      if (!globe.current) return
      loadPhoto().then(img => { if (!dead && globe.current) { globe.current.image(0, img); draw() } }).catch(() => {})
      repaint.current(); draw()
    }
    start()
    const ro = new ResizeObserver(draw); ro.observe(el)
    // phones may drop the graphics context while the tab is in the background
    const lost = (e) => { e.preventDefault(); globe.current = null }
    el.addEventListener('webglcontextlost', lost); el.addEventListener('webglcontextrestored', start)
    return () => {
      dead = true
      cancelAnimationFrame(raf.current); ro.disconnect()
      el.removeEventListener('webglcontextlost', lost); el.removeEventListener('webglcontextrestored', start)
      globe.current?.free(); globe.current = null
    }
  }, [])

  // The country layer
  useEffect(() => {
    repaint.current = () => {
      if (!countries.length || !globe.current) return
      if (layer.current?.of !== countries) {
        const borders = document.createElement('canvas'); borders.width = W; borders.height = H
        const b = borders.getContext('2d')
        b.fillStyle = '#000'; b.fillRect(0, 0, W, H)
        b.beginPath(); for (const f of countries) for (const r of rings(f)) trace(b, r)
        b.strokeStyle = '#0f0'; b.lineWidth = W / 1700; b.stroke()
        const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H
        layer.current = { of: countries, borders, canvas }
      }
      const { canvas, borders } = layer.current
      const c = canvas.getContext('2d')
      c.globalCompositeOperation = 'source-over'; c.drawImage(borders, 0, 0)
      c.globalCompositeOperation = 'lighter'
      const fill = (f, color) => { c.beginPath(); for (const r of rings(f)) trace(c, r); c.fillStyle = color; c.fill('evenodd') }
      solved.forEach(f => fill(f, '#00f'))
      if (target) fill(target, '#f00')
      globe.current.image(1, canvas)
    }
    repaint.current(); draw()
  }, [countries, target, solved])

  // Turn to the asked country, then light it up
  const [lon, lat] = center ?? []
  useEffect(() => {
    if (lon == null) return
    const [a, b] = view.current
    let dx = lon * RAD - a; dx -= Math.round(dx / (2 * Math.PI)) * 2 * Math.PI
    const dy = lat * 0.85 * RAD - b
    const at = (k) => {
      const q = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2
      view.current = [a + dx * q, b + dy * q]; glow.current = Math.max(0, k * 2.2 - 1.2); draw()
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { at(1); return }
    const t0 = performance.now()
    const step = (now) => { const k = Math.min(1, Math.max(0, (now - t0) / 1300)); at(k); if (k < 1) raf.current = requestAnimationFrame(step) }
    raf.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf.current)
  }, [lon, lat])

  const down = (e) => {
    cancelAnimationFrame(raf.current); glow.current = 1
    grab.current = [e.clientX, e.clientY]
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const move = (e) => {
    if (!grab.current) return
    const k = 2.2 / ref.current.clientWidth
    view.current = [view.current[0] - (e.clientX - grab.current[0]) * k, Math.max(-1.4, Math.min(1.4, view.current[1] + (e.clientY - grab.current[1]) * k))]
    grab.current = [e.clientX, e.clientY]
    draw()
  }
  const up = () => { grab.current = null }

  return (
    <div className="hn-globe">
      {/* the degree ring, as on a desk globe */}
      <svg viewBox="0 0 700 700" aria-hidden="true">
        <circle cx="350" cy="350" r="345" strokeWidth="2" />
        <circle cx="350" cy="350" r="333" strokeWidth="12" pathLength="360" strokeDasharray="0.35 4.65" />
        <circle cx="350" cy="350" r="329" strokeWidth="22" pathLength="360" strokeDasharray="0.7 29.3" />
      </svg>
      <canvas ref={ref} role="img" aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
    </div>
  )
}
