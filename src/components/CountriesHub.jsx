import { useEffect, useMemo, useRef, useState } from 'react'
import { COUNTRY_PAGES, countryGame, countryName } from '../data/countryPages'
import { subscribeResults } from '../utils/results'
import { bestByMode, countryProgress, DONE_AT } from '../utils/countryProgress'
import { COUNTRY_INFO } from '../utils/countryInfo'
import { t, isRo, cn, locale, continentName } from '../i18n'
import FlagImg from './FlagImg'
import StateNote from './StateNote'

const pick = (o) => (o == null ? '' : isRo ? o.ro : o.en)

// Natural Earth names that differ from a page's English name
const NE_NAME = { 'United States': 'United States of America' }
const PAGE_OF_NE = Object.fromEntries(Object.entries(COUNTRY_PAGES).map(([id, c]) => [NE_NAME[c.page.name.en] ?? c.page.name.en, id]))

const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '')
let worldPromise = null
const loadWorld = () => (worldPromise ??= fetch(`${base}/data/world_countries.json`)
  .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
  .catch(e => { worldPromise = null; throw e }))

/** Re-reads the best scores whenever a result is saved (e.g. after signing in) */
function useBest() {
  const [best, setBest] = useState(() => bestByMode())
  useEffect(() => subscribeResults(() => setBest(bestByMode())), [])
  return best
}

const STATUS_LABEL = {
  none: () => t('Not started'),
  partial: () => t('In progress'),
  done: () => t('Completed'),
  perfect: () => t('Perfect'),
}

/** The world, each country coloured by how much of its page you've played. Click one to open it. */
function ProgressMap({ best, onOpen }) {
  const [world, setWorld] = useState(null)
  const [error, setError] = useState(false)
  const [hover, setHover] = useState(null)       // Natural Earth name
  useEffect(() => { loadWorld().then(setWorld).catch(() => setError(true)) }, [])
  // On a phone the map scrolls sideways: start with Europe and Africa in view
  const scrollRef = useRef(null)
  useEffect(() => {
    const el = scrollRef.current
    if (!el || el.scrollWidth <= el.clientWidth) return
    el.scrollLeft = el.scrollWidth * (195 / 360) - el.clientWidth / 2
  }, [world])

  const progress = useMemo(() => Object.fromEntries(Object.keys(COUNTRY_PAGES).map(id => [id, countryProgress(id, best)])), [best])
  const completed = Object.values(progress).filter(p => p.status === 'done' || p.status === 'perfect').length
  const total = Object.keys(COUNTRY_PAGES).length

  if (error) return <StateNote kind="error">{t('Could not load the map. Check your connection and try again.')}</StateNote>
  if (!world) return <div className="cpm cpm-loading"><StateNote kind="loading">{t('Loading map…')}</StateNote></div>

  const entries = Object.entries(world.countries)
  // countries with a page go last, so their outline is drawn over their neighbours'
  const others = entries.filter(([n]) => !PAGE_OF_NE[n])
  const pages = entries.filter(([n]) => PAGE_OF_NE[n])
  // small countries get a ring so they can be seen and tapped
  const small = pages.filter(([, c]) => Math.max(c.b[2] - c.b[0], c.b[3] - c.b[1]) < 14)

  const hoverPage = hover ? PAGE_OF_NE[hover] : null
  const p = hoverPage ? progress[hoverPage] : null
  const info = hover
    ? hoverPage
      ? <><b>{countryName(hoverPage)}</b> · {t('{done} / {total} games completed', { done: p.done, total: p.total })} · <span className={`cpm-st cpm-st-${p.status}`}>{STATUS_LABEL[p.status]()}</span></>
      : <><b>{cn(hover)}</b> · <span className="cpm-soon">{t('Coming soon')}</span></>
    : t('Click a country to open its page. It turns green once you complete all of its games.')

  const cls = (n) => {
    const id = PAGE_OF_NE[n]
    return `cpm-c${id ? ` has-page st-${progress[id].status}` : ''}${hover === n ? ' is-hover' : ''}`
  }
  const open = (n) => { const id = PAGE_OF_NE[n]; if (id) onOpen(id); else setHover(n) }

  return (
    <section className="cpm" aria-label={t('Your map')}>
      <div className="cpm-head">
        <div className="cpm-count">
          <span className="cpm-count-n">{completed}<small> / {total}</small></span>
          <span className="cpm-count-l">{t('countries completed')}</span>
        </div>
        <p className="cpm-info" aria-live="polite">{info}</p>
      </div>
      <div className="cpm-scroll" ref={scrollRef}>
      <svg className="cpm-map" viewBox={`0 0 ${world.W} ${world.H}`} role="img" aria-label={t('World map of your progress')}
        onMouseLeave={() => setHover(null)}>
        {[...others, ...pages].map(([n, c]) => (
          <path key={n} d={c.d} className={cls(n)}
            onMouseEnter={() => setHover(n)} onClick={() => open(n)}>
            <title>{PAGE_OF_NE[n] ? countryName(PAGE_OF_NE[n]) : cn(n)}</title>
          </path>
        ))}
        {small.map(([n, c]) => (
          <circle key={n} cx={(c.b[0] + c.b[2]) / 2} cy={(c.b[1] + c.b[3]) / 2} r={9}
            className={`cpm-ring st-${progress[PAGE_OF_NE[n]].status}${hover === n ? ' is-hover' : ''}`}
            onMouseEnter={() => setHover(n)} onClick={() => open(n)} />
        ))}
      </svg>
      </div>
      <ul className="cpm-legend">
        <li><i className="cpm-sw st-none" />{t('Not started')}</li>
        <li><i className="cpm-sw st-partial" />{t('In progress')}</li>
        <li><i className="cpm-sw st-done" />{t('Completed')}</li>
        <li><i className="cpm-sw st-perfect" />{t('Perfect')}</li>
        <li><i className="cpm-sw st-soon" />{t('Coming soon')}</li>
      </ul>
    </section>
  )
}

