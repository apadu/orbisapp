import { useEffect, useMemo, useState } from 'react'
import { QUIZ_ITEMS, summarize } from './QuizHub'
import HomeQuestion from './HomeQuestion'
import HomeThumb from './HomeThumb'
import FlagImg from './FlagImg'
import { InfoLinks, CONTACT_EMAIL } from './InfoPage'
import AccountNudge from './AccountNudge'
import { useCountryMap } from './countryMap/useCountryMap'
import { useAuth } from '../auth/AuthContext'
import { COUNTRY_PAGES, countryGame, countryName } from '../data/countryPages'
import { COUNTRY_MAP_QUIZZES } from '../data/countryMaps'
import { dailyNumber, dailyQuizFor, msToNextDaily } from '../quizzes/daily'
import { gridNumber, gridFor, criterion } from '../quizzes/countryGrid'
import { COUNTRY_INFO } from '../utils/countryInfo'
import { loadResults, subscribeResults } from '../utils/results'
import { gameMeta, GAME_CATALOG } from '../utils/gameCatalog'
import { dayNumber, groupOf, randomGame } from '../utils/gameRegistry'
import { findRoom, cleanCode } from '../utils/findRoom'
import { computeVisas } from '../utils/visas'
import { localName } from '../utils/aliases'
import { t, continentName, locale, isRo } from '../i18n'

// The multiplayer games, newest first
const MULTIPLAYER = [
  { id: 'spy', players: '3–8', title: () => t('The Spy'), desc: () => t('Everyone knows the secret country except one of you.') },
  { id: 'bluff', players: '3–8', title: () => t('The Bluffer'), desc: () => t('Make up fake answers, fool your friends, find the truth.') },
  { id: 'conquest', players: '2–6', title: () => t('World Conquest'), desc: () => t('Paint the globe in your colour, one country at a time.') },
  { id: 'duel', players: '2–8', title: () => t('Don\'t Say What I Say'), desc: () => t('Name a country nobody else names.') },
]

function useResults() {
  const [results, setResults] = useState(loadResults)
  useEffect(() => subscribeResults(() => setResults(loadResults())), [])
  return results
}

/** The country of the day (the same for everyone): a page with a map of its counties or states */
const MAP_PAGES = Object.keys(COUNTRY_PAGES).filter(id => COUNTRY_PAGES[id].games?.some(g => COUNTRY_MAP_QUIZZES[g]?.kind === 'divisions'))
const STEP = 23      // walks through the whole list before repeating
function countryOfTheDay() {
  let step = STEP
  while (MAP_PAGES.length % step === 0) step++
  const id = MAP_PAGES[(dayNumber() * step) % MAP_PAGES.length]
  return { id, game: COUNTRY_PAGES[id].games.find(g => COUNTRY_MAP_QUIZZES[g]?.kind === 'divisions') }
}

function DayMap({ map, name }) {
  const { drawn } = useCountryMap(map)
  if (!drawn) return <div className="hn-map" />
  const every = Math.max(3, Math.round(drawn.subs.length / 5))
  return (
    <svg className="hn-map" viewBox={`0 0 ${drawn.W} ${drawn.H}`} role="img" aria-label={name}>
      {drawn.subs.map((s, i) => <path key={s.id} d={s.d} className={i % every === 1 ? 'on' : ''} />)}
    </svg>
  )
}

function Daily({ results, onDailyQuiz }) {
  const n = dailyNumber()
  const quiz = useMemo(() => dailyQuizFor(n), [n])
  const played = results.find(r => r.mode === 'daily-quiz' && r.details?.day === n)
  const min = Math.max(1, Math.round(msToNextDaily() / 60000))
  if (!quiz) return null
  return (
    <div className="hn-row">
      <div className="hn-picture"><HomeThumb id={quiz.quizId} /></div>
      <div className="hn-side">
        <p className="hn-over">{t('Daily Fever')}, {new Date().toLocaleDateString(locale, { day: 'numeric', month: 'long' })}</p>
        <h2 className="hn-h2">{quiz.title}{quiz.region !== 'World' ? ` · ${continentName(quiz.region)}` : ''}</h2>
        <p className="hn-lead">{played ? t('Today you got {s}.', { s: `${played.correct}/${played.total}` }) : t('One try a day. The same quiz for everyone.')}</p>
        <div className="hn-actions">
          <button className={`hn-btn ${played ? 'hn-btn-line' : 'hn-btn-ink'}`} onClick={onDailyQuiz}>{played ? t('See your result') : t('Play today\'s quiz')}</button>
          <span className="hn-aside">{t('New quiz in {h}h {m}m', { h: Math.floor(min / 60), m: min % 60 })}</span>
        </div>
      </div>
    </div>
  )
}

