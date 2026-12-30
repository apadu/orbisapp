import { useEffect, useMemo, useRef, useState } from 'react'
import { geoArea, geoCentroid, geoDistance } from 'd3-geo'
import HomeGlobe from './HomeGlobe'
import { resolveAlias, findClosestMatch, localName } from '../utils/aliases'
import { gameMeta } from '../utils/gameCatalog'
import { t, locale } from '../i18n'

/**
 * The homepage's first screen is a game: a country lights up on the globe, type its name.
 * Five countries a round. A taste of the site: nothing is saved and it gives no XP.
 */
const ROUND = 5
// big enough to recognise at this size; a round opens with one from the first list
const EASY = ['Italy', 'Brazil', 'Egypt', 'Australia', 'India', 'United States of America', 'Mexico', 'Argentina', 'Spain', 'Japan', 'France', 'Canada', 'China', 'South Africa']
const MORE = ['Turkey', 'Mongolia', 'Peru', 'Madagascar', 'Norway', 'Algeria', 'Kazakhstan', 'Iran', 'Thailand', 'Sweden', 'Indonesia', 'Saudi Arabia', 'Colombia', 'Nigeria', 'Ethiopia', 'Pakistan',
  'Chile', 'Finland', 'Ukraine', 'Poland', 'Kenya', 'Morocco', 'Vietnam', 'Philippines', 'Libya', 'Bolivia', 'Venezuela', 'Angola', 'Myanmar', 'Papua New Guinea', 'Germany', 'Romania', 'Namibia', 'Afghanistan', 'New Zealand']
const DIRS = () => [t('north'), t('north-east'), t('east'), t('south-east'), t('south'), t('south-west'), t('west'), t('north-west')]
const VERDICTS = () => [t('Next time'), t('It\'s a start'), t('Warming up'), t('You\'ve got the fever'), t('High fever'), t('You know them all')]
const RAD = Math.PI / 180

const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
function newRound(names, last = []) {
  const ok = (n) => names.includes(n) && !last.includes(n)
  const first = shuffle(EASY.filter(ok))[0]
  return [first, ...shuffle([...EASY, ...MORE].filter(n => ok(n) && n !== first))].filter(Boolean).slice(0, ROUND)
}
/** The middle of a country's main body: France without Guiana, the US without Alaska */
function middle(f) {
  const g = f.geometry
  if (g.type !== 'MultiPolygon') return geoCentroid(f)
  let best = null, area = -1
  for (const coordinates of g.coordinates) { const p = { type: 'Polygon', coordinates }, a = geoArea(p); if (a > area) { area = a; best = p } }
  return geoCentroid(best)
}
function bearing([x1, y1], [x2, y2]) {
  const [a, b, d] = [y1 * RAD, y2 * RAD, (x2 - x1) * RAD]
  return (Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) / RAD + 360) % 360
}

function RoundStamp({ score }) {
  const date = new Date().toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
  return (
    <svg className="hn-stamp" role="img" aria-label={`${score}/${ROUND}`} viewBox="0 0 230 230">
      <defs><path id="hn-arc-a" d="M31 115a84 84 0 1 1 168 0" /><path id="hn-arc-b" d="M18 115a97 97 0 0 0 194 0" /></defs>
      <g fill="none" stroke="currentColor"><circle cx="115" cy="115" r="110" strokeWidth="6" /><circle cx="115" cy="115" r="102" strokeWidth="2" /><circle cx="115" cy="115" r="72" strokeWidth="3" /></g>
      <g fill="currentColor" textAnchor="middle">
        <text className="hn-stamp-ring"><textPath href="#hn-arc-a" startOffset="50%">GEOFEVERR</textPath></text>
        <text className="hn-stamp-ring"><textPath href="#hn-arc-b" startOffset="50%">★ ★ ★</textPath></text>
        <text className="hn-stamp-score" x="115" y="127">{score}/{ROUND}</text>
        <text className="hn-stamp-date" x="115" y="152">{date}</text>
      </g>
    </svg>
  )
}

