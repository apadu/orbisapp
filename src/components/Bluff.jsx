import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { startSession, finishGame } from '../utils/results'
import { showWrong } from '../utils/answerFx'
import { bluffQuestion, readNumber } from '../utils/bluffQuestions'
import { partyKey, partyRpc, newMatchId } from '../utils/party'
import { openShare } from '../utils/shareStore'
import { useReactions } from '../utils/useReactions'
import { ReactionBar, ReactionBubble } from './Reactions'
import { t, lang } from '../i18n'
import MatchEnd from './MatchEnd'
import { bluffMoments } from '../utils/moments'

/**
 * The Bluffer: 3–8 players. Every round there's a geography question with a surprising answer.
 *   1. Everyone makes up a believable wrong answer (a "lie"). Typing the real answer by luck
 *      earns +500, but then you must still write a lie, and you sit out the vote.
 *   2. The lies and the truth are shown mixed up; everyone votes for what they think is true
 *      (never their own lie). Two identical lies show up once, and both authors share the votes.
 *   3. +1000 for finding the truth, +500 to a lie's author for every player it fooled.
 *
 * The secrets live on the server (supabase/party.sql): the true answers, who wrote which lie and
 * the votes. It checks every lie, builds the options and only reveals the truth once the vote is
 * over, so nothing can be read in the browser before its time. Everything else travels over one
 * Supabase Realtime channel per room; the first player in is the host and keeps the pace.
 */

const MODE = 'bluff'
const MIN_PLAYERS = 3
const MAX_PLAYERS = 8
const WRITE_S = 45, VOTE_S = 25, REVEAL_S = 14
const LUCKY_PTS = 500
const COLORS = ['#E8452A', '#8E44EC', '#E0A800', '#1FB5A6', '#E84393', '#3D5AFE', '#2E7D57', '#8C5A2B']
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')

