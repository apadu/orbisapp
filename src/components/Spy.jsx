import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { startSession, finishGame } from '../utils/results'
import { showWrong } from '../utils/answerFx'
import { localName, resolveAlias, findClosestMatch, countryAnswers } from '../utils/aliases'
import { localFlagSrc } from '../utils/flags'
import { openShare } from '../utils/shareStore'
import { partyKey, partyRpc, newMatchId } from '../utils/party'
import { useReactions } from '../utils/useReactions'
import { ReactionBar, ReactionBubble } from './Reactions'
import { t } from '../i18n'
import MatchEnd from './MatchEnd'
import { spyMoments } from '../utils/moments'

/**
 * The Spy: 3–8 players. Every round everyone gets the same secret country — except one player,
 * the spy, who doesn't know it. Taking turns, each player writes a short clue about the country
 * (subtle enough not to give it away to the spy). Then everyone votes for who they think the spy is.
 *   · the spy isn't caught (or the vote is a tie)          → spy +3
 *   · the spy is caught, but then guesses the country      → spy +2, those who voted for the spy +1
 *   · the spy is caught and doesn't guess it               → every agent +1, +1 more for voting the spy
 * The spy changes every round, so everyone gets a turn.
 *
 * The secrets (who the spy is, the country, the votes) are kept by the server — supabase/party.sql —
 * so they can't be read in the browser. The rest travels over one Supabase Realtime channel per
 * room (broadcast + presence); the first player in is the host and keeps the pace.
 */

const COUNTRIES = [
  ['Argentina', 'ar'], ['Australia', 'au'], ['Austria', 'at'], ['Belgium', 'be'], ['Brazil', 'br'],
  ['Bulgaria', 'bg'], ['Canada', 'ca'], ['Chile', 'cl'], ['China', 'cn'], ['Colombia', 'co'],
  ['Croatia', 'hr'], ['Cuba', 'cu'], ['Czech Republic', 'cz'], ['Denmark', 'dk'], ['Egypt', 'eg'],
  ['Ethiopia', 'et'], ['Finland', 'fi'], ['France', 'fr'], ['Germany', 'de'], ['Greece', 'gr'],
  ['Hungary', 'hu'], ['Iceland', 'is'], ['India', 'in'], ['Indonesia', 'id'], ['Iran', 'ir'],
  ['Iraq', 'iq'], ['Ireland', 'ie'], ['Israel', 'il'], ['Italy', 'it'], ['Jamaica', 'jm'],
  ['Japan', 'jp'], ['Kenya', 'ke'], ['Mexico', 'mx'], ['Mongolia', 'mn'], ['Morocco', 'ma'],
  ['Nepal', 'np'], ['Netherlands', 'nl'], ['New Zealand', 'nz'], ['Nigeria', 'ng'], ['Norway', 'no'],
  ['Pakistan', 'pk'], ['Peru', 'pe'], ['Philippines', 'ph'], ['Poland', 'pl'], ['Portugal', 'pt'],
  ['Romania', 'ro'], ['Russia', 'ru'], ['Saudi Arabia', 'sa'], ['Serbia', 'rs'], ['South Africa', 'za'],
  ['South Korea', 'kr'], ['North Korea', 'kp'], ['Spain', 'es'], ['Sweden', 'se'], ['Switzerland', 'ch'],
  ['Thailand', 'th'], ['Turkey', 'tr'], ['Ukraine', 'ua'], ['United Kingdom', 'gb'], ['United States of America', 'us'],
  ['Vietnam', 'vn'], ['Venezuela', 've'], ['Madagascar', 'mg'], ['Senegal', 'sn'], ['Ghana', 'gh'],
  ['Tanzania', 'tz'], ['Algeria', 'dz'], ['Tunisia', 'tn'], ['Kazakhstan', 'kz'], ['Malaysia', 'my'],
  ['Singapore', 'sg'], ['Sri Lanka', 'lk'], ['Bangladesh', 'bd'], ['Afghanistan', 'af'], ['Syria', 'sy'],
  ['Lebanon', 'lb'], ['Jordan', 'jo'], ['United Arab Emirates', 'ae'], ['Qatar', 'qa'], ['Bolivia', 'bo'],
  ['Ecuador', 'ec'], ['Uruguay', 'uy'], ['Paraguay', 'py'], ['Panama', 'pa'], ['Costa Rica', 'cr'],
  ['Guatemala', 'gt'], ['Haiti', 'ht'], ['Dominican Republic', 'do'], ['Estonia', 'ee'], ['Latvia', 'lv'],
  ['Lithuania', 'lt'], ['Slovakia', 'sk'], ['Slovenia', 'si'], ['Belarus', 'by'], ['Moldova', 'md'],
  ['Georgia', 'ge'], ['Armenia', 'am'], ['Albania', 'al'], ['Cyprus', 'cy'], ['Malta', 'mt'],
  ['Luxembourg', 'lu'], ['Monaco', 'mc'], ['Vatican', 'va'], ['Bhutan', 'bt'], ['Maldives', 'mv'],
  ['Fiji', 'fj'], ['Papua New Guinea', 'pg'], ['Cambodia', 'kh'], ['Laos', 'la'], ['Myanmar', 'mm'],
  ['Uzbekistan', 'uz'], ['Libya', 'ly'], ['Sudan', 'sd'], ['Cameroon', 'cm'], ['Angola', 'ao'],
  ['Mozambique', 'mz'], ['Zimbabwe', 'zw'], ['Namibia', 'na'], ['Botswana', 'bw'], ['Uganda', 'ug'],
  ['Rwanda', 'rw'], ['Mali', 'ml'], ['Somalia', 'so'],
]
const NAMES = COUNTRIES.map(c => c[0])
const FLAG = Object.fromEntries(COUNTRIES)