export default function HomeQuestion({ countries, gameCountries, onSelectMode }) {
  const names = useMemo(() => gameCountries.map(f => f.properties.NAME), [gameCountries])
  const byName = useMemo(() => Object.fromEntries(gameCountries.map(f => [f.properties.NAME, f])), [gameCountries])
  const [round, setRound] = useState(() => newRound(names))
  const [i, setI] = useState(0)
  const [answers, setAnswers] = useState([])         // true = named, false = shown
  const [text, setText] = useState('')
  const [msg, setMsg] = useState(null)               // { kind: 'ok' | 'bad' | 'plain', text }
  const wait = useRef(0)
  const input = useRef(null)
  const over = i >= ROUND
  const locked = answers.length > i
  useEffect(() => { if (!round.length && names.length) setRound(newRound(names)) }, [names, round.length])
  useEffect(() => () => clearTimeout(wait.current), [])

  const target = over ? null : byName[round[i]] ?? null
  const center = useMemo(() => (target ? middle(target) : null), [target])
  const solved = useMemo(() => round.filter((_, k) => answers[k] && (over || k < i)).map(n => byName[n]), [round, answers, i, over, byName])

  const answer = (ok) => {
    const name = localName(round[i])
    setAnswers(a => [...a, ok]); setText('')
    setMsg(ok ? { kind: 'ok', text: t('Yes, {c}!', { c: name }) } : { kind: 'plain', text: t('It was {c}.', { c: name }) })
    wait.current = setTimeout(() => { setMsg(null); setI(x => x + 1) }, ok ? 1000 : 1900)
  }
  const guess = (e) => {
    e.preventDefault()
    const typed = text.trim()
    if (!typed || locked || !target) return
    const name = resolveAlias(typed, names) ?? findClosestMatch(typed, names)
    if (name === round[i]) { answer(true); return }
    if (!name) { setMsg({ kind: 'bad', text: t('That isn\'t a country we know — check the spelling.') }); return }
    const from = middle(byName[name])
    const km = Math.max(50, Math.round(geoDistance(from, center) * 6371 / 50) * 50)
    setMsg({ kind: 'bad', text: t('Not {c}. From there, go {km} km {dir}.', { c: localName(name), km: km.toLocaleString(locale), dir: DIRS()[Math.round(bearing(from, center) / 45) % 8] }) })
    setText('')
  }
  const again = () => { setRound(newRound(names, round)); setI(0); setAnswers([]); setMsg(null) }

  const score = answers.filter(Boolean).length
  const missed = round.filter((_, k) => answers[k] === false).map(localName)

  return (
    <section className="hn-hero">
      <div className="hn-ask">
        {!over ? (
          <>
            <h1>{t('What country is this?')}</h1>
            <form onSubmit={guess}>
              <input ref={input} id="home-answer" value={text} onChange={e => setText(e.target.value)} placeholder={t('Type the country\'s name')} aria-label={t('Type the country\'s name')}
                autoComplete="off" autoCapitalize="words" spellCheck={false} enterKeyHint="send" />
              {/* keeps the cursor (and the phone's keyboard) in the box */}
              <button className="hn-btn hn-btn-go" onMouseDown={e => e.preventDefault()}>{t('Guess')}</button>
            </form>
            <p role="status" className={`hn-msg ${msg?.kind ?? ''}`}>{msg?.text ?? (i ? t('Next one: which country is orange now?') : t('Name the orange country. Five in a row.'))}</p>
            <ol className="hn-track">
              {Array.from({ length: ROUND }, (_, k) => (
                <li key={k} className={answers[k] === true ? 'ok' : answers[k] === false ? 'no' : k === i ? 'now' : ''}>{k < answers.length ? localName(round[k]) : k + 1}</li>
              ))}
            </ol>
            <button className="hn-text-btn" onMouseDown={e => e.preventDefault()} onClick={() => { if (!locked && target) answer(false) }}>{t('I don\'t know, show me')}</button>
          </>
        ) : (
          <>
            <div className="hn-verdict"><RoundStamp score={score} /><h1>{VERDICTS()[score]}</h1></div>
            <p className="hn-lead">{missed.length ? t('You missed: {list}.', { list: missed.join(', ') }) : t('Five out of five. Now try all of them.')}</p>
            <div className="hn-actions">
              <button className="hn-btn hn-btn-go" onClick={() => onSelectMode('spotlight')}>{t('Play the full game: {g}', { g: gameMeta('spotlight').label })}</button>
              <button className="hn-btn hn-btn-line" onClick={again}>{t('Five more countries')}</button>
            </div>
          </>
        )}
      </div>
      <HomeGlobe countries={countries} target={target} center={center} solved={solved} label={t('A globe with the country to guess in orange')} />
    </section>
  )
}