function myId() {
  try {
    let id = sessionStorage.getItem('bluff-id')
    if (!id) { id = Math.random().toString(36).slice(2, 10); sessionStorage.setItem('bluff-id', id) }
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

const DEFAULT_SETTINGS = { rounds: 7 }
const lobbyState = (settings = DEFAULT_SETTINGS) => ({ phase: 'lobby', settings, players: {}, order: [], round: 0, match: null, qi: null, ready: {}, lucky: {}, voted: {}, gains: {}, winner: null, log: [] })
const SECONDS = { writing: WRITE_S, voting: VOTE_S, reveal: REVEAL_S }
const roomKey = (code, match) => `bluff:${code}:${match}`

// ── The room ────────────────────────────────────────────────────────────────
function useBluffRoom(code, name, canOpen) {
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
  const { reactions, onReact, react } = useReactions('bluff', send)

  /** Host: change the state and broadcast it with the time left in the current step */
  const publish = useCallback((next) => {
    const cur = gRef.current
    if (SECONDS[next.phase] && (cur?.phase !== next.phase || cur?.round !== next.round)) deadlineRef.current = Date.now() + SECONDS[next.phase] * 1000
    gRef.current = next
    setG(next)
    setDeadline(deadlineRef.current)
    send('state', { state: next, remaining: Math.max(0, deadlineRef.current - Date.now()) })
  }, [send])

  const active = (cur) => cur.order.filter(id => presentRef.current.some(p => p.id === id))

  // ── Host steps (each asks the server, which decides whether it's allowed yet) ──
  const startRound = useCallback(async (cur, round) => {
    const players = active(cur)
    const qi = await partyRpc('bluff_start', { p_room: roomKey(code, cur.match), p_round: round, p_pid: me, p_key: key, p_players: players, p_write: WRITE_S, p_vote: VOTE_S })
    publish({ ...cur, phase: 'writing', round, qi, ready: {}, lucky: {}, voted: {}, gains: {} })
  }, [code, me, key, publish])  
  const toReveal = useCallback(async (cur) => {
    const rev = await partyRpc('bluff_reveal', { p_room: roomKey(code, cur.match), p_round: cur.round, p_lang: lang })
    if (!rev) return false
    const players = structuredClone(cur.players)
    const gains = rev.gains ?? {}
    for (const id of cur.order) {
      players[id].score += gains[id] ?? 0
      if ((rev.found ?? []).includes(id)) players[id].found = (players[id].found ?? 0) + 1
    }
    const lies = (rev.options ?? []).filter(o => !o.truth).map(o => ({ text: o.text, authors: o.authors, voters: o.voters }))
    publish({ ...cur, phase: 'reveal', players, gains, log: [...(cur.log ?? []), { lies, found: rev.found ?? [] }] })
    return true
  }, [code, publish])
  const closeWriting = useCallback(async (cur) => {
    if (!await partyRpc('bluff_close_writing', { p_room: roomKey(code, cur.match), p_round: cur.round })) return false
    if (await toReveal(cur)) return true          // nobody wrote a lie: straight to the answer
    publish({ ...cur, phase: 'voting' })
    return true
  }, [code, publish, toReveal])
  const closeVoting = useCallback(async (cur) => {
    if (!await partyRpc('bluff_close_voting', { p_room: roomKey(code, cur.match), p_round: cur.round })) return false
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

  // everyone ready → the host moves on without waiting for the clock
  const maybeAdvance = useCallback((cur) => {
    const act = active(cur)
    if (cur.phase === 'writing' && act.every(id => cur.ready[id])) step(closeWriting, 2)
    else if (cur.phase === 'voting' && act.every(id => cur.voted[id] || cur.lucky[id])) step(closeVoting, 2)
  }, [step, closeWriting, closeVoting])  

  useEffect(() => {
    if (!supabase || !code) return
    let ch = null, dead = false
    const giveUp = setTimeout(() => setStatus(st => (st === 'connecting' ? 'error' : st)), 15000)
    ;(async () => {
      // the player's key is registered before anyone can see the player in the room
      try { if (!await partyRpc('party_join', { p_room: `bluff:${code}`, p_pid: me, p_key: key })) { setStatus('error'); return } } catch { setStatus('error'); return }
      if (dead) return
      ch = supabase.channel(`geofeverr-bluff-${code}`, { config: { broadcast: { self: true }, presence: { key: me } } })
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
      // Host: who's done (the server has the lies and votes themselves)
      ch.on('broadcast', { event: 'done' }, ({ payload }) => {
        const cur = gRef.current
        const id = payload.from
        if (!isHostRef.current || !cur || payload.round !== cur.round || !cur.players[id]) return
        const field = payload.what === 'lie' ? 'ready' : payload.what === 'lucky' ? 'lucky' : payload.what === 'vote' ? 'voted' : null
        if (!field || cur[field][id]) return
        const next = { ...cur, [field]: { ...cur[field], [id]: true } }
        publish(next)
        maybeAdvance(next)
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

  // Host: somebody left mid-step — don't wait for them
  useEffect(() => {
    const cur = gRef.current
    if (isHost && cur && (cur.phase === 'writing' || cur.phase === 'voting')) maybeAdvance(cur)
  }, [present, isHost, maybeAdvance])

  // Host: the clock of each step
  useEffect(() => {
    if (!isHost || !g || !SECONDS[g.phase]) return
    const id = setTimeout(() => {
      const cur = gRef.current
      if (!cur || cur.round !== g.round || cur.phase !== g.phase) return
      if (cur.phase === 'writing') step(closeWriting, 5)
      else if (cur.phase === 'voting') step(closeVoting, 5)
      else if (cur.phase === 'reveal') step(afterReveal, 2)
    }, Math.max(0, deadlineRef.current - Date.now()) + 600)
    return () => clearTimeout(id)
  }, [g?.phase, g?.round, isHost, deadline]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => step(async (cur) => {
    const players = {}
    presentRef.current.slice(0, MAX_PLAYERS).forEach((p, i) => { players[p.id] = { name: p.name, color: COLORS[i], score: 0, found: 0 } })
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
  const { me, key, status, present, g, deadline, isHost, hostId, publish, send, start, next, reactions, react } = useBluffRoom(code, name, canOpen)
  const [input, setInput] = useState('')
  const [err, setErr] = useState('')
  const [mine, setMine] = useState({ round: 0, lie: '', lucky: false, vote: null })   // what I did this round
  const [options, setOptions] = useState(null)      // [{ okey, txt, own }] from the server
  const [reveal, setReveal] = useState(null)        // the server's answer once the vote is over
  const [sending, setSending] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const inputRef = useRef(null)
  const savedRef = useRef(false)
  const left = useSecondsLeft(deadline, !!g && !!SECONDS[g.phase])
  const q = g && g.qi !== null ? bluffQuestion(g.qi) : null
  const inMatch = !!g?.players[me]
  const nameOf = (id) => g?.players[id]?.name ?? present.find(p => p.id === id)?.name ?? '?'
  const colorOf = (id) => g?.players[id]?.color ?? '#999'
  const bubble = (id) => <ReactionBubble key={reactions[id]?.at} r={reactions[id]} />
  const reactBar = <ReactionBar game="bluff" onReact={react} />
  const midMatch = inMatch && g.phase !== 'lobby' && g.phase !== 'over'
  const room = g?.match ? roomKey(code, g.match) : null
  const my = mine.round === g?.round ? mine : { round: g?.round ?? 0, lie: '', lucky: false, vote: null }

  useEffect(() => { setInput(''); setErr('') }, [g?.phase, g?.round])
  useEffect(() => { if (err) showWrong(inputRef.current) }, [err])
  useEffect(() => { if (g?.phase === 'writing') setTimeout(() => inputRef.current?.focus(), 50) }, [g?.phase, g?.round])
  // the options to vote on, and the full answer after the vote — each player asks the server in their own language
  useEffect(() => {
    if (!room || !g) return
    let live = true
    if (g.phase === 'voting' || g.phase === 'reveal') {
      partyRpc('bluff_options_for', { p_room: room, p_round: g.round, p_pid: me, p_key: key, p_lang: lang }).then(d => { if (live) setOptions(d ?? []) }).catch(() => {})
    } else setOptions(null)
    if (g.phase === 'reveal' || g.phase === 'over') {
      partyRpc('bluff_reveal', { p_room: room, p_round: g.round, p_lang: lang }).then(d => { if (live && d) setReveal({ round: g.round, ...d }) }).catch(() => {})
    } else setReveal(null)
    return () => { live = false }
  }, [room, g?.phase, g?.round]) // eslint-disable-line react-hooks/exhaustive-deps
  // the result is saved once, at the end of the match
  useEffect(() => {
    if (!g || !inMatch) return
    if (g.phase !== 'over') { savedRef.current = false; return }
    if (savedRef.current) return
    savedRef.current = true
    finishGame(MODE, { completed: true, score: g.players[me].score, correct: g.players[me].found ?? 0, total: g.settings.rounds, meta: { won: g.winner === me, draw: g.winner === 'draw', players: g.order.length } })
  }, [g?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const link = `${window.location.origin}/quiz/bluff?room=${code}`
  const copy = () => openShare({ title: t('Invite friends'), text: t('Join my room in The Bluffer on GeoFeverr! Code {code}', { code }), url: link, qr: true, code })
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
      <button className="duel-btn ghost" onClick={copy}>{t('Invite friends')}</button>
      {confirmLeave
        ? <span className="duel-confirm">{t('Leave the match?')} <button className="duel-btn ghost danger" onClick={leave}>{t('Leave')}</button> <button className="duel-btn ghost" onClick={() => setConfirmLeave(false)}>{t('Stay')}</button></span>
        : <button className="duel-btn ghost" onClick={() => (midMatch ? setConfirmLeave(true) : leave())}>{t('Leave')}</button>}
    </div>
  )

  // ── Lobby ──
  if (g.phase === 'lobby') {
    return (
      <div className="duel bluff">
        {header}
        <div className="duel-card">
          <h2>{t('Players')} <small>{present.length} / {MAX_PLAYERS}</small></h2>
          <ul className="duel-players">
            {present.map(p => (
              <li key={p.id}><span className="duel-dot" />{p.name}{p.id === me && <em> · {t('you')}</em>}{bubble(p.id)}{p.id === hostId && <span className="duel-host">{t('host')}</span>}</li>
            ))}
          </ul>
          {present.length >= 2 && reactBar}
          {present.length < MIN_PLAYERS && <p className="duel-hint">{t('Send the link to your friends: The Bluffer needs at least 3 players.')}</p>}
        </div>
        <div className="duel-card">
          <h2>{t('Settings')}</h2>
          {isHost ? (
            <div className="duel-settings">
              <label>{t('Rounds')}
                <select value={g.settings.rounds} onChange={e => publish({ ...g, settings: { ...g.settings, rounds: +e.target.value } })}>
                  {[5, 7, 10].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <button className="duel-btn primary" disabled={present.length < MIN_PLAYERS} onClick={start}>{t('Start the match')}</button>
            </div>
          ) : (
            <p className="duel-settings-ro">
              <b>{t('{n} rounds', { n: g.settings.rounds })}</b><br />
              <span className="duel-hint">{t('Waiting for {name} to start the match…', { name: present[0]?.name ?? '' })}</span>
            </p>
          )}
        </div>
        <Rules />
      </div>
    )
  }

  // ── The match ──
  const ranked = [...g.order].sort((a, b) => g.players[b].score - g.players[a].score)
  const board = (
    <ul className="bluff-board">
      {ranked.map(id => (
        <li key={id} className={id === me ? 'me' : ''}>
          <span className="bluff-dot" style={{ background: colorOf(id) }} />
          <span className="bluff-pname">{nameOf(id)}{id === me && <em> · {t('you')}</em>}</span>
          {bubble(id)}
          {g.phase === 'writing' && <span className={`duel-ready${g.ready[id] ? ' on' : ''}`}>{g.ready[id] ? t('lie ready') : t('thinking…')}</span>}
          {g.phase === 'voting' && <span className={`duel-ready${g.voted[id] || g.lucky[id] ? ' on' : ''}`}>{g.lucky[id] ? t('knows the truth') : g.voted[id] ? t('voted') : t('thinking…')}</span>}
          {g.phase === 'reveal' && g.gains[id] > 0 && <span className="bluff-gain">+{g.gains[id]}</span>}
          <span className="bluff-score">{g.players[id].score}</span>
        </li>
      ))}
    </ul>
  )

  const topline = (
    <div className="duel-topline">
      <span className="duel-round">{t('Round {n} / {m}', { n: g.round, m: g.settings.rounds })}</span>
      {SECONDS[g.phase] && g.phase !== 'reveal' && <span className={`duel-clock${left <= 5 ? ' urgent' : ''}`}>{left}s</span>}
    </div>
  )

  let body = null
  if (g.phase === 'writing' && q) {
    const submit = async (e) => {
      e.preventDefault()
      const text = input.trim()
      if (!text) { setErr(t('Write an answer first.')); return }
      if (q.kind === 'n' && readNumber(text) === null) { setErr(t('This answer has to be a number.')); return }
      if (sending) return
      setSending(true)
      try {
        const r = await partyRpc('bluff_lie', { p_room: room, p_round: g.round, p_pid: me, p_key: key, p_text: text })
        if (r === 'lucky') { setMine({ ...my, lucky: true }); send('done', { round: g.round, what: 'lucky' }); setInput('') }
        else if (r === 'ok' || r === 'already') { setMine({ ...my, lie: text }); send('done', { round: g.round, what: 'lie' }); setInput('') }
        else if (r === 'closed') setErr(t('Too late: time\'s up for this round.'))
        else setErr(t('That answer can\'t be used. Try another one.'))
      } catch { setErr(t('Couldn\'t send it. Check your connection and try again.')) } finally { setSending(false) }
    }
    body = (
      <>
        <p className="bluff-step">{t('Make up a believable wrong answer')}</p>
        <h2 className="bluff-q">{q.q}</h2>
        {!inMatch ? <p className="duel-hint">{t('A match is in progress. You\'ll play in the next one.')}</p>
          : my.lie ? <p className="bluff-note">{t('Your lie: {a}. Waiting for the others…', { a: my.lie })}</p>
            : (
              <>
                {my.lucky && <p className="bluff-lucky">{t('You hit the real answer! +{n}. Now make up a lie too.', { n: LUCKY_PTS })}</p>}
                <form className="duel-input" onSubmit={submit}>
                  <input ref={inputRef} value={input} onChange={e => { setInput(e.target.value); setErr('') }} maxLength={40} disabled={sending}
                    inputMode={q.kind === 'n' ? 'numeric' : 'text'} placeholder={q.kind === 'n' ? t('A number that sounds true…') : t('An answer that sounds true…')}
                    autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send" />
                  <button className="duel-btn primary" disabled={sending}>{t('Send')}</button>
                </form>
                {err && <p className="bluff-err">{err}</p>}
              </>
            )}
      </>
    )
  } else if (g.phase === 'voting' && q) {
    const lucky = my.lucky || !!g.lucky[me]
    const vote = async (okey) => {
      if (my.vote || sending) return
      setSending(true)
      try {
        const r = await partyRpc('bluff_vote', { p_room: room, p_round: g.round, p_pid: me, p_key: key, p_okey: okey })
        if (r === 'ok' || r === 'already') { setMine({ ...my, vote: okey }); send('done', { round: g.round, what: 'vote' }) }
        else if (r === 'closed') setErr(t('Too late: time\'s up for this round.'))
      } catch { setErr(t('Couldn\'t send it. Check your connection and try again.')) } finally { setSending(false) }
    }
    body = (
      <>
        <p className="bluff-step">{t('Which one is the truth?')}</p>
        <h2 className="bluff-q">{q.q}</h2>
        {lucky && <p className="bluff-lucky">{t('You already know the truth: wait for the others to vote.')}</p>}
        <div className="bluff-options">
          {(options ?? []).map(o => (
            <button key={o.okey} type="button" className={`bluff-opt${my.vote === o.okey ? ' picked' : ''}${o.own ? ' own' : ''}`}
              disabled={!inMatch || lucky || o.own || !!my.vote || sending} onClick={() => vote(o.okey)}>
              {o.txt}{o.own && <small>{t('your lie')}</small>}
            </button>
          ))}
        </div>
        {my.vote && <p className="bluff-note">{t('Vote sent. Waiting for the others…')}</p>}
        {err && <p className="bluff-err">{err}</p>}
      </>
    )
  } else if ((g.phase === 'reveal' || g.phase === 'over') && q) {
    const opts = reveal?.round === g.round ? [...reveal.options].sort((a, b) => (a.truth ? 0 : 1) - (b.truth ? 0 : 1) || b.voters.length - a.voters.length) : null
    body = (
      <>
        <p className="bluff-step">{g.phase === 'reveal' ? t('The answer') : t('Last round')}</p>
        <h2 className="bluff-q">{q.q}</h2>
        {!opts ? <p className="duel-hint">{t('Connecting…')}</p> : (
          <ul className="bluff-reveal">
            {opts.map(o => (
              <li key={o.key} className={o.truth ? 'truth' : ''}>
                <span className="bluff-rtext"><b>{o.text}</b> <small>{o.truth ? t('the truth') : t('lie by {names}', { names: o.authors.map(nameOf).join(', ') })}</small></span>
                <span className="bluff-voters">
                  {o.voters.length === 0 && <small>{t('nobody')}</small>}
                  {o.voters.map(id => <span key={id} className="bluff-voter"><span className="bluff-dot" style={{ background: colorOf(id) }} />{nameOf(id)}</span>)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {opts && reveal.lucky.length > 0 && <p className="duel-hint">{t('Hit the real answer by luck: {names} (+{n})', { names: reveal.lucky.map(nameOf).join(', '), n: LUCKY_PTS })}</p>}
        {g.phase === 'reveal' && isHost && <button className="duel-btn" onClick={next}>{g.round < g.settings.rounds ? t('Next round') : t('See the winner')}</button>}
      </>
    )
  }

  return (
    <div className="duel bluff">
      {header}
      <div className="duel-card duel-match">
        {topline}
        {body}
      </div>
      {g.phase === 'over' && (
        <div className="duel-card">
          <MatchEnd headline={g.winner === 'draw' ? t('Draw!') : g.winner === me ? t('You fooled them all! 🏆') : t('{name} won! 🏆', { name: nameOf(g.winner) })}
            winner={g.winner === 'draw' ? null : nameOf(g.winner)} moments={bluffMoments(g)}>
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
        <li>{t('Every round there\'s a geography question with a surprising answer. Everyone makes up a believable wrong answer.')}</li>
        <li>{t('The lies and the real answer are shown mixed up. Vote for the one you think is true.')}</li>
        <li>{t('+1000 for finding the truth, +500 for every player your lie fools.')}</li>
        <li>{t('Typed the real answer by luck? +500, but you still write a lie and you sit out that vote.')}</li>
      </ul>
    </div>
  )
}

// ── Entry: create or join a room ────────────────────────────────────────────
export default function Bluff() {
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
    <div className="duel bluff">
      <header className="duel-intro">
        <h1>{t('The Bluffer')}</h1>
        <p>{t('A party game for 3–8 players: make up fake answers to geography questions, fool your friends and find the truth.')}</p>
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
