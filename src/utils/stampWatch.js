/**
 * Notices new passport stamps. After a game that can earn one ends (and is uploaded), it asks
 * the server again and announces anything new or upgraded: a toast, and a refresh of the passport.
 * Visas need no server: they're worked out from the results before and after the game.
 */
import { subscribeResults, loadResults, getCurrentUserId } from './results'
import { fetchStamps, STAMP_BY_ID } from './stamps'
import { addFresh } from './fresh'
import { computeVisas, computeRegionalVisas } from './visas'

const listeners = new Set()
export function subscribeStamps(fn) { listeners.add(fn); return () => listeners.delete(fn) }

const toastListeners = new Set()
export function subscribeStampToasts(fn) { toastListeners.add(fn); return () => toastListeners.delete(fn) }

function announceWin(e) {
  addFresh(e.stamp ? `stamp:${e.stamp}` : `visa:${e.visa.id}`, e.tier)
  for (const fn of toastListeners) fn(e)
}

/** Did the newest game earn a visa, or a better one? */
function checkVisas(results) {
  const top = results[0]
  const now = computeVisas(results), visa = now.find(v => v.games.includes(top.mode))
  if (!visa) return
  const before = computeVisas(results.slice(1))
  const old = before.find(v => v.id === visa.id).tier
  if (visa.tier > old) announceWin({ visa: { id: visa.id, code: visa.code, page: visa.page }, tier: visa.tier, upgraded: old > 0 })
  const wasRegion = computeRegionalVisas(before)
  computeRegionalVisas(now).forEach((r, i) => {
    if (r.tier > wasRegion[i].tier) announceWin({ visa: { id: r.id, region: r.name }, tier: r.tier, upgraded: wasRegion[i].tier > 0 })
  })
}

let known = null            // { stamp: tier } as last seen
let lastTop = null          // newest result already looked at
const STAMP_MODES = new Set([...Object.keys(STAMP_BY_ID), 'daily-quiz', 'duel'])

async function refresh(announce) {
  const uid = getCurrentUserId()
  if (!uid) { known = null; return }
  let rows
  try { rows = await fetchStamps(uid) } catch { return }
  const now = Object.fromEntries(rows.map(r => [r.stamp, r.tier]))
  if (announce && known) {
    for (const r of rows) {
      if ((known[r.stamp] ?? 0) < r.tier) announceWin({ stamp: r.stamp, tier: r.tier, upgraded: !!known[r.stamp] })
    }
  }
  known = now
  for (const fn of listeners) fn()
}

let started = false
export function startStampWatch() {
  if (started || typeof window === 'undefined') return
  started = true
  lastTop = loadResults()[0]?.client_id ?? null
  subscribeResults(() => {
    const top = loadResults()[0]
    if (!top || top.client_id === lastTop) return
    lastTop = top.client_id
    // only a game that has just ended, not older ones arriving from the account
    if (top.completed && Date.now() - new Date(top.played_at).getTime() < 60_000) checkVisas(loadResults())
    if (!STAMP_MODES.has(top.mode) || !top.completed) return
    if (known === null) { refresh(false).then(() => setTimeout(() => refresh(true), 2500)); return }
    setTimeout(() => refresh(true), 2500)   // give the upload a moment to land
  })
  // the baseline for whoever is signed in
  setTimeout(() => refresh(false), 3000)
}
