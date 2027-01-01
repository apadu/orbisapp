import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { lang } from '../../i18n'

/**
 * Class mode's connections. Nothing about a pupil is saved anywhere on our side:
 *   · the class channel carries the questions; pupils are on it only as a random id
 *   · every pupil also has a channel of their own with the teacher, and only there do their
 *     first name and answers travel — so the others never receive them
 *   · the teacher's tab keeps names and answers in memory (and in sessionStorage, to survive a
 *     reload) until the class is closed
 * Supabase Realtime passes the messages on and doesn't store them.
 */
export const MAX_PUPILS = 40
const topic = (code, id) => `geofeverr-class-${code}${id ? `-${id}` : ''}`
const store = {
  get: (k) => { try { return JSON.parse(sessionStorage.getItem(k)) } catch { return null } },
  set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } },
  del: (k) => { try { sessionStorage.removeItem(k) } catch { /* private mode */ } },
}
export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 16)

// ── The teacher's side ──────────────────────────────────────────────────────
const TEACHER = 'class-teacher'
export const openClass = () => store.get(TEACHER)?.code ?? null        // a class left open in this tab

export function useTeacher(code) {
  const saved = useRef(store.get(TEACHER)?.code === code ? store.get(TEACHER) : null)
  const [status, setStatus] = useState('connecting')
  const [g, setG] = useState(() => saved.current?.g ?? { phase: 'lobby' })          // what the class sees
  const [pupils, setPupils] = useState(() => saved.current?.pupils ?? {})            // { id: { name, answers: { [i]: keys } } }
  const [online, setOnline] = useState([])
  const [deadline, setDeadline] = useState(0)
  const main = useRef(null), own = useRef({}), out = useRef(new Set(saved.current?.out ?? []))
  const gRef = useRef(g), pupilsRef = useRef(pupils), until = useRef(saved.current?.until ?? 0)

  const keep = useCallback(() => store.set(TEACHER, { code, g: gRef.current, pupils: pupilsRef.current, out: [...out.current], until: until.current }), [code])
  const message = () => ({ g: { ...gRef.current, lang }, left: until.current ? Math.max(0, until.current - Date.now()) : null })
  const tell = (id, event, payload = {}) => own.current[id]?.send({ type: 'broadcast', event, payload })

  /** Show the class something new. secs: start the clock (0 = no clock) */
  const publish = useCallback((next, secs) => {
    if (secs != null) until.current = secs ? Date.now() + secs * 1000 : 0
    gRef.current = next
    setG(next); setDeadline(until.current); keep()
    main.current?.send({ type: 'broadcast', event: 'state', payload: message() })
  }, [keep])
  const setAll = useCallback((next) => { pupilsRef.current = next; setPupils(next); keep() }, [keep])

  useEffect(() => {
    setDeadline(until.current)
    keep()
    const ch = supabase.channel(topic(code), { config: { presence: { key: 'teacher' } } })
    main.current = ch
    const meet = (id) => {
      const mine = supabase.channel(topic(code, id))
      own.current[id] = mine
      mine.on('broadcast', { event: 'name' }, ({ payload }) => {
        const name = cleanName(payload?.name)
        if (!name) return
        const all = pupilsRef.current
        if (!all[id]) {
          if (out.current.has(id) || Object.keys(all).length >= MAX_PUPILS) { tell(id, 'out', { full: !out.current.has(id) }); return }
          const taken = new Set(Object.values(all).map(p => p.name.toLowerCase()))
          let shown = name
          for (let n = 2; taken.has(shown.toLowerCase()); n++) shown = `${name} ${n}`
          setAll({ ...all, [id]: { name: shown, answers: {} } })
        }
        tell(id, 'state', message())
      })
      mine.on('broadcast', { event: 'answer' }, ({ payload }) => {
        const cur = gRef.current, p = pupilsRef.current[id]
        if (!p || cur.phase !== 'ask' || payload?.i !== cur.i || !Array.isArray(payload.keys)) return
        const keys = payload.keys.slice(0, 5).map(k => String(k).slice(0, 60))
        setAll({ ...pupilsRef.current, [id]: { ...p, answers: { ...p.answers, [cur.i]: keys } } })
        tell(id, 'got', { i: cur.i, keys })
      })
      mine.subscribe(s => { if (s === 'SUBSCRIBED') tell(id, 'hi') })
    }
    ch.on('presence', { event: 'sync' }, () => {
      const ids = Object.keys(ch.presenceState()).filter(id => /^[a-z0-9]{10}$/.test(id))
      setOnline(ids)
      for (const id of ids) if (!own.current[id] && Object.keys(own.current).length < MAX_PUPILS + 20) meet(id)
    })
    ch.subscribe(async s => {
      if (s === 'SUBSCRIBED') {
        await ch.track({ teacher: true })
        setStatus('ready')
        ch.send({ type: 'broadcast', event: 'state', payload: message() })
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') setStatus('error')
    })
    return () => {
      for (const c of Object.values(own.current)) supabase.removeChannel(c)
      own.current = {}
      supabase.removeChannel(ch); main.current = null
    }
  }, [code, keep, setAll])

  const remove = useCallback((id) => {
    out.current.add(id)
    tell(id, 'out')
    const { [id]: _gone, ...rest } = pupilsRef.current
    setAll(rest)
  }, [setAll])
  /** A new set of questions: the old answers go */
  const clearAnswers = useCallback(() => setAll(Object.fromEntries(Object.entries(pupilsRef.current).map(([id, p]) => [id, { ...p, answers: {} }]))), [setAll])
  /** The end: everybody is told, and the names and answers are gone */
  const close = useCallback(async () => {
    try { await main.current?.send({ type: 'broadcast', event: 'end', payload: {} }) } catch { /* offline: they'll see the teacher is gone */ }
    store.del(TEACHER)
  }, [])

  return { status, g, pupils, online, deadline, publish, remove, clearAnswers, close }
}

// ── A pupil's side ──────────────────────────────────────────────────────────
const PUPIL = 'class-pupil'
export const savedPupil = (code) => { const p = store.get(PUPIL); return p?.code === code ? p.name : '' }
export const forgetPupil = () => store.del(PUPIL)
function pupilId(code, name) {
  const p = store.get(PUPIL)
  const id = p?.code === code && p.id ? p.id : [...crypto.getRandomValues(new Uint8Array(10))].map(b => (b % 36).toString(36)).join('')
  store.set(PUPIL, { code, name, id })
  return id
}

export function usePupil(code, name) {
  const [me] = useState(() => pupilId(code, name))
  const [status, setStatus] = useState('connecting')     // connecting · none (no such class) · ready · out · full · ended · error
  const [teacher, setTeacher] = useState(true)
  const [g, setG] = useState(null)
  const [deadline, setDeadline] = useState(0)
  const [sent, setSent] = useState(null)                 // { i, keys, got }
  const mine = useRef(null), sentRef = useRef(null)

  useEffect(() => {
    let over = false, joined = false
    const stop = (s) => { if (over) return; over = true; setStatus(s); if (s !== 'none') forgetPupil() }
    const onState = ({ payload }) => {
      if (over || !payload?.g) return
      joined = true
      setG(payload.g); setDeadline(payload.left == null ? 0 : Date.now() + payload.left)
      setStatus('ready')
    }
    const own = supabase.channel(topic(code, me)), ch = supabase.channel(topic(code), { config: { presence: { key: me } } })
    mine.current = own
    const sayName = () => own.send({ type: 'broadcast', event: 'name', payload: { name } })
    own.on('broadcast', { event: 'hi' }, sayName)
      .on('broadcast', { event: 'state' }, onState)
      .on('broadcast', { event: 'got' }, ({ payload }) => {
        if (sentRef.current?.i === payload?.i && String(sentRef.current.keys) === String(payload.keys)) { sentRef.current = { ...sentRef.current, got: true }; setSent(sentRef.current) }
      })
      .on('broadcast', { event: 'out' }, ({ payload }) => stop(payload?.full ? 'full' : 'out'))
      .subscribe(s => { if (s === 'SUBSCRIBED') sayName() })       // also after the connection was lost for a while
    ch.on('broadcast', { event: 'state' }, e => { if (joined) onState(e) })
      .on('broadcast', { event: 'end' }, () => stop('ended'))
      .on('presence', { event: 'sync' }, () => setTeacher('teacher' in ch.presenceState()))
      .subscribe(s => {
        if (s === 'SUBSCRIBED') ch.track({ pupil: true })
        else if ((s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') && !joined) setStatus('error')
      })
    const wait = setTimeout(() => { if (!joined) stop('none') }, 12_000)
    return () => { clearTimeout(wait); supabase.removeChannel(own); supabase.removeChannel(ch); mine.current = null }
  }, [code, me, name])

  const answer = useCallback((i, keys, text) => {
    sentRef.current = { i, keys, text, got: false }
    setSent(sentRef.current)
    mine.current?.send({ type: 'broadcast', event: 'answer', payload: { i, keys } })
  }, [])
  // not confirmed yet? again, until the teacher's tab has it
  useEffect(() => {
    if (!sent || sent.got || g?.phase !== 'ask' || g.i !== sent.i) return
    const id = setInterval(() => mine.current?.send({ type: 'broadcast', event: 'answer', payload: { i: sent.i, keys: sent.keys } }), 2500)
    return () => clearInterval(id)
  }, [sent, g])

  return { me, status, teacher, g, deadline, sent, answer }
}

export function useLeft(deadline) {
  const [left, setLeft] = useState(null)
  useEffect(() => {
    if (!deadline) { setLeft(null); return }
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [deadline])
  return left
}
