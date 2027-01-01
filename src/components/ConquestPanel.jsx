import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { geoArea, geoCentroid } from 'd3-geo'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import GameHeader from './GameHeader'
import { resolveAlias, localName } from '../utils/aliases'
import { startSession, finishGame } from '../utils/results'
import { useGameHud } from '../utils/hudStore'
import { shareImage } from '../utils/shareCard'
import { openShare } from '../utils/shareStore'
import { useReactions } from '../utils/useReactions'
import { ReactionBar, ReactionBubble } from './Reactions'
import { t, locale } from '../i18n'
import MatchEnd from './MatchEnd'
import { conquestMoments } from '../utils/moments'

/**
 * World Conquest: 2–6 players on the same globe. Name a country to claim it in your colour;
 * a country already taken can't be taken again. When the clock runs out, the most countries
 * (or the largest area, if the host picks that) wins.
 *
 * Networking, as in "Don't Say What I Say": one Supabase Realtime channel per room (broadcast +
 * presence, no tables). The first player in is the host: it runs the clock, accepts the claims in
 * the order they arrive and broadcasts the whole state; if it leaves, the next player takes over.
 */

const MODE = 'conquest'
const MAX_PLAYERS = 6
const COLORS = ['#E8452A', '#8E44EC', '#F5C518', '#1FB5A6', '#E84393', '#3D5AFE']
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
const EARTH_KM2 = 6371 * 6371

function myId() {
  try {
    let id = sessionStorage.getItem('conquest-id')
    if (!id) { id = Math.random().toString(36).slice(2, 10); sessionStorage.setItem('conquest-id', id) }
    return id
  } catch { return Math.random().toString(36).slice(2, 10) }
}
const savedName = () => { try { return localStorage.getItem('duel-name') ?? '' } catch { return '' } }
const roomFromUrl = () => (new URLSearchParams(window.location.search).get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)
function setRoomInUrl(code) {
  const u = new URL(window.location.href)
  if (code) u.searchParams.set('room', code); else u.searchParams.delete('room')
  window.history.replaceState(window.history.state, '', u)
}

const DEFAULT_SETTINGS = { minutes: 3, by: 'countries' }
const lobbyState = (settings = DEFAULT_SETTINGS) => ({ phase: 'lobby', settings, players: {}, order: [], claims: {}, feed: [], winner: null })

/** Countries and area per player */
function tally(g, areaOf) {
  const out = Object.fromEntries(g.order.map(id => [id, { n: 0, km2: 0 }]))
  for (const [name, id] of Object.entries(g.claims)) {
    if (!out[id]) continue
    out[id].n += 1
    out[id].km2 += areaOf[name] ?? 0
  }
  return out
}
function pickWinner(g, areaOf) {
  const s = tally(g, areaOf)
  // the chosen measure first, the other one breaks a tie
  const key = (id) => (g.settings.by === 'area' ? [s[id].km2, s[id].n] : [s[id].n, s[id].km2])
  const cmp = (a, b) => key(b)[0] - key(a)[0] || key(b)[1] - key(a)[1]
  const ranked = [...g.order].sort(cmp)
  if (!ranked.length || key(ranked[0])[0] === 0) return 'draw'
  return ranked.length > 1 && cmp(ranked[0], ranked[1]) === 0 ? 'draw' : ranked[0]
}