const CONTINENTS = ['Europe', 'Asia', 'Africa', 'Americas', 'Oceania']
const continentOf = (c) => COUNTRY_INFO[c.page.name.en]?.continent ?? 'Europe'

/** "Countries": the progress map, then an index by continent. The name opens the country's page, the links beside it start a game. */
export default function CountriesHub({ onOpen }) {
  const best = useBest()
  const groups = useMemo(() => {
    const all = Object.entries(COUNTRY_PAGES).sort(([a], [b]) => countryName(a).localeCompare(countryName(b), locale))
    return CONTINENTS.map(k => [k, all.filter(([, c]) => continentOf(c) === k)]).filter(([, list]) => list.length)
  }, [])

  return (
    <div className="chub">
      <header className="chub-head">
        <h1>{t('Countries')}</h1>
        <p>{t('Pick a game and play it right away: a country’s map by county or state, its capitals, or a 20-question quiz. Click the country’s name for its page.')}</p>
      </header>

      <ProgressMap best={best} onOpen={onOpen} />

      <nav className="chub-jump" aria-label={t('Countries')}>
        {groups.map(([k, list]) => (
          <button key={k} onClick={() => document.getElementById(`chub-${k}`)?.scrollIntoView({ behavior: 'smooth' })}>{continentName(k)} <small>{list.length}</small></button>
        ))}
      </nav>

      {groups.map(([k, list]) => (
        <section key={k} id={`chub-${k}`} className="chub-group">
          <h2>{continentName(k)}</h2>
          <ul className="chub-list">
            {list.map(([id, c]) => {
              const games = c.games.map(countryGame).filter(Boolean)
              const { done, status } = countryProgress(id, best)
              return (
                <li key={id} className="chub-row">
                  <FlagImg emoji={c.page.flag} className="chub-flag" />
                  <div>
                    <h3><button className="chub-name" onClick={() => onOpen(id)}>{countryName(id)}</button></h3>
                    {status !== 'none' && <span className={`cpm-st cpm-st-${status}`}>{status === 'partial' ? t('{done} / {total} completed', { done, total: games.length }) : STATUS_LABEL[status]()}</span>}
                    <p>{pick(c.page.tagline)}</p>
                    <div className="chub-games">
                      {games.map(g => (
                        <span key={g.id}>
                          <button className="chub-game" onClick={() => onOpen(g.id)}>{g.label}</button>
                          {g.id in best && <b className={`chub-best${best[g.id] < DONE_AT ? ' low' : ''}`}> {Math.round(best[g.id] * 100)}%</b>}
                        </span>
                      ))}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p className="chub-more">{t('More countries are on the way.')}</p>
    </div>
  )
}
