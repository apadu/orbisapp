/**
 * Questions for class mode. A question travels as { kind, key, quiz? } and nothing else: each
 * browser shows it, and reads the typed answer, in its own language.
 *   flag · map · by-capital   key = the country to name
 *   capital                   key = the country whose capital is asked for
 *   sub                       key = a county, state… of `quiz` (see data/countryMaps)
 *   text                      a teacher's own: { text, answers, pic? }. The answers stay on the
 *                             teacher's side (see forClass) until they're shown to everyone
 */
import { geoArea } from 'd3-geo'
import { COUNTRY_INFO } from './countryInfo'
import { CAPITALS } from './capitals'
import { localName, resolveAlias } from './aliases'
import { capName, capitalAnswers } from '../i18n/names'
import { COUNTRY_MAP_QUIZZES } from '../data/countryMaps'
import { divName } from '../components/countryMap/useCountryMap'
import { inSiteLang } from './answerLang'
import { norm } from '../quizzes/tableQuizzes'
import { shuffle } from '../quizzes/globeGames'
import { isRo, t } from '../i18n'

export const TOPICS = [
  { id: 'flag', label: () => t('Flags') },
  { id: 'map', label: () => t('Countries on the map') },
  { id: 'capital', label: () => t('Capitals') },
  { id: 'by-capital', label: () => t('Countries by Capital') },
  { id: 'sub', label: () => t('The map of one country') },
  { id: 'own', label: () => t('My quizzes') },
]
export const AREAS = ['World', 'Europe', 'Asia', 'Africa', 'Americas', 'Oceania']
const MIN_KM2 = 400                                     // smaller ones can't be seen on the map
// flags nobody can tell apart on a screen: either answer is right
const TWINS = { Romania: 'Chad', Chad: 'Romania', Indonesia: 'Monaco', Monaco: 'Indonesia' }

const countries = (features) => features.map(f => f.properties.NAME).filter(n => COUNTRY_INFO[n])
const divisions = (quiz) => { const q = COUNTRY_MAP_QUIZZES[quiz]; return q.map.divisions.filter(d => q.kind === 'divisions' || d.seat) }

export function makeQuestions({ topic, area, quiz, n }, features) {
  if (topic === 'sub') return shuffle(divisions(quiz)).slice(0, n).map(d => ({ kind: 'sub', quiz, key: d.id }))
  const size = Object.fromEntries(features.map(f => [f.properties.NAME, f]))
  const pool = countries(features).filter(c => (area === 'World' || COUNTRY_INFO[c].continent === area)
    && (topic !== 'map' || geoArea(size[c]) * 6371 ** 2 > MIN_KM2)
    && (!topic.includes('capital') || (CAPITALS[c] && norm(CAPITALS[c][0]) !== norm(c))))
  return shuffle(pool).slice(0, n).map(key => ({ kind: topic, key }))
}

const division = (q) => COUNTRY_MAP_QUIZZES[q.quiz]?.map.divisions.find(d => d.id === q.key)
const isSeat = (q) => COUNTRY_MAP_QUIZZES[q.quiz]?.kind === 'seats'

/** What the class gets to see of a question before the answer */
export const forClass = ({ answers: _secret, ...q }) => q

/** Typed text compared loosely: case, accents, spaces and dashes don't count. Numbers: 1.200 = 1200, 1,5 = 1.5 */
export function textKey(s) {
  const v = String(s ?? '').trim()
  if (/^[+\-−]?\d[\d\s.,]*$/.test(v)) {
    const n = v.replace(/−/, '-').replace(/^\+/, '').replace(/[.,]$/, '')
    return /^-?\d{1,3}([\s.,]\d{3})+$/.test(n) ? n.replace(/[\s.,]/g, '') : n.replace(/\s/g, '').replace(',', '.')
  }
  return norm(v) || v.toLowerCase().replace(/\s+/g, '')       // other alphabets have no a–z left
}

/** What's asked, in words (the picture is in classroom/Question.jsx) */
export function promptOf(q) {
  if (q.kind === 'text') return q.text
  if (q.kind === 'flag') return t('Whose flag is this?')
  if (q.kind === 'map') return t('What country is this?')
  if (q.kind === 'capital') return t('What is the capital of {country}?', { country: localName(q.key) })
  if (q.kind === 'by-capital') return t('{capital} is the capital of…', { capital: capName(CAPITALS[q.key][0]) })
  const d = division(q)
  return isSeat(q) ? t('{region}: what is its capital?', { region: d ? divName(d) : '' }) : t('What is the orange region called?')
}
/** The answer that `key` stands for, in the site language */
export function answerOf(q, key = q.key) {
  if (q.kind === 'text') return key ?? q.answers?.[0] ?? ''
  if (q.kind === 'capital') return CAPITALS[key] ? capName(CAPITALS[key][0]) : ''
  if (q.kind !== 'sub') return localName(key)
  const d = division({ ...q, key })
  return !d ? '' : isSeat(q) ? (isRo && d.seatRo) || d.seat : divName(d)
}

let capitalIndex = null
const subIndex = {}
const add = (m, text, key) => { const k = norm(text); if (k) m.set(k, [...new Set([...(m.get(k) ?? []), key])]) }

/** Typed text → the keys it can stand for; [] when it isn't the name of anything that could be asked */
export function readAnswer(q, typed, features) {
  if (q.kind === 'text') return [typed.trim()]                // only the teacher's side knows what's right
  if (q.kind === 'capital') {
    if (!capitalIndex) {
      capitalIndex = new Map()
      for (const [c, caps] of Object.entries(CAPITALS)) for (const a of capitalAnswers(caps)) add(capitalIndex, a, c)
    }
    return capitalIndex.get(norm(typed)) ?? []
  }
  if (q.kind === 'sub') {
    const m = subIndex[q.quiz] ??= (() => {
      const out = new Map(), seat = isSeat(q)
      for (const d of divisions(q.quiz)) {
        const all = seat
          ? inSiteLang([d.seat, ...(d.seatRo ? [d.seatRo] : []), ...(d.seatAlt ?? [])], { en: d.seat, ro: d.seatRo ?? d.seat })
          : inSiteLang([d.name, ...(d.ro ? [d.ro] : []), ...(d.alt ?? [])], { en: d.name, ro: d.ro ?? d.name })
        for (const a of all) add(out, a, d.id)
      }
      return out
    })()
    return m.get(norm(typed)) ?? []
  }
  const c = resolveAlias(typed, countries(features))
  return c ? [c] : []
}

export const isRight = (q, keys) => Array.isArray(keys) && (q.kind === 'text' ? !!q.answers?.some(a => textKey(a) === textKey(keys[0])) : keys.includes(q.key) || (q.kind === 'flag' && keys.includes(TWINS[q.key])))
