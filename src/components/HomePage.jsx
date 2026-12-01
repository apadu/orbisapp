import { useEffect, useMemo, useState } from 'react'
import { QUIZ_ITEMS, QUIZ_CATEGORIES, summarize } from './QuizHub'
import HomeThumb from './HomeThumb'
import { isNewGame } from '../utils/gameTags'
import { COUNTRY_PAGE_IDS } from '../data/countryPages'
import { loadResults, subscribeResults } from '../utils/results'
import { gameMeta, GAME_CATALOG } from '../utils/gameCatalog'
import { dailyNumber, dailyQuizFor } from '../quizzes/daily'
import { gridNumber } from '../quizzes/countryGrid'
import { useQuizOverview } from '../utils/quizOverview'
import { InfoLinks } from './InfoPage'
import AccountNudge from './AccountNudge'
import { t, continentName, locale } from '../i18n'

import { GLOBE_ROWS as ROWS, GAME_GROUPS, gamesOfTheDay, randomGame, groupOf } from '../utils/gameRegistry'

// First visit: four easy ways in (replaced by the most played quizzes once there's data)
const STARTERS = ['flag', 'capital', 'mystery', 'tripoints-1']
const tileItem = (id) => QUIZ_ITEMS.find(q => q.id === id) ?? { id, label: gameMeta(id).label }

/** The small label under a card's name: the quiz category, or the section */
const subOf = (id) => {
  const q = QUIZ_ITEMS.find(x => x.id === id)
  if (q) return QUIZ_CATEGORIES.find(c => c.id === q.cat)?.label ?? ''
  return GAME_GROUPS.find(g => g.id === groupOf(id))?.short ?? ''
}

function useResults() {
  const [results, setResults] = useState(loadResults)
  useEffect(() => subscribeResults(() => setResults(loadResults())), [])
  return results
}

// The multiplayer games, newest first
const MULTIPLAYER = [
  { id: 'spy', players: '3–8', title: () => t('The Spy'), desc: () => t('Everyone knows the secret country except one of you.') },
  { id: 'bluff', players: '3–8', title: () => t('The Bluffer'), desc: () => t('Make up fake answers, fool your friends, find the truth.') },
  { id: 'conquest', players: '2–6', title: () => t('World Conquest'), desc: () => t('Paint the globe in your colour, one country at a time.') },
  { id: 'duel', players: '2–8', title: () => t('Don\'t Say What I Say'), desc: () => t('Name a country nobody else names.') },
]

