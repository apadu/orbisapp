import { useEffect, useMemo, useState } from 'react'
import { QUIZ_ITEMS, QuizTile, summarize } from './QuizHub'
import { COUNTRY_PAGE_IDS } from '../data/countryPages'
import { useAuth } from '../auth/AuthContext'
import { loadResults, subscribeResults } from '../utils/results'
import { gameMeta } from '../utils/gameCatalog'
import { dailyNumber, dailyQuizFor } from '../quizzes/daily'
import { gridNumber } from '../quizzes/countryGrid'
import { useQuizOverview } from '../utils/quizOverview'
import Icon from './Icon'
import { InfoLinks } from './InfoPage'
import AccountNudge from './AccountNudge'
import { t, continentName } from '../i18n'

import { GLOBE_ROWS as ROWS, GAME_GROUPS, gamesOfTheDay, randomGame, groupOf } from '../utils/gameRegistry'

// First visit: four easy ways in (replaced by the most played quizzes once there's data)
const STARTERS = ['flag', 'capital', 'mystery', 'tripoints-1']
const tileItem = (id) => QUIZ_ITEMS.find(q => q.id === id) ?? { id, label: gameMeta(id).label }

function useResults() {
  const [results, setResults] = useState(loadResults)
  useEffect(() => subscribeResults(() => setResults(loadResults())), [])
  return results
}