function Grid({ results, countryNames, onSelectMode }) {
  const n = gridNumber()
  const board = useMemo(() => { const names = countryNames.filter(c => COUNTRY_INFO[c]); return names.length ? gridFor(n, names) : null }, [n, countryNames])
  const played = results.find(r => r.mode === 'country-grid' && r.details?.day === n)
  const cells = played?.details?.cells ?? []
  if (!board) return null
  return (
    <div className="hn-row hn-row-line">
      <div className="hn-side">
        <h2 className="hn-h2 hn-h2-s">{t('Country Grid')}</h2>
        <p className="hn-lead">{played ? t('Today you got {s}.', { s: `${played.correct}/9` }) : t('One country in each square, right for both its row and its column.')}</p>
        <button className="hn-btn hn-btn-line" onClick={() => onSelectMode('country-grid')}>{played ? t('See your result') : t('Fill today\'s grid')}</button>
      </div>
      <button className="hn-grid" onClick={() => onSelectMode('country-grid')} aria-label={t('Fill today\'s grid')}>
        <span />
        {board.cols.map(id => <b key={id}>{criterion(id).label()}</b>)}
        {board.rows.map((id, r) => [<b key={id} className="row">{criterion(id).label()}</b>, ...board.cols.map((c, k) => { const got = cells[r * 3 + k]; return <i key={c} className={got ? 'on' : ''}>{got ? localName(got) : ''}</i> })])}
      </button>
    </div>
  )
}

function Friends({ onSelectMode }) {
  const [code, setCode] = useState('')
  const [state, setState] = useState('')      // '' · 'looking' · 'none'
  const join = async (e) => {
    e.preventDefault()
    if (code.length !== 5 || state === 'looking') return
    setState('looking')
    const link = await findRoom(code)
    if (link) window.location.assign(link); else setState('none')
  }
  return (
    <section className="hn-band hn-night">
      <div className="hn-in hn-friends">
        <div>
          <h2 className="hn-h2">{t('Play with friends')}</h2>
          <p className="hn-lead">{t('Open a room and send them the code. They join without an account.')}</p>
        </div>
        <form onSubmit={join}>
          <label htmlFor="home-code">{t('Got a code?')}</label>
          <input id="home-code" value={code} onChange={e => { setCode(cleanCode(e.target.value)); setState('') }} placeholder="K7PQ2" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          <button className="hn-btn hn-btn-paper" disabled={code.length !== 5 || state === 'looking'}>{t('Join')}</button>
          <p role="status">{state === 'looking' ? t('Looking for the room…') : state === 'none' ? t('There\'s nobody in that room. Check the code.') : ''}</p>
        </form>
      </div>
      <ul className="hn-board">
        {MULTIPLAYER.map(m => (
          <li key={m.id}><button onClick={() => onSelectMode(m.id)}>
            <b>{m.title()}</b><span>{m.desc()}</span><em>{t('{n} players', { n: m.players })}</em>
          </button></li>
        ))}
      </ul>
      <p className="hn-in hn-class">{t('Are you a teacher?')} <a href="/class" onClick={e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); onSelectMode('class') }}>{t('Play with the whole class')}</a></p>
    </section>
  )
}

