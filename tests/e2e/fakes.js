/**
 * Test fakes for Supabase: REST/auth calls get empty answers, and a tiny in-memory
 * Realtime server (Phoenix protocol, vsn 2.0.0) lets several pages play "Don't Say What I Say"
 * together without a real backend.
 */
const enc = new TextEncoder(), dec = new TextDecoder()
let refN = 1

export function createRealtime() {
  const topics = new Map()   // topic → Set(conn)
  function bin(topic, event, payload) {     // server → client user broadcast (binary kind 4)
    const t = enc.encode(topic), e = enc.encode(event)
    const out = new Uint8Array(5 + t.length + e.length + payload.length)
    out.set([4, t.length, e.length, 0, 1], 0); out.set(t, 5); out.set(e, 5 + t.length); out.set(payload, 5 + t.length + e.length)
    return Buffer.from(out)
  }
  return function attach(ws) {
    const conn = { ws, joined: new Map(), presence: new Map(), keys: new Map() }
    const send = (arr) => ws.send(JSON.stringify(arr))
    const members = (topic) => [...(topics.get(topic) ?? [])]
    const diff = (topic, joins, leaves) => { for (const c of members(topic)) c.ws.send(JSON.stringify([c.joined.get(topic), null, topic, 'presence_diff', { joins, leaves }])) }
    const leave = (topic) => {
      const p = conn.presence.get(topic)
      topics.get(topic)?.delete(conn); conn.presence.delete(topic)
      if (p) diff(topic, {}, { [p.key]: { metas: [p.meta] } })
    }
    ws.onMessage(raw => {
      if (typeof raw !== 'string') {                       // client user broadcast (binary kind 3)
        const b = new Uint8Array(raw)
        if (b[0] !== 3) return
        const [jl, rl, tl, el, ml] = [b[1], b[2], b[3], b[4], b[5]]
        let o = 7
        const joinRef = dec.decode(b.slice(o, o += jl)), ref = dec.decode(b.slice(o, o += rl))
        const topic = dec.decode(b.slice(o, o += tl)), event = dec.decode(b.slice(o, o += el)); o += ml
        for (const c of members(topic)) c.ws.send(bin(topic, event, b.slice(o)))
        if (ref) send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }])
        return
      }
      const [joinRef, ref, topic, event, payload] = JSON.parse(raw)
      const reply = (response = {}) => send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }])
      if (event === 'phx_join') {
        if (!topics.has(topic)) topics.set(topic, new Set())
        topics.get(topic).add(conn); conn.joined.set(topic, joinRef)
        conn.keys.set(topic, payload.config?.presence?.key || `anon${refN++}`)
        reply({ postgres_changes: [] })
        const state = {}
        for (const c of members(topic)) { const p = c.presence.get(topic); if (p) state[p.key] = { metas: [p.meta] } }
        send([joinRef, null, topic, 'presence_state', state])
      } else if (event === 'presence' && payload.event === 'track') {
        const key = conn.keys.get(topic), meta = { ...payload.payload, phx_ref: String(refN++) }
        const old = conn.presence.get(topic)
        conn.presence.set(topic, { key, meta })
        reply()
        diff(topic, { [key]: { metas: [meta] } }, old ? { [key]: { metas: [old.meta] } } : {})
      } else if (event === 'phx_leave') { leave(topic); reply() } else reply()
    })
    ws.onClose(() => { for (const tp of [...conn.joined.keys()]) leave(tp) })
  }
}

/**
 * A stand-in for the party-game functions of supabase/party.sql (The Bluffer, The Spy), shared by
 * every page of a test. The real answers aren't in the repo, so here every number question's
 * answer is 4242 and every name question's answer is "Truthland"; the spy's country is Italy.
 */