export default function HomePage({ onSelectMode, onDailyQuiz, onOpenInfo }) {
  const auth = useAuth()
  const results = useResults()
  const stats = useMemo(() => summarize(results), [results])

  // Section cards: Globe · Name them all · Quizzes · Countries
  const sections = useMemo(() => {
    const ids = (g) => g.id === 'quizzes' ? QUIZ_ITEMS.map(q => q.id)
      : ROWS.filter(r => g.rows?.includes(r.id)).flatMap(r => r.items.map(i => i.id))
    return ['globe', 'nameall', 'quizzes', 'countries'].map(id => {
      const g = GAME_GROUPS.find(x => x.id === id)
      if (id === 'countries') return { ...g, count: t('{n} countries', { n: COUNTRY_PAGE_IDS.size }), total: 0 }
      const list = ids(g)
      return { ...g, count: t('{n} games', { n: list.length }), total: list.length, played: list.filter(m => stats[m]).length }
    })
  }, [stats])
  const name = auth.profile?.username
  const isNew = results.length === 0

  const recent = useMemo(() => {
    const out = []
    // only games still on the site
    for (const r of results) { if (!out.includes(r.mode) && r.mode !== 'daily-quiz' && groupOf(r.mode)) out.push(r.mode); if (out.length >= 4) break }
    return out
  }, [results])

  const overview = useQuizOverview()
  const today = dailyNumber()
  const todaysGames = useMemo(() => gamesOfTheDay(), [today]) // eslint-disable-line react-hooks/exhaustive-deps
  const dailyInfo = useMemo(() => dailyQuizFor(today), [today])
  const dailyPlayed = results.find(r => r.mode === 'daily-quiz' && r.details?.day === today)
  const gridDay = gridNumber()
  const gridPlayed = results.find(r => r.mode === 'country-grid' && r.details?.day === gridDay)
  // "Start here" for newcomers (popular quizzes when we know them), "Continue" for everyone else
  const picks = useMemo(() => {
    if (!isNew) return recent
    const popular = Object.entries(overview).filter(([id, o]) => o.playsWeek > 0 && QUIZ_ITEMS.some(q => q.id === id))
      .sort((a, b) => b[1].playsWeek - a[1].playsWeek).map(([id]) => id)
    return [...new Set([...popular, ...STARTERS])].slice(0, 4)
  }, [isNew, recent, overview])

  return (
    <div className="home-overlay hp">
      {/* ── Hero: one clear first step ── */}
      <section className="hp-hero">
        <div className="hp-hero-text">
          <p className="hp-greet">
            {name ? t('Welcome back, {name}', { name: name }) : isNew ? t('Welcome to GeoFeverr') : t('Welcome back, explorer')}
          </p>
          <h1 className="hp-title">{t('Geography fever.')}<br /><span>{t('No cure.')}</span></h1>
          <p className="hp-tagline">{t('Play your way around the world: collect stamps and visas, and see how many countries you can conquer.')}</p>
          <div className="hp-ctas">
            <button className="hp-cta-primary" onClick={() => onSelectMode('mystery')}>
              {t('Guess the Mystery Country')} <Icon name="arrow" size={18} />
            </button>
            <button className="hp-cta-secondary" onClick={onDailyQuiz}>
              {dailyPlayed ? <><Icon name="check" size={18} /> {t('Today\'s fever: {s}', { s: `${dailyPlayed.correct}/${dailyPlayed.total}` })}</> : <><Icon name="calendar" size={18} /> {t('Daily Fever')}</>}
            </button>
          </div>
          {dailyInfo && (
            <p className="hp-daily-line">
              <span className="hp-daily-num">{t('Daily Fever')} #{dailyInfo.day}</span>
              {dailyInfo.title}{dailyInfo.region !== 'World' ? ` · ${continentName(dailyInfo.region)}` : ''}
            </p>
          )}
          <div className="hp-cards">
          {/* Multiplayer: a compact card under the main buttons */}
          <button className="hp-duel" onClick={() => onSelectMode('duel')}>
            <span className="hp-duel-icon"><Icon name="people" size={20} /></span>
            <span className="hp-duel-body">
              <span className="hp-duel-kicker">{t('Play with friends')} <span className="hp-duel-new">{t('New')}</span></span>
              <span className="hp-duel-title">{t('Don\'t Say What I Say')}</span>
            </span>
            <Icon name="arrow" size={16} />
          </button>
          {/* The daily Country Grid */}
          <button className="hp-duel hp-grid" onClick={() => onSelectMode('country-grid')}>
            <span className="hp-duel-icon"><Icon name="grid" size={20} /></span>
            <span className="hp-duel-body">
              <span className="hp-duel-kicker">{t('Country Grid')} #{gridDay} {!gridPlayed && <span className="hp-duel-new">{t('New')}</span>}</span>
              <span className="hp-duel-title">{gridPlayed ? t('Today: {s}', { s: `${gridPlayed.correct}/9` }) : t('Play today\'s grid')}</span>
            </span>
            {gridPlayed ? <Icon name="check" size={16} /> : <Icon name="arrow" size={16} />}
          </button>
          </div>
        </div>
      </section>

      <AccountNudge />

      {/* ── Start here / Continue ── */}
      {picks.length > 0 && (
        <section className="hp-picks">
          <div className="hp-picks-head">
            <h2>{isNew ? t('Start here') : t('Continue playing')}</h2>
            <button className="pp-link" onClick={() => onSelectMode('quiz-hub')}>{t('All quizzes →')}</button>
          </div>
          <div className="qh-grid hp-picks-grid">
            {picks.map(id => <QuizTile key={id} item={tileItem(id)} st={stats[id]} onSelect={onSelectMode} rating={overview[id]} />)}
          </div>
        </section>
      )}

      {/* ── Games of the day: ten picks, the same for everyone today ── */}
      <section className="hp-today">
        <div className="hp-picks-head">
          <h2>{t('Games of the day')}</h2>
          <button className="hp-random-btn" onClick={() => { const g = randomGame(); if (g) onSelectMode(g.id) }}>
            <Icon name="dice" size={16} /> {t('Surprise me')}
          </button>
        </div>
        <div className="hp-today-grid">
          {todaysGames.map((g, i) => {
            const sec = GAME_GROUPS.find(x => x.id === g.group)
            return (
              <button key={g.id} className="hp-today-card" style={{ '--cat': sec?.color, animationDelay: `${0.03 + i * 0.03}s` }} onClick={() => onSelectMode(g.id)}>
                <span className="hp-today-body">
                  <span className="hp-today-name">{g.label}</span>
                  <span className="hp-today-sec">{g.sub ?? sec?.short ?? ''}</span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      {/* ── The four sections ── */}
      <section className="hp-sections" aria-label={t('Sections')}>
        {sections.map((sec, i) => (
          <button key={sec.id} className="hp-sec" style={{ '--cat': sec.color, animationDelay: `${0.05 + i * 0.06}s` }} onClick={() => onSelectMode(sec.page)}>
            <span className="hp-sec-top">
              <span className="hp-sec-count">{sec.count}</span>
            </span>
            <span className="hp-sec-title">{sec.label}</span>
            <span className="hp-sec-desc">{sec.desc}</span>
            {sec.total > 0 && sec.played > 0 && (
              <span className="hp-sec-progress">
                <span className="hp-sec-bar"><span style={{ width: `${(sec.played / sec.total) * 100}%` }} /></span>
                <span className="hp-sec-played">{t('{played}/{n} played', { played: sec.played, n: sec.total })}</span>
              </span>
            )}
          </button>
        ))}
      </section>

      {onOpenInfo && <InfoLinks onOpen={onOpenInfo} />}
    </div>
  )
}
