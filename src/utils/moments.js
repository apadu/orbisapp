/**
 * What a match will be remembered for: up to three lines under the winner's name.
 * During the match the host keeps a short `log` in the shared state, one entry per round, without any
 * text in it; each player's browser turns it into words in its own language. The log comes from another
 * browser, so anything odd in it is skipped, never trusted.
 */
import { t } from '../i18n'

const SHOWN = 3
const list = (x) => (Array.isArray(x) ? x : [])
const str = (x) => String(x ?? '').slice(0, 60)
const pick = (all) => all.filter(Boolean).slice(0, SHOWN)

/** [id, n] with the highest count of at least `min`; nobody when several share it */
function most(ids, min) {
  const n = {}
  for (const id of ids) n[id] = (n[id] ?? 0) + 1
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])
  return top.length && top[0][1] >= min && top[0][1] !== top[1]?.[1] ? top[0] : null
}

const safely = (fn) => (g, ...rest) => {
  try {
    const inMatch = (id) => !!g.players?.[id]
    return pick(fn(g, inMatch, (id) => g.players[id].name, ...rest))
  } catch { return [] }
}

/** Don't Say What I Say. log: { [player]: { outcome, key, text } } per round */
export const duelMoments = safely((g, known, nameOf, show) => {
  const all = list(g.log).flatMap(r => Object.entries(r ?? {}).filter(([id]) => known(id)).map(([id, a]) => ({ ...a, id, r })))
  const twins = all.filter(a => a.outcome === 'same' && a.key)
    .map(a => ({ key: a.key, ids: all.filter(b => b.r === a.r && b.key === a.key && b.outcome === 'same').map(b => b.id) }))
    .sort((a, b) => b.ids.length - a.ids.length)[0]
  const made = all.filter(a => a.outcome === 'wrong' && a.text).at(-1)
  const again = all.find(a => a.outcome === 'used' && a.key)
  const nap = most(all.filter(a => a.outcome === 'none').map(a => a.id), 2)
  return [
    twins?.ids.length > 1 && { title: t('Telepathy'), text: t('{names} said the same thing: {x}', { names: twins.ids.map(nameOf).join(', '), x: show(twins.key) }) },
    made && { title: t('A geography of their own'), text: t('{p} wrote “{x}”', { p: nameOf(made.id), x: str(made.text) }) },
    nap && { title: t('Nap time'), text: t('{p} gave no answer {n} times', { p: nameOf(nap[0]), n: nap[1] }) },
    again && { title: t('Echo'), text: t('{p} repeated what had been said: {x}', { p: nameOf(again.id), x: show(again.key) }) },
  ]
})

/** The Bluffer. log: { lies: [{ text, authors, voters }], found: [players] } per round */
export const bluffMoments = safely((g, known, nameOf) => {
  const log = list(g.log)
  const lies = log.flatMap(r => list(r?.lies)).map(l => ({ text: str(l.text), authors: list(l.authors).filter(known), voters: list(l.voters).filter(known) })).filter(l => l.authors.length)
  const best = [...lies].sort((a, b) => b.voters.length - a.voters.length)[0]
  const twins = lies.find(l => l.authors.length > 1 && l !== best)
  const naive = most(lies.flatMap(l => l.voters), 2)
  const sharp = most(log.flatMap(r => list(r?.found)).filter(known), 2)
  const names = (ids) => ids.map(nameOf).join(', ')
  return [
    best?.voters.length > 0 && { title: t('Lie of the match'), text: t('“{x}”, by {names}. Victims: {victims}', { x: best.text, names: names(best.authors), victims: names(best.voters) }) },
    naive && { title: t('Believes anything'), text: t('{p} fell for {n} lies', { p: nameOf(naive[0]), n: naive[1] }) },
    sharp && { title: t('Lie detector'), text: t('{p} found the truth {n} times', { p: nameOf(sharp[0]), n: sharp[1] }) },
    twins && { title: t('Great minds lie alike'), text: t('{names} made up the same lie: {x}', { names: names(twins.authors), x: twins.text }) },
  ]
})

/** The Spy. log: { spy, outcome, country, votes: { [player]: suspect } } per round */
export const spyMoments = safely((g, known, nameOf, show) => {
  const log = list(g.log).filter(r => known(r?.spy))
  const votes = log.flatMap(r => Object.entries(r.votes ?? {}).filter(([a, b]) => known(a) && known(b)).map(([by, on]) => ({ by, on, hit: on === r.spy })))
  const free = log.filter(r => r.outcome === 'escaped').map(r => r.spy)
  const away = most(free, 2), once = free.at(-1)
  const late = log.findLast(r => r.outcome === 'guessed')
  const suspect = most(votes.filter(v => !v.hit).map(v => v.on), 2)
  const nose = most(votes.filter(v => v.hit).map(v => v.by), 2)
  return [
    away ? { title: t('Perfect cover'), text: t('{p} got away as the spy {n} times', { p: nameOf(away[0]), n: away[1] }) }
      : once && { title: t('Perfect cover'), text: t('{p} was the spy and nobody could prove it', { p: nameOf(once) }) },
    suspect && { title: t('The usual suspect'), text: t('{p} got {n} votes without being the spy', { p: nameOf(suspect[0]), n: suspect[1] }) },
    nose && { title: t('The detective'), text: t('{p} voted for the spy {n} times', { p: nameOf(nose[0]), n: nose[1] }) },
    late && { title: t('At the last second'), text: t('{p} was found out, but worked out the country: {x}', { p: nameOf(late.spy), x: show(late.country) }) },
  ]
})

/** World Conquest: read from the map itself (claims are kept in the order they were made) */
export const conquestMoments = safely((g, known, nameOf, show, areaOf) => {
  const claims = Object.entries(g.claims ?? {}).filter(([c, id]) => known(id) && areaOf[c])
  if (claims.length < 2) return []
  let run = { id: null, n: 0 }, best = run
  for (const [, id] of claims) { run = { id, n: id === run.id ? run.n + 1 : 1 }; if (run.n > best.n) best = run }
  const bySize = [...claims].sort((a, b) => areaOf[b[0]] - areaOf[a[0]])
  const took = ([c, id]) => t('{p} took {x}', { p: nameOf(id), x: show(c) })
  return [
    { title: t('The biggest catch'), text: took(bySize[0]) },
    Object.keys(g.players).length > 1 && best.n >= 4 && { title: t('On a roll'), text: t('{p} took {n} countries in a row', { p: nameOf(best.id), n: best.n }) },
    claims.length > 4 && { title: t('The smallest one'), text: took(bySize.at(-1)) },
    claims[0][0] !== bySize[0][0] && { title: t('First flag'), text: took(claims[0]) },
  ]
})
