import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { dragSheet, settleMs, resist } from '../utils/sheetDrag'

/** true while the viewport is phone-sized */
export function useIsMobile(query = '(max-width: 700px)') {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches
  const [m, setM] = useState(get)
  useEffect(() => {
    const mq = window.matchMedia?.(query)
    if (!mq) return
    const on = () => setM(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [query])
  return m
}

/**
 * Keeps --kb (on-screen keyboard height, px) up to date on <html>, so fixed bottom
 * elements can sit on top of the keyboard instead of behind it (iOS Safari especially).
 */
export function useKeyboardInset() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const vv = window.visualViewport
    const root = document.documentElement
    let tallest = window.innerHeight
    let wasOpen = false
    const typing = () => {
      const el = document.activeElement
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && !/^(range|checkbox|radio|button)$/.test(el.type)
    }
    const update = () => {
      if (!typing()) tallest = Math.max(tallest, window.innerHeight)
      // iOS: the keyboard covers the page (visual viewport shrinks, window doesn't)
      const overlay = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0
      // Android Chrome: the keyboard shrinks the whole window instead
      const shrunk = tallest - window.innerHeight
      const isOpen = overlay > 80 || (shrunk > 150 && typing())
      root.style.setProperty('--kb', `${overlay > 80 ? overlay : 0}px`)
      // The height you can actually see; quiz pages shrink to it while typing, so their list
      // scrolls normally above the keyboard instead of fighting the page underneath
      root.style.setProperty('--vvh', `${Math.round(vv ? vv.height : window.innerHeight)}px`)
      root.classList.toggle('kb-open', isOpen)
      setOpen(isOpen)
      // iOS scrolls the whole page up when an input gets focus — undo that. Only once per
      // opening on quiz pages: doing it on every scroll event made their scrolling jump.
      const quizPage = !!document.querySelector('.app-shell.page-quiz')
      if (isOpen && window.scrollY && (!quizPage || !wasOpen)) window.scrollTo(0, 0)
      wasOpen = isOpen
    }
    const onRotate = () => { tallest = window.innerHeight; update() }
    update()
    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', onRotate)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', update)
    return () => {
      vv?.removeEventListener('resize', update); vv?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update); window.removeEventListener('orientationchange', onRotate)
      document.removeEventListener('focusin', update); document.removeEventListener('focusout', update)
      root.style.setProperty('--kb', '0px')
      root.classList.remove('kb-open')
    }
  }, [])
  return open
}

/**
 * While the keyboard is open, the game's text box row (input + its button) is pinned right on
 * top of the keyboard and the rest of the panel steps aside (CSS: .kb-typing .kb-row), so the
 * globe keeps the rest of the screen. Returns the row's height (px) for the globe to leave
 * free, or null.
 */
export function useTypingBar(kbOpen, panelRef) {
  const [h, setH] = useState(null)
  useEffect(() => {
    let marked = null
    const unmark = () => { marked?.classList.remove('kb-row'); marked = null }
    if (!kbOpen) { setH(null); return unmark }
    const fit = () => {
      const panel = panelRef.current
      const el = document.activeElement
      if (!panel || !el || !panel.contains(el)) { unmark(); setH(null); return }
      const row = el.closest('.input-wrap, .input-row, .missing-form, .dist-row, .na-input-row, .tq-input, form') ?? el
      if (row !== marked) { unmark(); row.classList.add('kb-row'); marked = row }
      requestAnimationFrame(() => setH(Math.round(Math.min(row.getBoundingClientRect().height, 140) + 16)))
    }
    fit()
    document.addEventListener('focusin', fit)
    return () => { document.removeEventListener('focusin', fit); unmark() }
  }, [kbOpen, panelRef])
  return h
}

export const SNAPS = ['mini', 'peek', 'full']
/** Sheet heights in px for the current window */
export function snapHeights() {
  const vh = window.innerHeight
  return { mini: 118, peek: Math.round(vh * 0.46), full: Math.round(vh - 58) }
}

/** Where the sheet stops: the nearest height, or for a flick the next one in its direction (a long and hard one can skip a stop) */
function snapAfter(h, up, moved, hs = snapHeights()) {
  const near = (y, list) => list.reduce((a, b) => (Math.abs(hs[b] - y) < Math.abs(hs[a] - y) ? b : a))
  if (Math.abs(up) < 0.35) return near(h, SNAPS)
  const ahead = SNAPS.filter(k => (up > 0 ? hs[k] > h + 8 : hs[k] < h - 8))
  return ahead.length ? near(h + Math.sign(up) * Math.min(Math.abs(up) * 160, Math.abs(moved) * 4), ahead) : up > 0 ? 'full' : 'mini'
}

/**
 * The game panel on phones: pull it by the handle, or from anywhere once its content has nothing to scroll that way.
 * It stops at mini (just the header), peek (about half the screen) or full. A tap on the handle toggles peek ↔ full.
 */
export function SheetHandle({ snap, onSnap, panelRef }) {
  const grip = useRef(null)
  const now = useRef(snap)
  useEffect(() => { now.current = snap }, [snap])

  useEffect(() => {
    const panel = panelRef.current, shell = panel?.closest('.app-shell')
    if (!panel || !shell) return
    const globe = shell.querySelector('.globe-pane')
    let from = 0, h = 0
    const stop = dragSheet(panel, {
      handle: '.sheet-handle',
      canPull: down => (down ? now.current !== 'mini' : now.current !== 'full'),
      onStart: () => {
        from = h = panel.getBoundingClientRect().height      // also mid-way, if it's caught while moving
        panel.style.height = `${from}px`
        if (globe) globe.style.transition = 'none'
        grip.current?.classList.add('dragging')
      },
      onMove: dy => {
        const { mini, full } = snapHeights()
        const y = from - dy
        h = y > full ? full + resist(y - full) : y < mini ? mini + resist(y - mini) : y
        panel.style.height = `${h}px`
        // pulled down, the globe moves to the middle of the free part; it's resized only once, at the end
        if (globe) globe.style.translate = `0 ${Math.max(0, (from - h) / 2)}px`
      },
      onEnd: (dy, v) => {
        const next = snapAfter(h, -v, dy)
        shell.style.setProperty('--sheet-t', `${settleMs(snapHeights()[next] - h, v)}ms`)
        grip.current?.classList.remove('dragging')
        panel.style.height = ''
        if (globe) { void globe.offsetHeight; globe.style.transition = globe.style.translate = '' }
        if (next === 'mini') panel.scrollTop = 0
        onSnap(next)
      },
    })
    return () => { stop(); panel.style.height = ''; if (globe) globe.style.transition = globe.style.translate = ''; shell.style.removeProperty('--sheet-t') }
  }, [panelRef, onSnap])

  const toggle = () => {
    panelRef.current?.closest('.app-shell')?.style.removeProperty('--sheet-t')
    onSnap(snap === 'peek' ? 'full' : 'peek')
  }
  return (
    <div ref={grip} className="sheet-handle" onClick={toggle}
      role="button" aria-label={snap === 'full' ? t('Show more of the globe') : t('Expand the panel')}>
      <span />
    </div>
  )
}

/** Sheet state for the game panel: resets to "peek" whenever a new game opens. */
export function useSheet(resetKey) {
  const [snap, setSnap] = useState('peek')
  useEffect(() => { setSnap('peek') }, [resetKey])
  const onFocusIn = useCallback(() => { setSnap(s => (s === 'mini' ? 'peek' : s)) }, [])
  return { snap, setSnap, onFocusIn }
}