// ── The room ────────────────────────────────────────────────────────────────
function useConquestRoom(code, name, names, areaOf, canOpen) {
  const me = useMemo(myId, [])
  const [status, setStatus] = useState('connecting')
  const [present, setPresent] = useState([])
  const [g, setG] = useState(null)
  const [deadline, setDeadline] = useState(0)
  const chRef = useRef(null)
  const gRef = useRef(null); gRef.current = g
  const joinedAt = useRef(Date.now())
  const deadlineRef = useRef(0)
  const hostId = present[0]?.id ?? null
  const isHost = hostId === me
  const isHostRef = useRef(false); isHostRef.current = isHost
  const namesRef = useRef(names); namesRef.current = names

  const send = useCallback((event, payload) => {
    chRef.current?.send({ type: 'broadcast', event, payload: { ...payload, from: me } })
  }, [me])
  const { reactions, onReact, react } = useReactions('conquest', send)

  /** Host: change the state and broadcast it with the time left */
  const publish = useCallback((next) => {
    const cur = gRef.current
    if (next.phase === 'playing' && cur?.phase !== 'playing') deadlineRef.current = Date.now() + next.settings.minutes * 60000
    gRef.current = next
    setG(next)
    setDeadline(deadlineRef.current)
    send('state', { state: next, remaining: Math.max(0, deadlineRef.current - Date.now()) })
  }, [send])

  useEffect(() => {
    if (!supabase || !code) return
    const ch = supabase.channel(`geofeverr-conquest-${code}`, { config: { broadcast: { self: true }, presence: { key: me } } })
    chRef.current = ch
    ch.on('presence', { event: 'sync' }, () => {
      const list = Object.values(ch.presenceState()).map(m => m[0]).filter(m => m && typeof m.id === 'string')
        .map(m => ({ id: m.id.slice(0, 20), name: String(m.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 20) || t('Player'), joinedAt: Number(m.joinedAt) || 0 }))
      list.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1))
      setPresent(list)
    })
    ch.on('broadcast', { event: 'state' }, ({ payload }) => {
      if (payload.from === me || !payload.state?.settings || !Array.isArray(payload.state.order)) return
      gRef.current = payload.state
      setG(payload.state)
      deadlineRef.current = Date.now() + (payload.remaining ?? 0)
      setDeadline(deadlineRef.current)
    })
    ch.on('broadcast', { event: 'react' }, onReact)
    ch.on('broadcast', { event: 'hello' }, ({ payload }) => {
      if (payload.from !== me && isHostRef.current && gRef.current) publish(gRef.current)
    })
    // Host: a claim — first come, first served
    ch.on('broadcast', { event: 'claim' }, ({ payload }) => {
      const cur = gRef.current
      if (!isHostRef.current || !cur || cur.phase !== 'playing' || !cur.players[payload.from]) return
      const country = String(payload.country ?? '')
      if (!namesRef.current.includes(country) || cur.claims[country]) return
      const claims = { ...cur.claims, [country]: payload.from }
      const feed = [{ country, by: payload.from }, ...cur.feed].slice(0, 8)
      let next = { ...cur, claims, feed }
      if (Object.keys(claims).length >= namesRef.current.length) next = { ...next, phase: 'over', winner: pickWinner(next, areaOf) }
      publish(next)
    })
    ch.subscribe(async (s) => {
      if (s === 'SUBSCRIBED') {
        await ch.track({ id: me, name: name || t('Player'), joinedAt: joinedAt.current })
        setStatus('ready')
        ch.send({ type: 'broadcast', event: 'hello', payload: { from: me } })
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') setStatus('error')
    })
    const giveUp = setTimeout(() => setStatus(st => (st === 'connecting' ? 'error' : st)), 15000)
    return () => { clearTimeout(giveUp); supabase.removeChannel(ch); chRef.current = null }
  }, [code, me]) // eslint-disable-line react-hooks/exhaustive-deps

  // A new room: the host opens the lobby
  useEffect(() => {
    if (status !== 'ready' || !isHost) return
    const id = setTimeout(() => {
      if (gRef.current) return
      if (canOpen) publish(lobbyState())
      else setStatus('nohost')        // nobody is in this room: only a signed-in player can open one
    }, present.length === 1 ? 800 : 2500)
    return () => clearTimeout(id)
  }, [status, isHost, present.length, publish, canOpen])

  // Host: the clock
  useEffect(() => {
    if (!isHost || g?.phase !== 'playing') return
    const id = setTimeout(() => {
      const cur = gRef.current
      if (cur?.phase === 'playing') publish({ ...cur, phase: 'over', winner: pickWinner(cur, areaOf) })
    }, Math.max(0, deadlineRef.current - Date.now()) + 200)
    return () => clearTimeout(id)
  }, [g?.phase, isHost, publish, areaOf, deadline])

  return { me, status, present, g, deadline, isHost, publish, send, reactions, react }
}