import { readFileSync } from 'node:fs'
const KINDS = [...readFileSync(new URL('../../src/utils/bluffQuestions.js', import.meta.url), 'utf8').matchAll(/^\s*\['([nw])',/gm)].map(m => m[1])
export function createParty() {
  const keys = new Map()                       // "game:CODE|pid" → key
  const B = new Map(), S = new Map()            // rounds by "room|round"
  const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const num = (t) => { const m = String(t ?? '').replace(/[\s.,'’]/g, '').match(/-?\d{1,15}/); return m ? Number(m[0]) : null }
  const auth = (room, pid, key) => keys.get(`${String(room).replace(/:[^:]*$/, '')}|${pid}`) === key
  const late = (until) => Date.now() > until + 3000
  const truthOf = (r) => (KINDS[r.qid] === 'n' ? '4242' : 'Truthland')
  const isTruth = (r, t) => (KINDS[r.qid] === 'n' ? num(t) === 4242 : norm(t) === 'truthland')
  const fns = {
    party_join: ({ p_room, p_pid, p_key }) => { const k = `${p_room}|${p_pid}`; if (!keys.has(k)) keys.set(k, p_key); return keys.get(k) === p_key },
    bluff_start: ({ p_room, p_round, p_pid, p_key, p_players, p_write, p_vote }) => {
      if (!auth(p_room, p_pid, p_key)) throw new Error('denied')
      const id = `${p_room}|${p_round}`
      if (!B.has(id)) B.set(id, { qid: (p_round * 7) % KINDS.length, players: p_players, phase: 'writing', writeUntil: Date.now() + p_write * 1000, voteS: p_vote, e: {}, options: [] })
      return B.get(id).qid
    },
    bluff_lie: ({ p_room, p_round, p_pid, p_key, p_text }) => {
      const r = B.get(`${p_room}|${p_round}`)
      if (!auth(p_room, p_pid, p_key) || !r || !r.players.includes(p_pid)) return 'denied'
      if (r.phase !== 'writing' || late(r.writeUntil)) return 'closed'
      const e = (r.e[p_pid] ??= {})
      if (e.lie) return 'already'
      const k = KINDS[r.qid] === 'n' ? (num(p_text) === null ? null : `n${num(p_text)}`) : (norm(p_text) ? `w${norm(p_text)}` : null)
      if (!k) return 'invalid'
      if (isTruth(r, p_text)) { e.lucky = true; return 'lucky' }
      e.lie = KINDS[r.qid] === 'n' ? String(num(p_text)) : p_text.trim(); e.key = k
      return 'ok'
    },
    bluff_close_writing: ({ p_room, p_round }) => {
      const r = B.get(`${p_room}|${p_round}`)
      if (!r) return false
      if (r.phase !== 'writing') return true
      if (Date.now() < r.writeUntil && r.players.some(p => !r.e[p]?.lie)) return false
      const groups = new Map()
      for (const p of [...r.players].sort()) { const e = r.e[p]; if (!e?.lie) continue; if (!groups.has(e.key)) groups.set(e.key, { txt: e.lie, authors: [] }); groups.get(e.key).authors.push(p) }
      const all = [...groups.values(), { txt: null, authors: [], truth: true }].sort(() => Math.random() - 0.5)
      r.options = all.map((o, i) => ({ ...o, okey: `o${i + 1}`, truth: !!o.truth }))
      r.phase = groups.size ? 'voting' : 'reveal'; r.voteUntil = Date.now() + r.voteS * 1000
      return true
    },
    bluff_options_for: ({ p_room, p_round, p_pid, p_key }) => {
      const r = B.get(`${p_room}|${p_round}`)
      if (!r || r.phase === 'writing') return []
      const me = auth(p_room, p_pid, p_key) ? p_pid : null
      return r.options.map(o => ({ okey: o.okey, txt: o.truth ? truthOf(r) : o.txt, own: o.authors.includes(me) }))
    },
    bluff_vote: ({ p_room, p_round, p_pid, p_key, p_okey }) => {
      const r = B.get(`${p_room}|${p_round}`)
      if (!auth(p_room, p_pid, p_key) || !r || !r.players.includes(p_pid)) return 'denied'
      if (r.phase !== 'voting' || late(r.voteUntil)) return 'closed'
      const e = (r.e[p_pid] ??= {})
      if (e.lucky) return 'lucky'
      if (e.vote) return 'already'
      const o = r.options.find(x => x.okey === p_okey)
      if (!o) return 'invalid'
      if (o.authors.includes(p_pid)) return 'own'
      e.vote = p_okey
      return 'ok'
    },
    bluff_close_voting: ({ p_room, p_round }) => {
      const r = B.get(`${p_room}|${p_round}`)
      if (!r) return false
      if (r.phase === 'reveal') return true
      if (r.phase !== 'voting') return false
      if (Date.now() < r.voteUntil && r.players.some(p => !(r.e[p]?.lucky || r.e[p]?.vote))) return false
      r.phase = 'reveal'
      return true
    },
    bluff_reveal: ({ p_room, p_round }) => {
      const r = B.get(`${p_room}|${p_round}`)
      if (!r || r.phase !== 'reveal') return null
      const votersOf = (k) => r.players.filter(p => r.e[p]?.vote === k).sort()
      const truth = r.options.find(o => o.truth)
      const found = truth ? votersOf(truth.okey) : []
      const gains = {}
      for (const p of r.players) gains[p] = (r.e[p]?.lucky ? 500 : 0) + (found.includes(p) ? 1000 : 0) + 500 * r.options.filter(o => o.authors.includes(p)).reduce((n, o) => n + votersOf(o.okey).length, 0)
      return { options: r.options.map(o => ({ key: o.okey, text: o.truth ? truthOf(r) : o.txt, authors: o.authors, truth: o.truth, voters: votersOf(o.okey) })), lucky: r.players.filter(p => r.e[p]?.lucky).sort(), found, gains }
    },
    spy_start: ({ p_room, p_round, p_pid, p_key, p_players, p_candidates }) => {
      if (!auth(p_room, p_pid, p_key)) throw new Error('denied')
      const id = `${p_room}|${p_round}`
      if (!S.has(id)) { const c = p_candidates?.length ? p_candidates : p_players; S.set(id, { players: p_players, spy: c[Math.floor(Math.random() * c.length)], country: 'Italy', phase: 'clues', votes: {} }) }
      return true
    },
    spy_card: ({ p_room, p_round, p_pid, p_key }) => {
      const r = S.get(`${p_room}|${p_round}`)
      if (!auth(p_room, p_pid, p_key) || !r || !r.players.includes(p_pid)) return null
      return r.spy === p_pid ? { spy: true } : { country: r.country }
    },
    spy_open_votes: ({ p_room, p_round, p_seconds }) => {
      const r = S.get(`${p_room}|${p_round}`)
      if (!r) return false
      if (r.phase === 'clues') { r.phase = 'voting'; r.voteUntil = Date.now() + p_seconds * 1000 }
      return true
    },
    spy_vote: ({ p_room, p_round, p_pid, p_key, p_who }) => {
      const r = S.get(`${p_room}|${p_round}`)
      if (!auth(p_room, p_pid, p_key) || !r || !r.players.includes(p_pid)) return 'denied'
      if (r.phase !== 'voting' || late(r.voteUntil)) return 'closed'
      if (p_who === p_pid || !r.players.includes(p_who)) return 'invalid'
      if (r.votes[p_pid]) return 'already'
      r.votes[p_pid] = p_who
      return 'ok'
    },
    spy_close_votes: ({ p_room, p_round, p_guess_seconds }) => {
      const r = S.get(`${p_room}|${p_round}`)
      if (!r) return null
      if (r.phase === 'guess' || r.phase === 'reveal') return { phase: r.phase, accused: r.accused ?? null }
      if (r.phase !== 'voting') return null
      if (Date.now() < r.voteUntil && r.players.some(p => !r.votes[p])) return null
      const count = {}
      for (const w of Object.values(r.votes)) count[w] = (count[w] ?? 0) + 1
      const ranked = Object.entries(count).sort((a, b) => b[1] - a[1])
      const top = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null
      r.accused = top
      if (top && top === r.spy) { r.phase = 'guess'; r.guessUntil = Date.now() + p_guess_seconds * 1000 } else { r.phase = 'reveal'; r.outcome = 'escaped' }
      return { phase: r.phase, accused: top }
    },
    spy_guess: ({ p_room, p_round, p_pid, p_key, p_country, p_text }) => {
      const r = S.get(`${p_room}|${p_round}`)
      if (!auth(p_room, p_pid, p_key) || !r || r.phase !== 'guess' || r.spy !== p_pid) return null
      const ok = p_country === r.country
      r.phase = 'reveal'; r.outcome = ok ? 'guessed' : 'caught'; r.guess = p_text
      return ok
    },
    spy_end_guess: ({ p_room, p_round }) => {
      const r = S.get(`${p_room}|${p_round}`)
      if (r?.phase === 'guess' && Date.now() >= r.guessUntil) { r.phase = 'reveal'; r.outcome = 'caught' }
      return r?.phase === 'reveal'
    },
    spy_reveal: ({ p_room, p_round }) => {
      const r = S.get(`${p_room}|${p_round}`)
      if (!r || r.phase !== 'reveal') return null
      const gains = {}
      for (const p of r.players) {
        const voted = r.votes[p] === r.spy
        gains[p] = p === r.spy ? ({ escaped: 3, guessed: 2 }[r.outcome] ?? 0) : r.outcome === 'guessed' ? (voted ? 1 : 0) : r.outcome === 'caught' ? 1 + (voted ? 1 : 0) : 0
      }
      return { spy: r.spy, country: r.country, accused: r.accused ?? null, outcome: r.outcome, guess: r.guess ?? null, votes: r.votes, gains }
    },
  }
  return async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()
    const fn = fns[name]
    if (!fn) return route.fallback()
    try {
      const out = fn(JSON.parse(route.request().postData() || '{}'))
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out ?? null) })
    } catch (e) {
      await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001' }) })
    }
  }
}

/** Every page: no real backend, a fixed language, optional saved results. */
export async function setup(page, { lang = 'ro', results = null, realtime = null, party = null } = {}) {
  await page.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  if (party) await page.route('**/rest/v1/rpc/**', party)
  await page.route('**/auth/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  if (realtime) await page.routeWebSocket(/realtime/, realtime)
  await page.addInitScript(({ lang, results }) => {
    if (sessionStorage.getItem('e2e-seeded')) return
    sessionStorage.setItem('e2e-seeded', '1')
    localStorage.setItem('orbis-lang', lang)
    if (results) localStorage.setItem('orbis_results_guest', JSON.stringify(results))
  }, { lang, results })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  return errors
}

export const finished = (n) => Array.from({ length: n }, (_, i) => ({
  client_id: `seed${i}`, mode: 'flag', score: 50, correct: 8, total: 10, completed: true,
  duration_ms: 60000, details: {}, played_at: new Date(Date.now() - i * 3600e3).toISOString(),
}))
