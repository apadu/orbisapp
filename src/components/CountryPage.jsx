import { useEffect, useMemo, useState } from 'react'
import { COUNTRY_PAGES, countryGame } from '../data/countryPages'
import { loadResults } from '../utils/results'
import { bestByMode, DONE_AT } from '../utils/countryProgress'
import { useCountryMap, divName } from './countryMap/useCountryMap'
import { t, isRo } from '../i18n'
import { useAuth } from '../auth/AuthContext'
import { computeVisas } from '../utils/visas'
import Visa from './profile/Visa'
import StateNote from './StateNote'
import { duelCategoryFor, presetDuelCategory } from '../utils/duelCategories'
import { useFresh } from '../utils/useFresh'

const pick = (o) => (o == null ? '' : typeof o === 'string' ? o : (isRo ? o.ro : o.en) ?? o.en)

/** Best finished result for a mode, as "x / y" */
function bestFor(mode) {
  let best = null
  for (const r of loadResults()) {
    if (r.mode !== mode || !r.total || r.details?.untimed) continue
    if (!best || r.correct / r.total > best.correct / best.total) best = r
  }
  return best ? `${best.correct} / ${best.total}` : null
}

/** A country's hub, laid out like a page of an atlas: the map, a legend with its facts, then its games and the visa they earn. */
export default function CountryPage({ pageId, onOpen }) {
  const entry = COUNTRY_PAGES[pageId]
  const { map, games } = entry
  const { profile } = useAuth()
  // The full page (facts…) loads on demand; until then the header shows the name and tagline
  const [full, setFull] = useState(null)
  useEffect(() => {
    let live = true
    setFull(null)
    entry.load().then(p => { if (live) setFull(p) }).catch(() => {})
    return () => { live = false }
  }, [entry])
  const page = full ?? entry.page
  const { drawn, error } = useCountryMap(map)
  const [hover, setHover] = useState(null)
  const byId = useMemo(() => Object.fromEntries(map.divisions.map(d => [d.id, d])), [map])
  const gameItems = games.map(countryGame).filter(Boolean)
  const h = hover ? byId[hover] : null
  const bestAcc = useMemo(() => bestByMode(), [])
  const duelCat = games.map(duelCategoryFor).find(Boolean)   // its map game as a multiplayer category

  const visa = useMemo(() => computeVisas(loadResults()).find(v => v.id === pageId), [pageId])
  const isFresh = useFresh([`visa:${pageId}`])
  // what to play next: the first game not finished yet
  const next = gameItems.find(g => (bestAcc[g.id] ?? -1) < DONE_AT) ?? gameItems[0]
  const legend = [...(page.facts ?? []), ...(page.neighbours ? [{ label: t('Neighbours'), value: page.neighbours }] : [])]

  return (
    <div className="ctry hn">
      {/* the map sheet: the country, its name and the legend in the margin */}
      <section className="hn-band hn-sea ctry-sheet">
        <div className="hn-in ctry-sheet-in">
          <header className="ctry-head">
            <h1 className="ctry-name">{pick(page.name)}</h1>
            <p className="hn-lead">{pick(page.tagline)}</p>
            {next && <button className="hn-btn hn-btn-ink" onClick={() => onOpen(next.id)}>{next.label}</button>}
          </header>

          <div className="ctry-map-side">
            {error && <StateNote kind="error">{t('Could not load the map. Check your connection and try again.')}</StateNote>}
            {!drawn && !error && <StateNote kind="loading">{t('Loading map…')}</StateNote>}
            {drawn && (
              <svg className="ctry-map" viewBox={`0 0 ${drawn.W} ${drawn.H}`} role="img" aria-label={pick(page.name)} onMouseLeave={() => setHover(null)}>
                {drawn.frames.length > 0 && <g className="cmq-frame">{drawn.frames.map(c => <path key={c.key} d={c.d} />)}</g>}
                {[false, true].map(cityLayer => (
                  <g key={String(cityLayer)}>
                    {drawn.subs.filter(s => s.city === cityLayer).map(s => (
                      <path key={s.id} d={s.d}
                        className={`cmq-area ctry-area${hover === s.id ? ' is-hover' : ''}`}
                        onMouseEnter={() => setHover(s.id)}
                        onClick={() => setHover(s.id)} />
                    ))}
                  </g>
                ))}
                {h && (() => {
                  const [x, y] = drawn.labelPos[h.id] ?? [0, 0]
                  // names near the edge stay inside the sheet
                  return <text x={x} y={y} textAnchor={x < 90 ? 'start' : x > drawn.W - 90 ? 'end' : 'middle'} className="cmq-label" pointerEvents="none">{divName(h)}</text>
                })()}
              </svg>
            )}
            <p className="ctry-map-info" aria-live="polite">
              {h
                ? <><b>{divName(h)}</b>{h.seat && h.seat !== h.name ? <>, {page.seatLabel ? pick(page.seatLabel) : t('seat')}: {(isRo && h.seatRo) || h.seat}</> : null}</>
                : (page.mapHint ? pick(page.mapHint) : t('Hover or tap a county'))}
            </p>
          </div>

          <dl className="ctry-legend">
            {legend.map((f, i) => <div key={i}><dt>{pick(f.label)}</dt><dd>{pick(f.value)}</dd></div>)}
          </dl>
        </div>
      </section>

      {/* the games, and the visa they earn */}
      <section className="hn-band ctry-play">
        <div className="hn-in ctry-play-in">
          <div className="ctry-visa">
            <h2 className="hn-h2 hn-h2-s">{t('Your visa')}</h2>
            {visa && <Visa visa={visa} fresh={isFresh(`visa:${pageId}`)} holder={profile?.username} onOpen={() => { if (next) onOpen(next.id) }} />}
            <p>{[t('Finish one game for a tourist visa.'), t('Finish every game for residence.'), t('Get every game to 100% for citizenship.'), t('You\'re a citizen: every game at 100%.')][visa?.tier ?? 0]}</p>
          </div>
          <ul className="ctry-games">
            {gameItems.map(g => {
              const best = bestFor(g.id), acc = bestAcc[g.id] ?? -1
              return (
                <li key={g.id}><button onClick={() => onOpen(g.id)}>
                  <b>{g.label}</b>
                  <span className={acc >= 1 ? 'full' : acc >= DONE_AT ? 'done' : ''}>{best ?? t('Not played yet')}</span>
                </button></li>
              )
            })}
            {duelCat && (
              <li><button onClick={() => { presetDuelCategory(duelCat); onOpen('duel') }}>
                <b>{t('Don\'t Say What I Say')}</b>
                <span>{t('With friends')}</span>
              </button></li>
            )}
          </ul>
        </div>
      </section>
    </div>
  )
}