const MODE = 'spy'
const MIN_PLAYERS = 3
const MAX_PLAYERS = 8
const CLUE_S = 35, VOTE_S = 30, GUESS_S = 25, REVEAL_S = 15
const COLORS = ['#E8452A', '#8E44EC', '#E0A800', '#1FB5A6', '#E84393', '#3D5AFE', '#2E7D57', '#8C5A2B']
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')

function myId() {
  try {
    let id = sessionStorage.getItem('spy-id')
    if (!id) { id = Math.random().toString(36).slice(2, 10); sessionStorage.setItem('spy-id', id) }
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
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** Does a clue give the country's name away? (any accepted spelling, in the clue-giver's language or English) */
function namesCountry(clue, country) {
  const c = plain(clue)
  return [country, ...countryAnswers(country)].some(n => { const k = plain(n); return k.length >= 3 && c.includes(k) })
}

const DEFAULT_SETTINGS = { rounds: 5, laps: 2 }
const lobbyState = (settings = DEFAULT_SETTINGS) => ({ phase: 'lobby', settings, players: {}, order: [], round: 0, match: null, turns: [], turn: 0, clues: [], voted: {}, accused: null, reveal: null, winner: null, log: [] })
const SECONDS = { clues: CLUE_S, voting: VOTE_S, guess: GUESS_S, reveal: REVEAL_S }
const roomKey = (code, match) => `spy:${code}:${match}`

// ── The room ────────────────────────────────────────────────────────────────
// Who the spy is and the secret country are kept by the server (supabase/party.sql): each player
// asks it for their own card, and the server only tells everyone once the round is over.
function useSpyRoom(code, name, canOpen) {
  const me = useMemo(myId, [])
  const key = useMemo(partyKey, [])
  const [status, setStatus] = useState('connecting')
  const [present, setPresent] = useState([])
  const [g, setG] = useState(null)
  const [deadline, setDeadline] = useState(0)
  const chRef = useRef(null)
  const gRef = useRef(null); gRef.current = g
  const joinedAt = useRef(Date.now())
  const deadlineRef = useRef(0)
  const busy = useRef(false)
  const hostId = present[0]?.id ?? null
  const isHost = hostId === me
  const isHostRef = useRef(false); isHostRef.current = isHost
  const presentRef = useRef([]); presentRef.current = present

  const send = useCallback((event, payload) => {
    chRef.current?.send({ type: 'broadcast', event, payload: { ...payload, from: me } })
  }, [me])
  const { reactions, onReact, react } = useReactions('spy', send)

  /** Host: change the state and broadcast it with the time left in the current step */
  const publish = useCallback((next) => {
    const cur = gRef.current
    if (SECONDS[next.phase] && (cur?.phase !== next.phase || cur?.round !== next.round || cur?.turn !== next.turn)) deadlineRef.current = Date.now() + SECONDS[next.phase] * 1000
    gRef.current = next
    setG(next)
    setDeadline(deadlineRef.current)
    send('state', { state: next, remaining: Math.max(0, deadlineRef.current - Date.now()) })
  }, [send])

  const here = (id) => presentRef.current.some(p => p.id === id)
  const active = (cur) => cur.order.filter(here)

  // ── Host steps (each asks the server, which decides whether it's allowed yet) ──
  const startRound = useCallback(async (cur, round) => {
    const players = active(cur).length >= MIN_PLAYERS ? active(cur) : cur.order
    const fewest = Math.min(...players.map(id => cur.players[id].spyCount ?? 0))
    const candidates = players.filter(id => (cur.players[id].spyCount ?? 0) === fewest)
    await partyRpc('spy_start', { p_room: roomKey(code, cur.match), p_round: round, p_pid: me, p_key: key, p_players: players, p_candidates: candidates })
    const start = Math.floor(Math.random() * players.length)
    const lap = [...players.slice(start), ...players.slice(0, start)]
    const turns = Array.from({ length: cur.settings.laps }, () => lap).flat()
    publish({ ...cur, phase: 'clues', round, turns, turn: 0, clues: [], voted: {}, accused: null, reveal: null })
  }, [code, me, key, publish]) // eslint-disable-line react-hooks/exhaustive-deps
  const toReveal = useCallback(async (cur) => {
    const rev = await partyRpc('spy_reveal', { p_room: roomKey(code, cur.match), p_round: cur.round })
    if (!rev) return false
    const players = structuredClone(cur.players)
    for (const id of cur.order) players[id].score += rev.gains?.[id] ?? 0
    if (players[rev.spy]) players[rev.spy].spyCount = (players[rev.spy].spyCount ?? 0) + 1
    publish({ ...cur, phase: 'reveal', players, accused: rev.accused, reveal: rev, log: [...(cur.log ?? []), { spy: rev.spy, outcome: rev.outcome, country: rev.country, votes: rev.votes ?? {} }] })
    return true
  }, [code, publish])
  const openVotes = useCallback(async (cur) => {
    if (!await partyRpc('spy_open_votes', { p_room: roomKey(code, cur.match), p_round: cur.round, p_seconds: VOTE_S })) return false
    publish({ ...cur, phase: 'voting', voted: {} })
    return true
  }, [code, publish])
  const closeVotes = useCallback(async (cur) => {
    const r = await partyRpc('spy_close_votes', { p_room: roomKey(code, cur.match), p_round: cur.round, p_guess_seconds: GUESS_S })
    if (!r) return false
    if (r.phase === 'guess') { publish({ ...cur, phase: 'guess', accused: r.accused }); return true }
    return toReveal(cur)
  }, [code, publish, toReveal])
  const endGuess = useCallback(async (cur) => {
    await partyRpc('spy_end_guess', { p_room: roomKey(code, cur.match), p_round: cur.round })
    return toReveal(cur)
  }, [code, toReveal])
  const afterReveal = useCallback(async (cur) => {
    if (cur.round < cur.settings.rounds) return startRound(cur, cur.round + 1)
    const ranked = [...cur.order].sort((a, b) => cur.players[b].score - cur.players[a].score)
    const top = ranked[0]
    const winner = !top ? 'draw' : ranked.length > 1 && cur.players[ranked[1]].score === cur.players[top].score ? 'draw' : top
    publish({ ...cur, phase: 'over', winner })
  }, [startRound, publish])

  /** Host: run one step at a time; a step the server isn't ready for is tried again shortly */
  const step = useCallback(async (fn, retry = 0) => {
    if (busy.current) return
    busy.current = true
    let done = false
    try { done = (await fn(gRef.current)) !== false } catch { done = false } finally { busy.current = false }
    if (!done && retry > 0) setTimeout(() => step(fn, retry - 1), 1200)
  }, [])

  /** Host: the next clue turn (skipping anyone who left), or the vote after the last clue */
  const nextTurn = useCallback((cur, from) => {
    let i = from
    while (i < cur.turns.length && !here(cur.turns[i])) i++
    if (i >= cur.turns.length) { const done = { ...cur, turn: i }; gRef.current = done; step(openVotes, 3); return }
    publish({ ...cur, turn: i })
  }, [publish, step, openVotes])  
  const maybeClose = useCallback((cur) => {
    if (cur.phase === 'voting' && active(cur).every(id => cur.voted[id])) step(closeVotes, 2)
  }, [step, closeVotes]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!supabase || !code) return
    let ch = null, dead = false
    const giveUp = setTimeout(() => setStatus(st => (st === 'connecting' ? 'error' : st)), 15000)
    ;(async () => {
      // the player's key is registered before anyone can see the player in the room
      try { if (!await partyRpc('party_join', { p_room: `spy:${code}`, p_pid: me, p_key: key })) { setStatus('error'); return } } catch { setStatus('error'); return }
      if (dead) return
      ch = supabase.channel(`geofeverr-spy-${code}`, { config: { broadcast: { self: true }, presence: { key: me } } })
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
      // Host: a clue (public), from the player whose turn it is
      ch.on('broadcast', { event: 'clue' }, ({ payload }) => {
        const cur = gRef.current
        if (!isHostRef.current || !cur || cur.phase !== 'clues' || payload.round !== cur.round || payload.turn !== cur.turn || cur.turns[cur.turn] !== payload.from) return
        const text = String(payload.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 30)
        if (!text) return
        nextTurn({ ...cur, clues: [...cur.clues, { by: payload.from, text }] }, cur.turn + 1)
      })
      // Host: someone voted, or the caught spy guessed (the server has the vote and the guess)
      ch.on('broadcast', { event: 'done' }, ({ payload }) => {
        const cur = gRef.current
        if (!isHostRef.current || !cur || payload.round !== cur.round || !cur.players[payload.from]) return
        if (payload.what === 'vote' && cur.phase === 'voting' && !cur.voted[payload.from]) {
          const next = { ...cur, voted: { ...cur.voted, [payload.from]: true } }
          publish(next)
          maybeClose(next)
        } else if (payload.what === 'guess' && cur.phase === 'guess') step(toReveal, 3)
      })
      ch.subscribe(async (s) => {
        if (s === 'SUBSCRIBED') {
          await ch.track({ id: me, name: name || t('Player'), joinedAt: joinedAt.current })
          setStatus('ready')
          ch.send({ type: 'broadcast', event: 'hello', payload: { from: me } })
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') setStatus('error')
      })
    })()
    return () => { dead = true; clearTimeout(giveUp); if (ch) supabase.removeChannel(ch); chRef.current = null }
  }, [code, me]) // eslint-disable-line react-hooks/exhaustive-deps

  // A new room: the host opens the lobby (only a signed-in player can open one)
  useEffect(() => {
    if (status !== 'ready' || !isHost) return
    const id = setTimeout(() => {
      if (gRef.current) return
      if (canOpen) publish(lobbyState())
      else setStatus('nohost')
    }, present.length === 1 ? 800 : 2500)
    return () => clearTimeout(id)
  }, [status, isHost, present.length, publish, canOpen])

  // Host: somebody left — skip their turn, don't wait for their vote
  useEffect(() => {
    const cur = gRef.current
    if (!isHost || !cur) return
    if (cur.phase === 'clues' && cur.turn < cur.turns.length && !here(cur.turns[cur.turn])) nextTurn(cur, cur.turn)
    else if (cur.phase === 'voting') maybeClose(cur)
  }, [present, isHost, nextTurn, maybeClose])  

  // Host: the clock of each step
  useEffect(() => {
    if (!isHost || !g || !SECONDS[g.phase]) return
    const id = setTimeout(() => {
      const cur = gRef.current
      if (!cur || cur.round !== g.round || cur.phase !== g.phase || cur.turn !== g.turn) return
      if (cur.phase === 'clues') nextTurn({ ...cur, clues: [...cur.clues, { by: cur.turns[cur.turn], text: '' }] }, cur.turn + 1)
      else if (cur.phase === 'voting') step(closeVotes, 5)
      else if (cur.phase === 'guess') step(endGuess, 5)
      else if (cur.phase === 'reveal') step(afterReveal, 2)
    }, Math.max(0, deadlineRef.current - Date.now()) + 600)
    return () => clearTimeout(id)
  }, [g?.phase, g?.round, g?.turn, isHost, deadline]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => step(async (cur) => {
    const players = {}
    presentRef.current.slice(0, MAX_PLAYERS).forEach((p, i) => { players[p.id] = { name: p.name, color: COLORS[i], score: 0, spyCount: 0 } })
    startSession(MODE)
    await startRound({ ...lobbyState(cur.settings), players, order: Object.keys(players), match: newMatchId() }, 1)
  })
  const next = () => step(afterReveal)
  return { me, key, status, present, g, deadline, isHost, hostId, publish, send, start, next, reactions, react }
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

// ── The room UI ─────────────────────────────────────────────────────────────
function Room({ code, name, onLeave, canOpen }) {
  const { me, key, status, present, g, deadline, isHost, hostId, publish, send, start, next, reactions, react } = useSpyRoom(code, name, canOpen)
  const [card, setCard] = useState(null)          // { round, spy } or { round, country }, from the server
  const [sending, setSending] = useState(false)
  const [input, setInput] = useState('')
  const [err, setErr] = useState('')
  const [shown, setShown] = useState(false)       // the secret card is hidden until tapped (others may see your screen)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const inputRef = useRef(null)
  const savedRef = useRef(false)
  const left = useSecondsLeft(deadline, !!g && !!SECONDS[g.phase])
  const inMatch = !!g?.players[me]
  const nameOf = (id) => g?.players[id]?.name ?? present.find(p => p.id === id)?.name ?? '?'
  const colorOf = (id) => g?.players[id]?.color ?? '#999'
  const bubble = (id) => <ReactionBubble key={reactions[id]?.at} r={reactions[id]} />
  const reactBar = <ReactionBar game="spy" onReact={react} />
  const midMatch = inMatch && g.phase !== 'lobby' && g.phase !== 'over'
  const room = g?.match ? roomKey(code, g.match) : null
  const myCard = card?.round === g?.round ? card : null
  const amSpy = !!myCard?.spy
  const rev = g?.reveal

  // my card for this round: only the server knows who the spy is
  useEffect(() => {
    if (!room || !g?.round || !g.players[me] || g.phase === 'lobby' || g.phase === 'over') return
    let live = true
    const ask = (n) => partyRpc('spy_card', { p_room: room, p_round: g.round, p_pid: me, p_key: key })
      .then(c => { if (!live) return; if (c) setCard({ round: g.round, ...c }); else if (n > 0) setTimeout(() => ask(n - 1), 800) })
      .catch(() => { if (live && n > 0) setTimeout(() => ask(n - 1), 800) })
    ask(4)
    return () => { live = false }
  }, [room, g?.round]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setShown(false) }, [g?.round])
  useEffect(() => { setInput(''); setErr('') }, [g?.phase, g?.round, g?.turn])
  useEffect(() => { if (err) showWrong(inputRef.current) }, [err])
  const myTurn = g?.phase === 'clues' && g.turns[g.turn] === me
  useEffect(() => { if (myTurn || (g?.phase === 'guess' && amSpy)) setTimeout(() => inputRef.current?.focus(), 50) }, [myTurn, g?.phase, amSpy])
  // the result is saved once, at the end of the match
  useEffect(() => {
    if (!g || !inMatch) return
    if (g.phase !== 'over') { savedRef.current = false; return }
    if (savedRef.current) return
    savedRef.current = true
    finishGame(MODE, { completed: true, score: g.players[me].score, total: g.settings.rounds, meta: { won: g.winner === me, draw: g.winner === 'draw', players: g.order.length } })
  }, [g?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const link = `${window.location.origin}/quiz/spy?room=${code}`
  const invite = () => openShare({ title: t('Invite friends'), text: t('Join my room in The Spy on GeoFeverr! Code {code}', { code }), url: link, qr: true, code })
  const leave = () => {
    if (midMatch) finishGame(MODE, { completed: false })
    onLeave()
  }

  if (status === 'error') return (
    <div className="duel-card duel-center">
      <p>{t('Could not connect to the room. Check your connection and try again.')}</p>
      <button className="duel-btn" onClick={onLeave}>{t('Back')}</button>
    </div>
  )
  if (status === 'nohost') return (
    <div className="duel-card duel-center">
      <p>{t('Room {code} is empty: whoever created it has left, or the code is wrong.', { code })}</p>
      <button className="duel-btn" onClick={onLeave}>{t('Back')}</button>
    </div>
  )
  if (status === 'connecting' || !g) return <div className="duel-card duel-center"><p>{t('Connecting…')}</p></div>

  const header = (
    <div className="duel-room-head">
      <div>
        <span className="duel-label">{t('Room')}</span>
        <span className="duel-code">{code}</span>
      </div>
      <button className="duel-btn ghost" onClick={invite}>{t('Invite friends')}</button>
      {confirmLeave
        ? <span className="duel-confirm">{t('Leave the match?')} <button className="duel-btn ghost danger" onClick={leave}>{t('Leave')}</button> <button className="duel-btn ghost" onClick={() => setConfirmLeave(false)}>{t('Stay')}</button></span>
        : <button className="duel-btn ghost" onClick={() => (midMatch ? setConfirmLeave(true) : leave())}>{t('Leave')}</button>}
    </div>
  )

  // ── Lobby ──
  if (g.phase === 'lobby') {
    const set = (k, v) => publish({ ...g, settings: { ...g.settings, [k]: v } })
    return (
      <div className="duel spy">
        {header}
        <div className="duel-card">
          <h2>{t('Players')} <small>{present.length} / {MAX_PLAYERS}</small></h2>
          <ul className="duel-players">
            {present.map(p => (
              <li key={p.id}><span className="duel-dot" />{p.name}{p.id === me && <em> · {t('you')}</em>}{bubble(p.id)}{p.id === hostId && <span className="duel-host">{t('host')}</span>}</li>
            ))}
          </ul>
          {present.length >= 2 && reactBar}
          {present.length < MIN_PLAYERS && <p className="duel-hint">{t('Send the link to your friends: The Spy needs at least 3 players.')}</p>}
        </div>
        <div className="duel-card">
          <h2>{t('Settings')}</h2>
          {isHost ? (
            <div className="duel-settings">
              <div className="duel-row">
                <label>{t('Rounds')}
                  <select value={g.settings.rounds} onChange={e => set('rounds', +e.target.value)}>{[3, 5, 8].map(n => <option key={n} value={n}>{n}</option>)}</select>
                </label>
                <label>{t('Clues per player')}
                  <select value={g.settings.laps} onChange={e => set('laps', +e.target.value)}>{[1, 2, 3].map(n => <option key={n} value={n}>{n}</option>)}</select>
                </label>
              </div>
              <button className="duel-btn primary" disabled={present.length < MIN_PLAYERS} onClick={start}>{t('Start the match')}</button>
            </div>
          ) : (
            <p className="duel-settings-ro">
              <b>{t('{n} rounds', { n: g.settings.rounds })} · {t('{n} clues per player', { n: g.settings.laps })}</b><br />
              <span className="duel-hint">{t('Waiting for {name} to start the match…', { name: present[0]?.name ?? '' })}</span>
            </p>
          )}
        </div>
        <Rules />
      </div>
    )
  }

  // ── The match ──
  const secret = inMatch && g.phase !== 'over' && g.phase !== 'reveal' && (
    <button type="button" className={`spy-card${shown ? ' open' : ''}${amSpy ? ' is-spy' : ''}`} onClick={() => setShown(s => !s)} aria-pressed={shown}>
      {!shown ? (
        <span className="spy-card-hidden"><span className="hp2-mono">{t('Your secret card')}</span><b>{t('Tap to look')}</b><small>{t('Make sure nobody else sees your screen.')}</small></span>
      ) : amSpy ? (
        <span className="spy-card-body"><span className="hp2-mono">{t('Your role')}</span><b>{t('You are the spy')}</b><small>{t('You don\'t know the country. Listen to the clues, blend in, and work out which country it is.')}</small></span>
      ) : (
        <span className="spy-card-body">
          {myCard?.country && <img className="spy-flag" src={localFlagSrc(FLAG[myCard.country])} alt="" />}
          <span className="hp2-mono">{t('The secret country')}</span><b>{myCard?.country ? localName(myCard.country) : t('Connecting…')}</b>
          <small>{t('Give clues that prove you know it, without giving it away to the spy.')}</small>
        </span>
      )}
      {shown && <span className="spy-card-hide">{t('Tap to hide')}</span>}
    </button>
  )

  const cluesBy = (id) => g.clues.filter(c => c.by === id).map(c => c.text || '—')
  const clueList = (
    <ul className="spy-clues">
      {g.order.map(id => {
        const mine = cluesBy(id)
        const now = g.phase === 'clues' && g.turns[g.turn] === id
        return (
          <li key={id} className={`${now ? 'now' : ''}${id === me ? ' me' : ''}`}>
            <span className="bluff-dot" style={{ background: colorOf(id) }} />
            <span className="spy-cname">{nameOf(id)}{id === me && <em> · {t('you')}</em>}</span>
            <span className="spy-ctexts">
              {mine.map((c, i) => <span key={i} className="spy-chip">{c}</span>)}
              {now && <span className="spy-writing">{t('writing…')}</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )

  const ranked = [...g.order].sort((a, b) => g.players[b].score - g.players[a].score)
  const board = (
    <ul className="bluff-board">
      {ranked.map(id => (
        <li key={id} className={id === me ? 'me' : ''}>
          <span className="bluff-dot" style={{ background: colorOf(id) }} />
          <span className="bluff-pname">{nameOf(id)}{id === me && <em> · {t('you')}</em>}</span>
          {bubble(id)}
          {g.phase === 'voting' && <span className={`duel-ready${g.voted[id] ? ' on' : ''}`}>{g.voted[id] ? t('voted') : t('thinking…')}</span>}
          {g.phase === 'reveal' && rev?.gains?.[id] > 0 && <span className="bluff-gain">+{rev.gains[id]}</span>}
          <span className="bluff-score">{g.players[id].score}</span>
        </li>
      ))}
    </ul>
  )

  let body = null
  if (g.phase === 'clues') {
    const submit = (e) => {
      e.preventDefault()
      const text = input.trim()
      if (!text) { setErr(t('Write a clue first.')); return }
      if (myCard?.country && namesCountry(text, myCard.country)) { setErr(t('Too easy: your clue names the country.')); return }
      send('clue', { round: g.round, turn: g.turn, text })
    }
    body = (
      <>
        <p className="bluff-step">{t('Clues')} · {Math.min(g.turn + 1, g.turns.length)} / {g.turns.length}</p>
        {clueList}
        {myTurn ? (
          <>
            <form className="duel-input" onSubmit={submit}>
              <input ref={inputRef} value={input} onChange={e => { setInput(e.target.value); setErr('') }} maxLength={30}
                placeholder={amSpy ? t('A clue that sounds like you know it…') : t('A word or two about the country…')} autoComplete="off" spellCheck={false} enterKeyHint="send" />
              <button className="duel-btn primary">{t('Send')}</button>
            </form>
            {err && <p className="bluff-err">{err}</p>}
          </>
        ) : <p className="bluff-note">{t('{name} is writing a clue…', { name: nameOf(g.turns[g.turn]) })}</p>}
      </>
    )
  } else if (g.phase === 'voting') {
    const myVote = myCard?.vote
    const vote = async (who) => {
      if (myVote || sending) return
      setSending(true)
      try {
        const r = await partyRpc('spy_vote', { p_room: room, p_round: g.round, p_pid: me, p_key: key, p_who: who })
        if (r === 'ok' || r === 'already') { setCard({ ...myCard, round: g.round, vote: who }); send('done', { round: g.round, what: 'vote' }) }
        else if (r === 'closed') setErr(t('Too late: time\'s up for this round.'))
      } catch { setErr(t('Couldn\'t send it. Check your connection and try again.')) } finally { setSending(false) }
    }
    body = (
      <>
        <p className="bluff-step">{t('Who is the spy?')}</p>
        <div className="spy-vote">
          {g.order.filter(id => id !== me).map(id => (
            <button key={id} type="button" className={`bluff-opt${myVote === id ? ' picked' : ''}`} disabled={!inMatch || !!myVote || sending} onClick={() => vote(id)}>
              <span><span className="bluff-dot" style={{ background: colorOf(id) }} /> {nameOf(id)}</span>
              <small>{cluesBy(id).join(' · ') || '—'}</small>
            </button>
          ))}
        </div>
        {myVote && <p className="bluff-note">{t('Vote sent. Waiting for the others…')}</p>}
        {err && <p className="bluff-err">{err}</p>}
      </>
    )
  } else if (g.phase === 'guess') {
    const guess = async (e) => {
      e.preventDefault()
      const text = input.trim()
      if (!text) return
      const country = resolveAlias(text, NAMES) ?? findClosestMatch(text, NAMES)
      if (sending) return
      setSending(true)
      try {
        await partyRpc('spy_guess', { p_room: room, p_round: g.round, p_pid: me, p_key: key, p_country: country, p_text: text })
        send('done', { round: g.round, what: 'guess' })
      } catch { setErr(t('Couldn\'t send it. Check your connection and try again.')) } finally { setSending(false) }
    }
    body = (
      <>
        <p className="bluff-step">{t('Caught!')}</p>
        <h2 className="bluff-q">{amSpy ? t('They caught you! One last chance: which country is it?') : t('{name} is the spy! Now they get one guess at the country…', { name: nameOf(g.accused) })}</h2>
        {amSpy && (
          <form className="duel-input" onSubmit={guess}>
            <input ref={inputRef} value={input} onChange={e => setInput(e.target.value)} maxLength={40} placeholder={t('The country is…')} autoComplete="off" spellCheck={false} enterKeyHint="send" />
            <button className="duel-btn primary" disabled={sending}>{t('Guess')}</button>
          </form>
        )}
        {err && <p className="bluff-err">{err}</p>}
        {clueList}
      </>
    )
  } else if ((g.phase === 'reveal' || g.phase === 'over') && rev) {
    const count = {}
    for (const v of Object.values(rev.votes ?? {})) count[v] = (count[v] ?? 0) + 1
    const msg = rev.outcome === 'escaped'
      ? (rev.accused ? t('Wrong person! {spy} was the spy and got away.', { spy: nameOf(rev.spy) }) : t('No one was picked: {spy} was the spy and got away.', { spy: nameOf(rev.spy) }))
      : rev.outcome === 'guessed' ? t('{spy} was caught, but guessed the country!', { spy: nameOf(rev.spy) })
        : t('Caught! {spy} was the spy and didn\'t know the country.', { spy: nameOf(rev.spy) })
    body = (
      <>
        <p className="bluff-step">{g.phase === 'reveal' ? t('The answer') : t('Last round')}</p>
        <div className="spy-result">
          <img className="spy-flag" src={localFlagSrc(FLAG[rev.country])} alt="" />
          <div>
            <span className="hp2-mono">{t('The secret country')}</span>
            <b>{localName(rev.country)}</b>
          </div>
        </div>
        <p className={`spy-outcome ${rev.outcome === 'escaped' || rev.outcome === 'guessed' ? 'spy-won' : 'agents-won'}`}>{msg}</p>
        {rev.guess && <p className="duel-hint">{t('The spy\'s guess: {g}', { g: rev.guess })}</p>}
        <ul className="spy-tally">
          {g.order.map(id => (
            <li key={id} className={id === rev.spy ? 'spy' : ''}>
              <span className="bluff-dot" style={{ background: colorOf(id) }} />
              <span className="spy-cname">{nameOf(id)}{id === rev.spy && <b className="spy-tag">{t('spy')}</b>}</span>
              <span className="spy-ctexts">{cluesBy(id).map((c, i) => <span key={i} className="spy-chip">{c}</span>)}</span>
              <span className="spy-votes">{t('{n} votes', { n: count[id] ?? 0 })}</span>
            </li>
          ))}
        </ul>
        {g.phase === 'reveal' && isHost && <button className="duel-btn" onClick={next}>{g.round < g.settings.rounds ? t('Next round') : t('See the winner')}</button>}
      </>
    )
  }

  return (
    <div className="duel spy">
      {header}
      {secret}
      <div className="duel-card duel-match">
        <div className="duel-topline">
          <span className="duel-round">{t('Round {n} / {m}', { n: g.round, m: g.settings.rounds })}</span>
          {SECONDS[g.phase] && g.phase !== 'reveal' && <span className={`duel-clock${left <= 5 ? ' urgent' : ''}`}>{left}s</span>}
        </div>
        {!inMatch && <p className="duel-hint">{t('A match is in progress. You\'ll play in the next one.')}</p>}
        {body}
      </div>
      {g.phase === 'over' && (
        <div className="duel-card">
          <MatchEnd headline={g.winner === 'draw' ? t('Draw!') : g.winner === me ? t('You won! 🏆') : t('{name} won! 🏆', { name: nameOf(g.winner) })}
            winner={g.winner === 'draw' ? null : nameOf(g.winner)} moments={spyMoments(g, localName)}>
            {isHost
              ? <button className="duel-btn primary" onClick={() => publish(lobbyState(g.settings))}>{t('Play again')}</button>
              : <p className="duel-hint">{t('Waiting for {name} to start a new match…', { name: present[0]?.name ?? '' })}</p>}
          </MatchEnd>
        </div>
      )}
      <div className="duel-card">
        <h3>{t('Score')}</h3>
        {board}
        {reactBar}
      </div>
    </div>
  )
}

function Rules() {
  return (
    <div className="duel-card duel-rules">
      <h3>{t('How to play')}</h3>
      <ul>
        <li>{t('Everyone gets the same secret country, except the spy, who doesn\'t know it.')}</li>
        <li>{t('Taking turns, everyone writes a short clue about the country: clear enough to show you know it, vague enough not to help the spy.')}</li>
        <li>{t('Then everyone votes for who they think the spy is.')}</li>
        <li>{t('Spy not caught: +3 for the spy. Caught, but guesses the country: +2. Caught and wrong: +1 for every agent, +1 more if you voted for the spy.')}</li>
      </ul>
    </div>
  )
}

// ── Entry: create or join a room ────────────────────────────────────────────
export default function Spy() {
  const auth = useAuth()
  const account = auth.user ? (auth.profile?.username ?? '') : ''   // signed in: play under the account's name
  const [guestName, setGuestName] = useState(savedName)
  const [code, setCode] = useState(roomFromUrl)
  const [entered, setEntered] = useState(() => !!roomFromUrl() && !!savedName().trim())
  const [joinCode, setJoinCode] = useState('')
  useEffect(() => { try { localStorage.setItem('duel-name', guestName) } catch { /* private mode */ } }, [guestName])
  const name = (account || guestName).trim().slice(0, 20)

  const enter = (c) => { setRoomInUrl(c); setCode(c); setEntered(true) }
  const leave = () => { setRoomInUrl(null); setCode(''); setEntered(false) }

  if (!supabase) return <div className="duel"><div className="duel-card duel-center"><p>{t('Multiplayer needs an internet connection to the GeoFeverr server.')}</p></div></div>
  if (auth.user && !auth.profile) return <div className="duel"><div className="duel-card duel-center"><p>{t('Loading…')}</p></div></div>
  if (code && entered && name) return <Room key={code} code={code} name={name} onLeave={leave} canOpen={!!account} />

  return (
    <div className="duel spy">
      <header className="duel-intro">
        <h1>{t('The Spy')}</h1>
        <p>{t('A party game for 3–8 players: everyone knows the secret country except the spy. Give clues, find the spy, or fool everyone.')}</p>
      </header>
      <div className="duel-card">
        {account
          ? <p className="duel-who">{t('You play as')} <b>{account}</b></p>
          : (
            <label className="duel-name">{t('Your name')}
              <input value={guestName} maxLength={20} onChange={e => setGuestName(e.target.value)} placeholder={t('e.g. Alex')} />
            </label>
          )}
        {code ? (
          <button className="duel-btn primary" disabled={!name} onClick={() => enter(code)}>{t('Join room {code}', { code })}</button>
        ) : (
          <>
            <div className="duel-join">
              {account && <button className="duel-btn primary" onClick={() => enter(newCode())}>{t('Create a room')}</button>}
              {account && <span className="duel-or">{t('or')}</span>}
              <form onSubmit={e => { e.preventDefault(); const c = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length === 5 && name) enter(c) }}>
                <input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase().slice(0, 5))} placeholder={t('Room code')} className="duel-codein" autoCapitalize="characters" aria-label={t('Room code')} />
                <button className="duel-btn" disabled={joinCode.length !== 5 || !name}>{t('Join')}</button>
              </form>
            </div>
            {!account && (
              <p className="duel-hint duel-signin">
                {t('Sign in to create a room. Your friends can join without an account.')}{' '}
                <button type="button" className="duel-link" onClick={auth.openAuth}>{t('Sign in')}</button>
              </p>
            )}
          </>
        )}
      </div>
      <Rules />
    </div>
  )
}