function useSecondsLeft(deadline, active) {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (!active) return
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [deadline, active])
  return left
}
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const fmtArea = (km2) => (km2 >= 1e6 ? `${(km2 / 1e6).toLocaleString(locale, { maximumFractionDigits: 1 })} M km²` : `${Math.round(km2 / 1000).toLocaleString(locale)}k km²`)

// ── The room UI ─────────────────────────────────────────────────────────────
function Room({ code, name, names, areaOf, features, onGlobe, onLeave, canOpen }) {
  const { me, status, present, g, deadline, isHost, publish, send, reactions, react } = useConquestRoom(code, name, names, areaOf, canOpen)
  const [input, setInput] = useState('')
  const [msg, setMsg] = useState(null)
  const [sharing, setSharing] = useState(false)
  const inputRef = useRef(null)
  const savedRef = useRef(false)
  const left = useSecondsLeft(deadline, g?.phase === 'playing')
  const colorOf = (id) => g?.players[id]?.color ?? '#999'
  const nameOf = (id) => g?.players[id]?.name ?? present.find(p => p.id === id)?.name ?? '?'
  const bubble = (id) => <ReactionBubble key={reactions[id]?.at} r={reactions[id]} />
  const reactBar = <ReactionBar game="conquest" onReact={react} />
  const inMatch = !!g?.players[me]
  const scores = useMemo(() => (g ? tally(g, areaOf) : {}), [g, areaOf])
  const ranking = g ? [...g.order].sort((a, b) => (g.settings.by === 'area' ? scores[b].km2 - scores[a].km2 : scores[b].n - scores[a].n || scores[b].km2 - scores[a].km2)) : []

  // The globe: every claimed country in its owner's colour; my own new claims fly into view
  const lastMine = g?.feed.find(f => f.by === me)?.country
  useEffect(() => {
    if (!g) { onGlobe({}); return }
    const guesses = Object.entries(g.claims).map(([n, id]) => ({ name: n, color: colorOf(id) }))
    const f = lastMine && features.find(x => x.properties.NAME === lastMine)
    const c = f ? geoCentroid(f) : null
    onGlobe({ guesses, flyTo: c ? { lon: c[0], lat: c[1], zoom: 3.1, hold: 4000, _k: lastMine } : null })
  }, [g, lastMine]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onGlobe({}), [onGlobe])

  // Save my result once, at the end
  useEffect(() => {
    if (g?.phase === 'playing') { savedRef.current = false; return }
    if (g?.phase !== 'over' || !inMatch || savedRef.current) return
    savedRef.current = true
    const mine = scores[me] ?? { n: 0 }
    finishGame(MODE, { score: mine.n, correct: mine.n, total: names.length, completed: true, meta: { won: g.winner === me, players: g.order.length, km2: Math.round(mine.km2 ?? 0) } })
  }, [g?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (g?.phase === 'playing') setTimeout(() => inputRef.current?.focus(), 50) }, [g?.phase])

  const start = () => {
    const players = {}
    present.slice(0, MAX_PLAYERS).forEach((p, i) => { players[p.id] = { name: p.name, color: COLORS[i] } })
    startSession(MODE)
    publish({ ...g, phase: 'playing', players, order: Object.keys(players), claims: {}, feed: [], winner: null })
  }
  const toLobby = () => publish(lobbyState(g.settings))
  const setSetting = (k, v) => publish({ ...g, settings: { ...g.settings, [k]: v } })

  const claim = (e) => {
    e.preventDefault()
    const typed = input.trim()
    if (!typed || g?.phase !== 'playing' || !inMatch) return
    const country = resolveAlias(typed, names)
    if (!country) { setMsg({ err: true, text: t('That isn\'t a country we know — check the spelling.') }); return }
    const owner = g.claims[country]
    if (owner) { setMsg({ err: true, text: owner === me ? t('{c} is already yours.', { c: localName(country) }) : t('{c} already belongs to {p}.', { c: localName(country), p: nameOf(owner) }) }); setInput(''); return }
    send('claim', { country })
    setMsg({ pending: country, text: '' })
    setInput('')
  }
  // a claim of mine that someone else got first
  useEffect(() => {
    if (!g) return
    const f = g.feed[0]
    if (f && f.by !== me && msg?.pending === f.country) setMsg({ err: true, text: t('{p} was faster: {c}', { p: nameOf(f.by), c: localName(f.country) }) })
  }, [g?.feed]) // eslint-disable-line react-hooks/exhaustive-deps

  useGameHud(g?.phase === 'playing' && inMatch ? [{ icon: '⏱', text: clock(left) }, { text: `${scores[me]?.n ?? 0}` }] : null)

  const link = `${window.location.origin}/play/conquest?room=${code}`
  const copy = () => openShare({ title: t('Invite friends'), text: t('Join my World Conquest room on GeoFeverr! Code {code}', { code }), url: link, qr: true, code })

  if (status === 'nohost') return (
    <div className="gg cq">
      <GameHeader title={t('World Conquest')} />
      <p className="gg-sub">{t('Room {code} is empty: whoever created it has left, or the code is wrong.', { code })}</p>
      <button className="arc-secondary" onClick={onLeave}>{t('Back')}</button>
    </div>
  )
  if (status === 'error') return (
    <div className="gg cq">
      <GameHeader title={t('World Conquest')} />
      <p className="gg-sub">{t('Couldn\'t connect to the room. Check your connection and try again.')}</p>
      <button className="arc-secondary" onClick={onLeave}>{t('Back')}</button>
    </div>
  )
  if (!g) return <div className="gg cq"><GameHeader title={t('World Conquest')} /><p className="gg-sub">{t('Connecting…')}</p></div>

  const board = (
    <ol className="cq-board">
      {ranking.map(id => (
        <li key={id} className={id === me ? 'me' : ''}>
          <span className="cq-dot" style={{ background: colorOf(id) }} />
          <span className="cq-name">{nameOf(id)}{id === me && <small> · {t('you')}</small>}</span>
          {bubble(id)}
          <span className="cq-num">{scores[id].n}</span>
          <span className="cq-area">{fmtArea(scores[id].km2)}</span>
        </li>
      ))}
    </ol>
  )

  if (g.phase === 'lobby') {
    const players = present.slice(0, MAX_PLAYERS)
    return (
      <div className="gg cq">
        <GameHeader title={t('World Conquest')} />
        <div className="cq-code-box">
          <span className="gg-prompt-label">{t('Room code')}</span>
          <span className="cq-code">{code}</span>
          <button className="arc-secondary" onClick={copy}>{t('Invite friends')}</button>
        </div>
        <ul className="cq-players">
          {players.map((p, i) => (
            <li key={p.id}><span className="cq-dot" style={{ background: COLORS[i] }} />{p.name}{p.id === me && <small> · {t('you')}</small>}{i === 0 && <small> · {t('host')}</small>}{bubble(p.id)}</li>
          ))}
        </ul>
        {present.length >= 2 && reactBar}
        {present.length > MAX_PLAYERS && <p className="gg-sub">{t('The room is full: the first {n} players play.', { n: MAX_PLAYERS })}</p>}
        <div className="cq-settings">
          <div className="cq-setting">
            <span>{t('Time')}</span>
            <div className="cq-seg">{[2, 3, 5].map(m => <button key={m} disabled={!isHost} className={g.settings.minutes === m ? 'on' : ''} onClick={() => setSetting('minutes', m)}>{m} min</button>)}</div>
          </div>
          <div className="cq-setting">
            <span>{t('Winner')}</span>
            <div className="cq-seg">
              <button disabled={!isHost} className={g.settings.by === 'countries' ? 'on' : ''} onClick={() => setSetting('by', 'countries')}>{t('Most countries')}</button>
              <button disabled={!isHost} className={g.settings.by === 'area' ? 'on' : ''} onClick={() => setSetting('by', 'area')}>{t('Largest area')}</button>
            </div>
          </div>
        </div>
        {isHost
          ? <button className="arc-primary" disabled={players.length < 2} onClick={start}>{players.length < 2 ? t('Waiting for a second player…') : t('Start the conquest')}</button>
          : <p className="gg-sub">{t('Waiting for {p} to start…', { p: present[0]?.name ?? '' })}</p>}
        <button className="cq-leave" onClick={onLeave}>{t('Leave the room')}</button>
      </div>
    )
  }

  if (g.phase === 'over') {
    const won = g.winner === me
    const headline = g.winner === 'draw' ? t('It\'s a draw!') : won ? t('You conquered the world!') : t('{p} wins!', { p: nameOf(g.winner) })
    const shareCard = async () => {
      if (sharing) return
      setSharing(true)
      try {
        const { makeConquestCard } = await import('../utils/conquestCard')
        const cardHeadline = g.winner === 'draw' ? t('It\'s a draw!') : t('{p} conquered the world', { p: nameOf(g.winner) })
        const blob = await makeConquestCard({
          features, claims: g.claims, colorOf, areaOf, headline: cardHeadline, minutes: g.settings.minutes, path: '/play/conquest',
          players: ranking.map(id => ({ id, name: nameOf(id), color: colorOf(id), n: scores[id].n, km2: scores[id].km2 })),
        })
        if (blob) await shareImage(blob, { text: `${window.location.origin}/play/conquest`, filename: 'geofeverr-conquest.png', title: t('Share the map') })
      } finally { setSharing(false) }
    }
    return (
      <div className="gg cq">
        <GameHeader title={t('World Conquest')} />
        <MatchEnd as="h3" headline={headline} winner={g.winner === 'draw' ? null : nameOf(g.winner)} moments={conquestMoments(g, localName, areaOf)}>
          <p className="gg-sub">{t('{n} of {total} countries claimed', { n: Object.keys(g.claims).length, total: names.length })}{g.settings.by === 'countries' ? ` · ${t('a tie on countries goes to the larger area')}` : ''}</p>
        </MatchEnd>
        {board}
        {reactBar}
        <button className="arc-secondary cq-share" onClick={shareCard} disabled={sharing}>{sharing ? t('Drawing…') : t('Share the map')}</button>
        {isHost
          ? <button className="arc-primary" onClick={toLobby}>{t('Play again')}</button>
          : <p className="gg-sub">{t('Waiting for {p} to start…', { p: present[0]?.name ?? '' })}</p>}
        <button className="cq-leave" onClick={onLeave}>{t('Leave the room')}</button>
      </div>
    )
  }

  // playing
  return (
    <div className="gg cq">
      <GameHeader title={t('World Conquest')} />
      <div className="gg-head">
        <span className="gg-round">{t('{n} of {total} claimed', { n: Object.keys(g.claims).length, total: names.length })}</span>
        <span className={`gg-score${left <= 20 ? ' cq-low' : ''}`}>{clock(left)}</span>
      </div>
      {inMatch ? (
        <form className="cq-form" onSubmit={claim}>
          <span className="cq-dot cq-dot-big" style={{ background: colorOf(me) }} />
          <input ref={inputRef} className="missing-input" value={input} autoComplete="off" spellCheck={false}
            placeholder={t('Type a country to claim it…')} onChange={e => { setInput(e.target.value); setMsg(null) }} />
        </form>
      ) : <p className="gg-sub">{t('The match started without you: you can watch.')}</p>}
      <div className={`cq-msg${msg?.err ? ' err' : ''}`} role="status">{msg?.text ?? ''}</div>
      {board}
      {reactBar}
      <ul className="cq-feed">
        {g.feed.map(f => (
          <li key={f.country}><span className="cq-dot" style={{ background: colorOf(f.by) }} /><b>{nameOf(f.by)}</b> {t('took')} {localName(f.country)}</li>
        ))}
      </ul>
    </div>
  )
}