/** For returning players: the last games they played, with their best score */
function Continue({ results, onSelectMode }) {
  const stats = useMemo(() => summarize(results), [results])
  const recent = useMemo(() => [...new Set(results.map(r => r.mode))].filter(m => m !== 'daily-quiz' && m !== 'country-grid' && groupOf(m)).slice(0, 4), [results])
  if (!recent.length) return null
  const best = (id) => {
    const st = stats[id]
    if (!st) return ''
    const unit = GAME_CATALOG[id]?.unit
    return unit ? `${st.best} ${unit.toLowerCase()}` : `${st.bestCorrect}/${st.bestTotal}`
  }
  return (
    <section className="hn-band hn-continue">
      <div className="hn-in">
        <div className="hn-headline">
          <h2 className="hn-h2 hn-h2-s">{t('Continue playing')}</h2>
          <button className="hn-text-btn" onClick={() => { const g = randomGame(); if (g) onSelectMode(g.id) }}>{t('Surprise me')}</button>
        </div>
        <ul>
          {recent.map(id => (
            <li key={id}><button onClick={() => onSelectMode(id)}>
              <HomeThumb id={id} />
              <b>{QUIZ_ITEMS.find(q => q.id === id)?.label ?? gameMeta(id).label}</b>
              <span>{t('Best')} {best(id)}</span>
            </button></li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function CountryDay({ onSelectMode }) {
  const { id, game } = useMemo(countryOfTheDay, [])
  const page = COUNTRY_PAGES[id].page
  return (
    <section className="hn-band hn-sea">
      <div className="hn-in hn-row">
        <div className="hn-side">
          <p className="hn-over">{t('Country of the day')}</p>
          <h2 className="hn-h2 hn-h2-xl">{countryName(id)}</h2>
          <p className="hn-lead">{isRo ? page.tagline.ro : page.tagline.en}</p>
          <div className="hn-actions">
            <button className="hn-btn hn-btn-ink" onClick={() => onSelectMode(game)}>{countryGame(game)?.label ?? COUNTRY_MAP_QUIZZES[game].title}</button>
            <button className="hn-text-btn" onClick={() => onSelectMode('countries')}>{t('All {n} countries', { n: Object.keys(COUNTRY_PAGES).length })}</button>
          </div>
        </div>
        <button className="hn-map-btn" onClick={() => onSelectMode(id)} aria-label={countryName(id)}><DayMap map={COUNTRY_MAP_QUIZZES[game].map} name={countryName(id)} /></button>
      </div>
    </section>
  )
}

function Passport({ results, onProfile }) {
  const { user, backendEnabled, openAuth } = useAuth()
  const visas = useMemo(() => computeVisas(results), [results])
  const have = visas.filter(v => v.tier).sort((a, b) => (a.date < b.date ? 1 : -1))
  const guest = !user && backendEnabled
  const tiers = [[1, t('Tourist'), t('Finish one of a country\'s games')], [2, t('Residence'), t('Finish them all')], [3, t('Citizenship'), t('All of them without a mistake')]]
  return (
    <section className="hn-band hn-passport">
      <div className="hn-in hn-row">
        <div className="hn-side">
          <h2 className="hn-h2">{t('Your passport')}</h2>
          <p className="hn-lead">{have.length ? t('You have visas for {n} of {total} countries.', { n: have.length, total: visas.length }) : t('Finish a country\'s games and its visa goes in here.')}</p>
          <div className="hn-actions">
            <button className="hn-btn hn-btn-gold" onClick={guest ? openAuth : onProfile}>{guest ? t('Get a free passport') : t('Open your passport')}</button>
            {guest && <button className="hn-text-btn" onClick={onProfile}>{t('Take a look inside')}</button>}
          </div>
        </div>
        <div className="hn-page">
          <div className="hn-visas">
            {have.length
              ? have.slice(0, 4).map(v => <span key={v.id} className={`tier${v.tier}`}><FlagImg emoji={v.page.flag} /><b>{countryName(v.id)}</b></span>)
              : <p>{t('Your first visa goes here')}</p>}
          </div>
          <dl>
            {tiers.map(([k, name, how]) => <div key={k}><dt>{name}{have.length > 0 && <span>{visas.filter(v => v.dates[k]).length}</span>}</dt><dd>{how}</dd></div>)}
          </dl>
        </div>
      </div>
    </section>
  )
}

export default function HomePage({ countries, gameCountries, countryNames, onSelectMode, onProfile, onDailyQuiz, onOpenInfo }) {
  const results = useResults()
  return (
    <main className="home-overlay hn">
      <HomeQuestion countries={countries} gameCountries={gameCountries} onSelectMode={onSelectMode} />
      <section className="hn-band hn-card">
        <div className="hn-in">
          <AccountNudge />
          <Daily results={results} onDailyQuiz={onDailyQuiz} />
          <Grid results={results} countryNames={countryNames} onSelectMode={onSelectMode} />
        </div>
      </section>
      <Continue results={results} onSelectMode={onSelectMode} />
      <Friends onSelectMode={onSelectMode} />
      <CountryDay onSelectMode={onSelectMode} />
      <Passport results={results} onProfile={onProfile} />
      <footer className="hn-foot">
        <InfoLinks onOpen={onOpenInfo} />
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </footer>
    </main>
  )
}
