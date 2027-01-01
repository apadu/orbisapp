/**
 * Pulling a bottom sheet with a finger (or its handle with a mouse).
 * The sheet stays under the finger; on release `onEnd` also gets the speed, so a short quick flick is enough.
 * A finger on the content scrolls it as usual, until there's nothing left to scroll that way.
 *
 *  handle         selector: here a pull always moves the sheet
 *  canPull(down)  may the content pull the sheet this way?
 *  onStart() · onMove(dy) · onEnd(dy, v)     dy: px since the start, v: px/ms at release; both positive downwards
 */
export function dragSheet(el, { handle, canPull, onStart, onMove, onEnd }) {
  let s = null
  // the trail starts at the touch itself: a very quick flick is over in one or two moves
  const begin = (target, x, y, now, id) => { s = { target, id, x, y, on: false, dy: 0, trail: [{ t: now, y }], grip: !!target.closest?.(handle) } }
  // a phone reports the first move only after ~15 px: leave those out, so the sheet doesn't jump
  const start = (y) => { s.on = true; s.y += Math.max(-16, Math.min(16, y - s.y)); onStart() }
  // times come from the events: they're right even when the globe keeps the page busy
  const move = (y, now) => {
    s.dy = y - s.y
    const recent = s.trail.filter(p => now - p.t < 90)
    s.trail = [...(recent.length ? recent : s.trail.slice(-1)), { t: now, y }]
    onMove(s.dy)
  }
  const end = (now, dropped) => {
    const d = s
    s = null
    if (!d?.on) return
    const a = d.trail[0], b = d.trail.at(-1)
    // a finger that stopped before letting go has no speed
    const v = dropped || now - b.t > 60 ? 0 : Math.max(-5, Math.min(5, (b.y - a.y) / Math.max(1, b.t - a.t)))
    onEnd(d.dy, v)
  }

  // Is there content under the finger that still scrolls this way?
  const scrolls = (down) => {
    for (let n = s.target; n && n !== el.parentElement; n = n.parentElement) {
      if (n.scrollHeight - n.clientHeight < 2 || !/auto|scroll/.test(getComputedStyle(n).overflowY)) continue
      if (down ? n.scrollTop > 0 : n.scrollTop < n.scrollHeight - n.clientHeight - 1) return true
    }
    return false
  }

  const touchStart = (e) => {
    if (s) { if (e.touches.length > 1) return; end(0, true) }
    if (e.touches.length > 1 || e.target.closest('input[type="range"]')) return
    const p = e.touches[0]
    begin(e.target, p.clientX, p.clientY, e.timeStamp, p.identifier)
  }
  const touchMove = (e) => {
    const p = s && [...e.touches].find(q => q.identifier === s.id)
    if (!p) return
    if (!s.on) {
      const dx = p.clientX - s.x, dy = p.clientY - s.y
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 3) return
      const ours = s.grip || (Math.abs(dy) > Math.abs(dx) && canPull(dy > 0) && !scrolls(dy > 0))
      if (!ours || !e.cancelable) { s = null; return }     // the browser scrolls
      start(p.clientY)
    }
    if (e.cancelable) e.preventDefault()
    move(p.clientY, e.timeStamp)
  }
  const touchEnd = (e) => { if (s && ![...e.touches].some(q => q.identifier === s.id)) end(e.timeStamp, e.type === 'touchcancel') }

  const mouseMove = (e) => {
    if (!s) return
    if (!s.on) { if (Math.abs(e.clientY - s.y) < 4) return; start(e.clientY) }
    move(e.clientY, e.timeStamp)
  }
  const mouseUp = (e) => {
    window.removeEventListener('mousemove', mouseMove); window.removeEventListener('mouseup', mouseUp)
    if (s?.on) window.addEventListener('click', stopClick, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', stopClick, true))
    end(e.timeStamp)
  }
  const mouseDown = (e) => {
    if (e.button || s || !e.target.closest(handle)) return
    e.preventDefault()
    begin(e.target, e.clientX, e.clientY, e.timeStamp)
    window.addEventListener('mousemove', mouseMove); window.addEventListener('mouseup', mouseUp)
  }

  el.addEventListener('touchstart', touchStart, { passive: true })
  el.addEventListener('touchmove', touchMove, { passive: false })
  el.addEventListener('touchend', touchEnd); el.addEventListener('touchcancel', touchEnd)
  el.addEventListener('mousedown', mouseDown)
  return () => {
    el.removeEventListener('touchstart', touchStart); el.removeEventListener('touchmove', touchMove)
    el.removeEventListener('touchend', touchEnd); el.removeEventListener('touchcancel', touchEnd)
    el.removeEventListener('mousedown', mouseDown)
    window.removeEventListener('mousemove', mouseMove); window.removeEventListener('mouseup', mouseUp)
  }
}

// a mouse drag that ends on the handle isn't also a click on it
function stopClick(e) { e.stopPropagation(); e.preventDefault() }

/** ms for the rest of the way: the sheet leaves the finger at the finger's speed (--ease-drawer starts 2.25× faster than its average) */
export const settleMs = (distance, v) => Math.round(Math.min(320, Math.max(150, Math.abs(v) > 0.05 ? 2.25 * Math.abs(distance / v) : 280)))

/** Past the last stop the sheet gives less and less */
export const resist = (over) => Math.sign(over) * 40 * (1 - 1 / (Math.abs(over) / 90 + 1))