// ── Entry: pick a name, create or join a room ───────────────────────────────
export default function ConquestPanel({ gameCountries, onGlobe }) {
  const auth = useAuth()
  const account = auth.user ? (auth.profile?.username ?? '') : ''   // signed in: play under the account's name
  const names = useMemo(() => gameCountries.map(f => f.properties.NAME), [gameCountries])
  const areaOf = useMemo(() => Object.fromEntries(gameCountries.map(f => [f.properties.NAME, geoArea(f) * EARTH_KM2])), [gameCountries])
  const [guestName, setGuestName] = useState(savedName)
  const [code, setCode] = useState(roomFromUrl)
  const [entered, setEntered] = useState(() => !!roomFromUrl() && !!savedName().trim())
  const [joinCode, setJoinCode] = useState('')
  useEffect(() => { try { localStorage.setItem('duel-name', guestName) } catch { /* private mode */ } }, [guestName])
  const name = (account || guestName).trim().slice(0, 20)

  const enter = (c) => { setRoomInUrl(c); setCode(c); setEntered(true) }
  const leave = () => { setRoomInUrl(null); setCode(''); setEntered(false); onGlobe({}) }

  if (!supabase) return <div className="gg cq"><GameHeader title={t('World Conquest')} /><p className="gg-sub">{t('Multiplayer needs an internet connection to the GeoFeverr server.')}</p></div>
  if (!names.length || (auth.user && !auth.profile)) return <div className="gg cq"><GameHeader title={t('World Conquest')} /><p className="gg-sub">{t('Loading…')}</p></div>
  if (code && entered && name) return <Room key={code} code={code} name={name} names={names} areaOf={areaOf} features={gameCountries} onGlobe={onGlobe} onLeave={leave} canOpen={!!account} />

  // who you'll be: the account's name, or (joining as a guest) a name of your choice
  const who = account
    ? <p className="cq-who">{t('You play as')} <b>{account}</b></p>
    : (
      <label className="cq-label">{t('Your name')}
        <input className="missing-input" value={guestName} maxLength={20} onChange={e => setGuestName(e.target.value)} placeholder={t('e.g. Alex')} />
      </label>
    )

  return (
    <div className="gg cq">
      <GameHeader title={t('World Conquest')} />
      <p className="cq-intro">{t('2–6 players, one globe. Name a country to paint it in your colour: whoever names it first keeps it. When the clock runs out, the biggest empire wins.')}</p>
      {code ? (
        <>
          {who}
          <button className="arc-primary" disabled={!name} onClick={() => enter(code)}>{t('Join room {code}', { code })}</button>
        </>
      ) : (
        <>
          <div className="cq-box">
            <span className="cq-box-title">{t('Start a room')}</span>
            {account
              ? <><p className="cq-who">{t('You play as')} <b>{account}</b></p><button className="arc-primary" onClick={() => enter(newCode())}>{t('Create a room')}</button></>
              : <><p className="cq-who">{t('Sign in to create a room. Your friends can join without an account.')}</p><button className="arc-primary" onClick={auth.openAuth}>{t('Sign in')}</button></>}
          </div>
          <div className="cq-box">
            <span className="cq-box-title">{t('Join a friend')}</span>
            {!account && (
              <label className="cq-label">{t('Your name')}
                <input className="missing-input" value={guestName} maxLength={20} onChange={e => setGuestName(e.target.value)} placeholder={t('e.g. Alex')} />
              </label>
            )}
            <form className="cq-join" onSubmit={e => { e.preventDefault(); const c = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length === 5 && name) enter(c) }}>
              <input className="missing-input" value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase().slice(0, 5))} placeholder={t('Room code')} autoCapitalize="characters" aria-label={t('Room code')} />
              <button className="arc-secondary" disabled={joinCode.length !== 5 || !name}>{t('Join')}</button>
            </form>
          </div>
        </>
      )}
      <ul className="cq-rules">
        <li>{t('Each country can be claimed only once, by whoever names it first.')}</li>
        <li>{t('Everyone plays at the same time: no turns, just type fast.')}</li>
        <li>{t('The host picks the time (2, 3 or 5 minutes) and how the winner is decided.')}</li>
      </ul>
    </div>
  )
}
