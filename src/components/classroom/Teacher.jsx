import { useEffect, useMemo, useState } from 'react'
import { useLeft, useTeacher, MAX_PUPILS } from './rooms'
import Question from './Question'
import { TOPICS, AREAS, makeQuestions, answerOf, isRight, promptOf } from '../../utils/classQuestions'
import { COUNTRY_MAP_QUIZZES } from '../../data/countryMaps'
import { COUNTRY_PAGES, countryName } from '../../data/countryPages'
import { useQr } from '../../utils/useQr'
import { t, locale, continentName } from '../../i18n'

const SETTINGS = 'class-settings'
const DEFAULTS = { topic: 'flag', area: 'Europe', quiz: 'ro-counties', n: 10, secs: 30 }
const savedSettings = () => {
  try { const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS)) }; return COUNTRY_MAP_QUIZZES[s.quiz] ? s : DEFAULTS } catch { return DEFAULTS }
}
const QUESTIONS = 'class-questions'                       // this tab only, like the class itself
const savedQuestions = () => { try { return JSON.parse(sessionStorage.getItem(QUESTIONS)) ?? [] } catch { return [] } }

/** The teacher's screen, made to be shown to the class: no names next to right or wrong answers until the teacher asks for them. */
export default function Teacher({ code, features, onClose }) {
  const { status, g, pupils, online, deadline, publish, remove, clearAnswers, close } = useTeacher(code)
  const [settings, setSettings] = useState(savedSettings)
  const [qs, setQs] = useState(savedQuestions)            // the coming questions stay on this side
  const [table, setTable] = useState(false)
  const [copied, setCopied] = useState(false)
  const [sure, setSure] = useState(false)
  const left = useLeft(g.phase === 'ask' ? deadline : 0)
  const link = `${window.location.origin}/class?room=${code}`
  const qr = useQr(link)

  const ids = Object.keys(pupils).sort((a, b) => pupils[a].name.localeCompare(pupils[b].name, locale))
  const here = ids.filter(id => online.includes(id))
  const answered = g.phase === 'lobby' ? 0 : ids.filter(id => pupils[id].answers[g.i]).length
  const allIn = here.length > 0 && here.every(id => pupils[id].answers[g.i])
  const scoreOf = (id, upTo) => qs.slice(0, upTo).filter((q, i) => isRight(q, pupils[id].answers[i])).length

  const reveal = () => publish({ ...g, phase: 'answer', scores: Object.fromEntries(ids.map(id => [id, scoreOf(id, g.i + 1)])) }, 0)
  useEffect(() => {
    if (g.phase !== 'ask' || !allIn) return
    const id = setTimeout(reveal, 700)
    return () => clearTimeout(id)
  }, [allIn, g.phase, g.i, pupils]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (g.phase !== 'ask' || !deadline) return
    const id = setTimeout(reveal, Math.max(0, deadline - Date.now()) + 900)      // the last answers are still on their way
    return () => clearTimeout(id)
  }, [deadline, g.phase, g.i, pupils]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => setSettings(s => { const next = { ...s, [k]: v }; try { localStorage.setItem(SETTINGS, JSON.stringify(next)) } catch { /* private mode */ } return next })
  const ask = (list, i) => publish({ phase: 'ask', i, n: list.length, q: list[i] }, settings.secs)
  const start = () => {
    const list = makeQuestions(settings, features)
    try { sessionStorage.setItem(QUESTIONS, JSON.stringify(list)) } catch { /* private mode */ }
    setQs(list); setTable(false); clearAnswers(); ask(list, 0)
  }
  const next = () => (g.i + 1 < g.n ? ask(qs, g.i + 1) : publish({ phase: 'over', n: g.n, scores: g.scores }, 0))
  const stopHere = () => publish({ phase: 'over', n: g.i + 1, scores: g.scores }, 0)
  const end = async () => { await close(); try { sessionStorage.removeItem(QUESTIONS) } catch { /* private mode */ } onClose() }

  const quizzes = useMemo(() => Object.entries(COUNTRY_PAGES)
    .map(([id, c]) => ({ name: countryName(id), games: c.games.filter(x => COUNTRY_MAP_QUIZZES[x]) }))
    .filter(c => c.games.length).sort((a, b) => a.name.localeCompare(b.name, locale)), [])

  // the wrong answers several pupils gave: worth a word from the teacher
  const mixups = useMemo(() => {
    if (g.phase !== 'answer') return []
    const n = {}
    for (const p of Object.values(pupils)) { const k = p.answers[g.i]; if (k && !isRight(g.q, k)) n[k[0]] = (n[k[0]] ?? 0) + 1 }
    return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, c]) => `${answerOf(g.q, k)}${c > 1 ? ` (${c})` : ''}`)
  }, [g, pupils])

  const copyTable = async () => {
    const played = qs.slice(0, g.n)
    const rows = [[t('Name'), t('Right'), ...played.map(q => answerOf(q))], ...ids.map(id => [pupils[id].name, scoreOf(id, g.n), ...played.map((q, i) => (pupils[id].answers[i] ? (isRight(q, pupils[id].answers[i]) ? '1' : '0') : ''))])]
    // a name can't turn into a formula in the spreadsheet it's pasted into
    const cell = (v) => String(v).replace(/[\t\n]/g, ' ').replace(/^([=+\-@])/, '\'$1')
    try { await navigator.clipboard.writeText(rows.map(r => r.map(cell).join('\t')).join('\n')); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* no clipboard */ }
  }

  if (status === 'error') return <div className="cls-note"><p>{t('Could not connect to the room. Check your connection and try again.')}</p><button className="hn-btn" onClick={() => window.location.reload()}>{t('Try again')}</button></div>
  if (status === 'connecting') return <div className="cls-note"><p>{t('Connecting…')}</p></div>

  const closer = sure
    ? <span className="cls-sure">{t('Close the class? The names and answers are deleted.')} <button className="cls-link" onClick={end}>{t('Close it')}</button> <button className="cls-link" onClick={() => setSure(false)}>{t('Keep it open')}</button></span>
    : <button className="cls-link" onClick={() => setSure(true)}>{t('Close the class')}</button>

  // ── Waiting for pupils ──
  if (g.phase === 'lobby') return (
    <div className="cls-lobby">
      <section className="cls-join">
        {qr && <div className="cls-qr" role="img" aria-label={t('QR code')} dangerouslySetInnerHTML={{ __html: qr }} />}
        <div>
          <p>{t('Scan the code, or open')}</p>
          <b className="cls-url">{window.location.host}/class</b>
          <p>{t('and type')}</p>
          <b className="cls-code">{code}</b>
        </div>
      </section>

      <section className="cls-who">
        <h2>{t('In the class')} <small>{here.length}</small></h2>
        {ids.length === 0
          ? <p>{t('Nobody yet. First names show up here as pupils join.')}</p>
          : <ul>{ids.map(id => <li key={id} className={online.includes(id) ? '' : 'off'}>{pupils[id].name}<button aria-label={t('Remove {name}', { name: pupils[id].name })} onClick={() => remove(id)}>✕</button></li>)}</ul>}
        {ids.length >= MAX_PUPILS && <p>{t('The class is full: {n} pupils.', { n: MAX_PUPILS })}</p>}
      </section>

      <form className="cls-set" onSubmit={e => { e.preventDefault(); if (here.length) start() }}>
        <label>{t('About')}
          <select value={settings.topic} onChange={e => set('topic', e.target.value)}>{TOPICS.map(x => <option key={x.id} value={x.id}>{x.label()}</option>)}</select>
        </label>
        {settings.topic === 'sub'
          ? <label>{t('Which map')}
              <select value={settings.quiz} onChange={e => set('quiz', e.target.value)}>
                {quizzes.map(c => <optgroup key={c.name} label={c.name}>{c.games.map(id => <option key={id} value={id}>{COUNTRY_MAP_QUIZZES[id].title}</option>)}</optgroup>)}
              </select>
            </label>
          : <label>{t('From where')}
              <select value={settings.area} onChange={e => set('area', e.target.value)}>{AREAS.map(a => <option key={a} value={a}>{continentName(a)}</option>)}</select>
            </label>}
        <label>{t('Questions')}
          <select value={settings.n} onChange={e => set('n', +e.target.value)}>{[5, 10, 15, 20].map(n => <option key={n} value={n}>{n}</option>)}</select>
        </label>
        <label>{t('Time for each')}
          <select value={settings.secs} onChange={e => set('secs', +e.target.value)}>{[15, 20, 30, 45, 60].map(n => <option key={n} value={n}>{t('{n} seconds', { n })}</option>)}<option value={0}>{t('No clock')}</option></select>
        </label>
        <button className="hn-btn" disabled={!here.length}>{t('Start')}</button>
      </form>
      <p className="cls-foot">{t('We save nothing about the pupils: first names and answers stay in this tab until you close the class.')} {closer}</p>
    </div>
  )

  // ── The end ──
  if (g.phase === 'over') {
    const played = qs.slice(0, g.n)
    const counted = ids.filter(id => Object.keys(pupils[id].answers).length)
    const rate = (q, i) => (counted.length ? counted.filter(id => isRight(q, pupils[id].answers[i])).length : 0)
    const avg = counted.length && played.length ? Math.round(100 * counted.reduce((n, id) => n + scoreOf(id, g.n), 0) / (counted.length * played.length)) : 0
    const hard = played.map((q, i) => ({ q, n: rate(q, i) })).filter(x => x.n < counted.length).sort((a, b) => a.n - b.n).slice(0, 5)
    return (
      <div className="cls-over">
        <header><h2>{t('{n}% right, the whole class', { n: avg })}</h2><p>{t('{n} questions, {m} pupils', { n: played.length, m: counted.length })}</p></header>
        {hard.length > 0 && <section>
          <h3>{t('Worth going over again')}</h3>
          <ol className="cls-hard">{hard.map(({ q, n }, i) => <li key={i}><span>{q.kind === 'flag' || q.kind === 'map' || q.kind === 'sub' ? answerOf(q) : `${promptOf(q)} ${answerOf(q)}`}</span><b>{t('{n} of {m}', { n, m: counted.length })}</b></li>)}</ol>
        </section>}
        <div className="cls-acts">
          <button className="hn-btn" onClick={() => publish({ phase: 'lobby' }, 0)}>{t('New questions')}</button>
          <button className="hn-btn hn-btn-paper" aria-expanded={table} onClick={() => setTable(s => !s)}>{table ? t('Hide the results') : t('Results for each pupil')}</button>
        </div>
        {table ? (
          <section>
            <div className="cls-scroll"><table className="cls-table">
              <thead><tr><th>{t('Name')}</th><th>{t('Right')}</th>{played.map((q, i) => <th key={i} title={answerOf(q)}>{i + 1}</th>)}</tr></thead>
              <tbody>{ids.map(id => <tr key={id}><th>{pupils[id].name}</th><td><b>{scoreOf(id, g.n)}</b></td>{played.map((q, i) => { const k = pupils[id].answers[i]; const ok = isRight(q, k); return <td key={i} className={!k ? 'no' : ok ? 'ok' : 'bad'} title={k ? answerOf(q, k[0]) : t('No answer')}>{!k ? '–' : ok ? '✓' : '✗'}</td> })}</tr>)}</tbody>
            </table></div>
            <p className="cls-foot"><button className="cls-link" onClick={copyTable}>{copied ? t('Copied') : t('Copy the table')}</button> {t('Paste it into Excel or Google Sheets if you want to keep it.')}</p>
          </section>
        ) : <p className="cls-foot">{t('The results show names: turn the projector off first if the class shouldn\'t see them.')}</p>}
        <p className="cls-foot">{closer}</p>
      </div>
    )
  }

  // ── A question ──
  const right = ids.filter(id => isRight(g.q, pupils[id].answers[g.i])).length
  return (
    <div className="cls-play">
      <div className="cls-line"><span>{t('Question {n} of {m}', { n: g.i + 1, m: g.n })}</span><span className="cls-room">{window.location.host}/class · <b>{code}</b></span>{left != null && <b className={`cls-clock${left <= 5 ? ' low' : ''}`}>{left}</b>}</div>
      <Question q={g.q} features={features} />
      {g.phase === 'ask' ? (
        <div className="cls-acts">
          <p className="cls-count" role="status"><b>{answered}</b> {t('of {n} answered', { n: here.length })}</p>
          <button className="hn-btn hn-btn-paper" onClick={reveal}>{t('Show the answer')}</button>
        </div>
      ) : (
        <div className="cls-answer">
          <p className="cls-right">{answerOf(g.q)}</p>
          <p>{t('{n} of {m} got it right', { n: right, m: ids.length })}{mixups.length > 0 && <> · {t('Mixed up with: {list}', { list: mixups.join(', ') })}</>}</p>
          <div className="cls-acts">
            <button className="hn-btn" autoFocus onClick={next}>{g.i + 1 < g.n ? t('Next question') : t('See how it went')}</button>
            {g.i + 1 < g.n && <button className="cls-link" onClick={stopHere}>{t('Stop here')}</button>}
          </div>
        </div>
      )}
    </div>
  )
}