export default function HomePage({ onSelectMode, onDailyQuiz, onOpenInfo }) {
  const results = useResults()
  const stats = useMemo(() => summarize(results), [results])

  // Section cards: Globe · Name them all · Quizzes · Countries
  const sections = useMemo(() => {
    const ids = (g) => g.id === 'quizzes' ? QUIZ_ITEMS.map(q => q.id)
      : ROWS.filter(r => g.rows?.includes(r.id)).flatMap(r => r.items.map(i => i.id))
    return ['globe', 'nameall', 'quizzes', 'countries'].map(id => {
      const g = GAME_GROUPS.find(x => x.id === id)
      if (id === 'countries') return { ...g, num: COUNTRY_PAGE_IDS.size, total: 0 }
      const list = ids(g)
      return { ...g, num: list.length, total: list.length, played: list.filter(m => stats[m]).length }
    })
  }, [stats])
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

  const playsWeek = useMemo(() => Object.values(overview).reduce((n, o) => n + (o?.playsWeek ?? 0), 0), [overview])
  const dateLabel = new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })

  // a game's best result, for the cards of games already played
  const bestOf = (id) => {
    const st = stats[id]
    if (!st) return null
    const unit = GAME_CATALOG[id]?.unit
    return unit ? `${st.best} ${unit.toLowerCase()}` : `${st.bestCorrect}/${st.bestTotal}`
  }
  const card = (id, label, sub, i = 0) => (
    <button key={id} className="hp2-card" style={{ animationDelay: `${0.03 + i * 0.03}s` }} onClick={() => onSelectMode(id)}>
      <HomeThumb id={id} />
      <span className="hp2-card-body">
        <span className="hp2-card-name">{label}</span>
        <span className="hp2-card-meta">
          <span className="hp2-mono">{sub}</span>
          {bestOf(id) && <span className="hp2-mono hp2-card-best">{t('Best')} {bestOf(id)}</span>}
        </span>
      </span>
      {!stats[id] && isNewGame(id) && <span className="hp2-ink">{t('New')}</span>}
    </button>
  )

  return (
    <div className="home-overlay hp hp2">
      {/* ── Hero: the passport cover, over the globe ── */}
      <section className="hp2-hero">
        <div className="hp2-hero-text">
          <h1 className="hp2-title">Geo<span>Feverr</span></h1>
          <p className="hp2-sub">{t('Test your geography knowledge with many kinds of games, and earn visas and stamps to fill your passport. Also you can enjoy the multiplayer games with your friends!')}</p>
          {/* today's two games, a little apart from the intro, under their date */}
          <div className="hp2-today">
          <span className="hp2-mono hp2-kicker">{t('Daily Fever')} № {dailyInfo?.day ?? today} · {dateLabel}</span>
          <div className="hp2-ctas">
            <button className="hp2-btn hp2-btn-main" onClick={onDailyQuiz}>
              {dailyPlayed ? t('Today\'s fever: {s}', { s: `${dailyPlayed.correct}/${dailyPlayed.total}` }) : t('Play today\'s quiz')}
            </button>
            <button className="hp2-btn hp2-btn-line" onClick={() => onSelectMode('mystery')}>{t('Guess the mystery country')}</button>
          </div>
          </div>
        </div>
      </section>

      <div className="hp2-paper">
        <AccountNudge />

        {/* ── Today: three tickets ── */}
        <section className="hp2-tickets">
          <button className="hp2-ticket" onClick={onDailyQuiz}>
            <span className="hp2-ticket-body">
              <span className="hp2-mono hp2-ticket-kicker">{t('Daily Fever')} № {dailyInfo?.day ?? today}</span>
              <span className="hp2-ticket-title">{dailyInfo ? dailyInfo.title + (dailyInfo.region !== 'World' ? ` · ${continentName(dailyInfo.region)}` : '') : t('Daily Fever')}</span>
              <span className="hp2-ticket-desc">{t('One try a day. The same quiz for everyone.')}</span>
            </span>
            <span className="hp2-ticket-stub"><span className="hp2-mono">{dailyPlayed ? `✓ ${dailyPlayed.correct}/${dailyPlayed.total}` : t('Play →')}</span></span>
          </button>

          <button className="hp2-ticket" onClick={() => onSelectMode('country-grid')}>
            <span className="hp2-ticket-body">
              <span className="hp2-mono hp2-ticket-kicker">{t('Country Grid')} № {gridDay}</span>
              <span className="hp2-ticket-title">{gridPlayed ? t('Today: {s}', { s: `${gridPlayed.correct}/9` }) : t('Fill today\'s grid')}</span>
              <span className="hp2-ticket-desc">{t('9 squares. One country in each.')}</span>
            </span>
            <span className="hp2-ticket-stub">
              <span className="hp2-minigrid" aria-hidden="true">
                {Array.from({ length: 9 }, (_, i) => <span key={i} className={gridPlayed ? (i < gridPlayed.correct ? 'on' : '') : [0, 1, 4, 6].includes(i) ? 'on' : ''} />)}
              </span>
            </span>
            {!gridPlayed && <span className="hp2-ink hp2-ink-ticket">{t('New')}</span>}
          </button>

        </section>
        {playsWeek > 0 && (
          <p className="hp2-mono hp2-activity"><strong>{playsWeek.toLocaleString(locale)}</strong> {t('games played this week')}</p>
        )}

        {/* ── Play with friends: the multiplayer games ── */}
        <section className="hp2-block hp2-mp">
          <div className="hp2-head">
            <h2 className="hp2-h2">{t('Play with friends')}</h2>
            <span className="hp2-mono hp2-mp-sub">{t('One of you opens a room, the others join with the code. No account needed to join.')}</span>
          </div>
          <div className="hp2-mp-grid">
            {MULTIPLAYER.map((m, i) => (
              <button key={m.id} className="hp2-mp-card" style={{ animationDelay: `${0.03 + i * 0.04}s` }} onClick={() => onSelectMode(m.id)}>
                <HomeThumb id={m.id} />
                <span className="hp2-mp-body">
                  <span className="hp2-mono hp2-mp-players">{t('{n} players', { n: m.players })}</span>
                  <span className="hp2-mp-title">{m.title()}</span>
                  <span className="hp2-mp-desc">{m.desc()}</span>
                  <span className="hp2-mono hp2-mp-go">{t('Open a room →')}</span>
                </span>
                {!stats[m.id] && isNewGame(m.id) && <span className="hp2-ink hp2-ink-dark">{t('New')}</span>}
              </button>
            ))}
          </div>
        </section>

        {/* ── Start here / Continue ── */}
        {picks.length > 0 && (
          <section className="hp2-block">
            <div className="hp2-head">
              <h2 className="hp2-h2">{isNew ? t('Start here') : t('Continue playing')}</h2>
              <button className="hp2-link" onClick={() => onSelectMode('quiz-hub')}>{t('All quizzes →')}</button>
            </div>
            <div className="hp2-grid">
              {picks.map((id, i) => card(id, tileItem(id).label, subOf(id), i))}
            </div>
          </section>
        )}

        {/* ── Games of the day: ten picks, the same for everyone today ── */}
        <section className="hp2-block">
          <div className="hp2-head">
            <h2 className="hp2-h2">{t('Games of the day')}</h2>
            <button className="hp2-link" onClick={() => { const g = randomGame(); if (g) onSelectMode(g.id) }}>{t('Surprise me →')}</button>
          </div>
          <div className="hp2-grid">
            {todaysGames.map((g, i) => card(g.id, g.label, g.sub ?? GAME_GROUPS.find(x => x.id === g.group)?.short ?? '', i))}
          </div>
        </section>

        {/* ── Four ways to play ── */}
        <section className="hp2-block">
          <h2 className="hp2-h2">{t('Four ways to play')}</h2>
          <div className="hp2-ways">
            {sections.map(sec => (
              <button key={sec.id} className="hp2-way" onClick={() => onSelectMode(sec.page)}>
                <span className="hp2-way-num">{sec.num}</span>
                <span className="hp2-way-title">{sec.label}</span>
                <span className="hp2-way-desc">{sec.desc}</span>
                {sec.total > 0 && sec.played > 0 && (
                  <span className="hp2-mono hp2-way-played">{t('{played}/{n} played', { played: sec.played, n: sec.total })}</span>
                )}
              </button>
            ))}
          </div>
        </section>

        {onOpenInfo && <InfoLinks onOpen={onOpenInfo} />}
      </div>
    </div>
  )
}
