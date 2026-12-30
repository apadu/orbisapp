import { useEffect, useMemo, useState } from 'react'
import { dailyNumber, dailyQuizFor, msToNextDaily } from '../quizzes/daily'
import { loadResults, subscribeResults } from '../utils/results'
import { t, continentName } from '../i18n'

/** Today's quiz as one line of the games page, or your result once it's played. */
export default function DailyBanner({ countryNames, onOpen }) {
  const [results, setResults] = useState(loadResults)
  useEffect(() => subscribeResults(() => setResults(loadResults())), [])
  const [left, setLeft] = useState(msToNextDaily())
  useEffect(() => { const t = setInterval(() => setLeft(msToNextDaily()), 30_000); return () => clearInterval(t) }, [])

  const today = dailyNumber()
  const info = useMemo(() => countryNames.length ? dailyQuizFor(today, countryNames) : null, [today, countryNames])
  if (!info) return null
  const played = results.find(r => r.mode === 'daily-quiz' && r.details?.day === today)
  const h = Math.floor(left / 3_600_000), m = Math.floor((left % 3_600_000) / 60_000)

  return (
    <button className="qh-line" onClick={onOpen}>
      <span className="qh-line-k">{t('Daily Fever')}</span>
      <b>{info.title}{info.region !== 'World' ? ` · ${continentName(info.region)}` : ''}</b>
      <span>{played ? t('Today you got {s}.', { s: `${played.correct}/${played.total}` }) : t('New quiz in {h}h {m}m', { h, m })}</span>
    </button>
  )
}
