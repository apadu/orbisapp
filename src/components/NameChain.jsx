import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import SetupCard from './SetupCard'
import UntimedConfirm from './UntimedConfirm'
import FlagImg from './FlagImg'
import { startSession, trackAnswer, finishGame, markSession } from '../utils/results'
import { resolveAlias, localName } from '../utils/aliases'
import { COUNTRY_INFO } from '../utils/countryInfo'
import { CAPITALS } from '../utils/capitals'
import { flagCode } from '../utils/flags'
import { capName } from '../i18n/names'
import { t } from '../i18n'

const MODE = 'name-chain'
const LINKS = 10
const TOTAL_MS = 150_000   // 2:30 for the whole chain

/** First and last letter of a country's name in the site language, without diacritics. */
const letters = (name) => {
  const s = localName(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '')
  return { first: s[0] ?? '', last: s[s.length - 1] ?? '' }
}

const shuffle = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]] } return r }

/** A random chain of `n` different countries, each starting with the last letter of the one before. */
export function buildChain(names, n) {
  const byFirst = {}
  for (const c of names) (byFirst[letters(c).first] ??= []).push(c)
  for (let attempt = 0; attempt < 200; attempt++) {
    const path = [names[Math.floor(Math.random() * names.length)]]
    const used = new Set(path)
    let tries = 0
    // depth-first with backtracking, kept short so a dead end just starts over elsewhere
    const walk = () => {
      if (path.length === n) return true
      if (++tries > 400) return false
      for (const next of shuffle(byFirst[letters(path[path.length - 1]).last] ?? [])) {
        if (used.has(next)) continue
        path.push(next); used.add(next)
        if (walk()) return true
        path.pop(); used.delete(next)
      }
      return false
    }
    if (walk()) return path
  }
  return null
}

const clock = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

const RULES = [
  () => t('10 clues, one chain: every answer starts with the last letter of the answer before.'),
  () => t('Each clue is a flag or a capital. Name the country.'),
  () => t('Stuck? Skip, and the answer is shown so the chain goes on.'),
  () => t('You have 2:30 for the whole chain.'),
]

/** Name Chain: a quiz whose answers link last letter → first letter. */
export default function NameChain({ countryNames }) {
  // countries we can give a clue for: a flag image and a capital
  const names = useMemo(() => countryNames.filter(c => COUNTRY_INFO[c] && CAPITALS[c] && flagCode(COUNTRY_INFO[c].flag)), [countryNames])
  const [phase, setPhase] = useState('setup')          // setup | play | over
  const [items, setItems] = useState([])               // [{ country, clue: 'flag' | 'capital' }]
  const [results, setResults] = useState([])           // one per answered link: true named, false skipped
  const [left, setLeft] = useState(TOTAL_MS)
  const [input, setInput] = useState('')
  const [msg, setMsg] = useState(null)
  const [untimed, setUntimed] = useState(false)
  const [confirmFree, setConfirmFree] = useState(false)
  const deadline = useRef(0)
  const started = useRef(0)
  const inputRef = useRef(null)

  const idx = results.length
  const current = items[idx]
  const correct = results.filter(Boolean).length

  const end = useCallback((res) => {
    setPhase('over')
    const ok = res.filter(Boolean).length
    finishGame(MODE, { score: ok, correct: ok, total: LINKS, completed: res.length === LINKS, durationMs: Date.now() - started.current })
  }, [])

  const begin = useCallback(() => {
    const chain = buildChain(names, LINKS)
    if (!chain) return
    // flags and capitals mixed, never three of a kind in a row
    const clues = []
    for (let i = 0; i < chain.length; i++) {
      let c = Math.random() < 0.5 ? 'flag' : 'capital'
      if (i >= 2 && clues[i - 1] === c && clues[i - 2] === c) c = c === 'flag' ? 'capital' : 'flag'
      clues.push(c)
    }
    startSession(MODE)
    started.current = Date.now()
    setItems(chain.map((country, i) => ({ country, clue: clues[i] })))
    setResults([]); setLeft(TOTAL_MS); setInput(''); setMsg(null); setUntimed(false)
    setPhase('play')
    setTimeout(() => inputRef.current?.focus(), 30)
  }, [names])

  // The clock (paused while the "untimed?" question is open)
  useEffect(() => {
    if (phase !== 'play' || untimed || confirmFree) return
    deadline.current = Date.now() + left
    const id = setInterval(() => {
      const l = deadline.current - Date.now()
      if (l <= 0) { clearInterval(id); setLeft(0); end(results) } else setLeft(l)
    }, 100)
    return () => clearInterval(id)
  }, [phase, untimed, confirmFree, results]) // eslint-disable-line react-hooks/exhaustive-deps

  const advance = (ok) => {
    trackAnswer(MODE, current.country, ok)
    const next = [...results, ok]
    setResults(next); setInput('')
    if (next.length === LINKS) end(next)
    else setTimeout(() => inputRef.current?.focus(), 0)
  }

  const submit = (e) => {
    e.preventDefault()
    if (phase !== 'play' || !current) return
    const typed = input.trim()
    if (!typed) return
    const name = resolveAlias(typed, names)
    const need = letters(current.country).first
    if (name === current.country) { setMsg({ text: t('✓ {c}', { c: localName(name) }) }); advance(true); return }
    if (!name) setMsg({ err: true, text: t('That isn\'t a country we know — check the spelling.') })
    else if (letters(name).first !== need) setMsg({ err: true, text: t('{c} doesn\'t start with {l}.', { c: localName(name), l: need }) })
    else setMsg({ err: true, text: t('Not {c} — try again.', { c: localName(name) }) })
  }

  const skip = () => {
    if (phase !== 'play' || !current) return
    setMsg({ err: true, text: t('It was {c}.', { c: localName(current.country) }) })
    advance(false)
  }

  const goUntimed = () => {
    setConfirmFree(false); setUntimed(true)
    markSession(MODE, { untimed: true })
    inputRef.current?.focus()
  }

  const chainView = (upTo, extra = '') => (
    <div className={`nc-chain${extra}`}>
      {items.slice(0, upTo).map((it, i) => (
        <span key={it.country} className={`nc-link ${results[i] ? 'ok' : 'miss'}`}>
          {COUNTRY_INFO[it.country]?.flag} {localName(it.country)}
        </span>
      ))}
    </div>
  )

  if (phase === 'setup') {
    return (
      <div className="arc-wrap">
        <div className="arc-card">
          <SetupCard mode={MODE} icon="🔗" title={t('Name Chain')} desc={t('Flags and capitals, linked by their last letters: Kenya → Afghanistan → Nepal…')} rules={RULES.map(r => r())} onStart={begin} />
        </div>
      </div>
    )
  }

  if (phase === 'over') {
    return (
      <div className="arc-wrap">
        <div className="arc-over">
          <div className="arc-over-big">{correct}<small> / {LINKS}</small></div>
          <div className="arc-over-sub">
            {results.length < LINKS ? t('Time\'s up after {n} links.', { n: results.length })
              : correct === LINKS ? t('A perfect chain!') : t('Chain complete.')}
          </div>
          {chainView(LINKS, ' nc-chain-done')}
          <div className="arc-over-btns">
            <button className="arc-primary" onClick={begin}>{t('▶ Play again')}</button>
          </div>
        </div>
      </div>
    )
  }

  const first = letters(current.country).first
  const prev = idx > 0 ? items[idx - 1].country : null
  return (
    <div className="arc-wrap nc">
      <div className="tf-top">
        <span className="tf-score">🔗 {idx + 1} / {LINKS}</span>
        {untimed
          ? <span className="nc-free">∞ {t('Untimed')}</span>
          : <>
              <div className="tf-timer"><span style={{ width: `${(left / TOTAL_MS) * 100}%` }} className={left < 20000 ? 'low' : ''} /></div>
              <span className="tf-clock">{clock(left)}</span>
              <button className="nc-inf" onClick={() => setConfirmFree(true)} title={t('Play untimed')} aria-label={t('Play untimed')}>∞</button>
            </>}
      </div>

      <div className="nc-q">
        <div className="nc-clue">
          {current.clue === 'flag'
            ? <FlagImg emoji={COUNTRY_INFO[current.country].flag} className="nc-flag" />
            : <div className="nc-cap"><span>{t('Capital')}</span><strong>{capName(CAPITALS[current.country][0])}</strong></div>}
        </div>
        <div className="nc-need">
          <span className="nc-need-label">{prev ? t('Starts with the last letter of {c}', { c: localName(prev) }) : t('Starts with')}</span>
          <span className="nc-letter">{first}</span>
        </div>
      </div>

      <form className="cg-form" onSubmit={submit}>
        <input ref={inputRef} className="tq-input" value={input} autoComplete="off" spellCheck={false}
          placeholder={t('Type a country starting with {l}…', { l: first })} onChange={e => { setInput(e.target.value); setMsg(null) }} />
        <button className="tq-btn tq-btn-primary" type="submit">{t('Answer')}</button>
        <button className="tq-btn" type="button" onClick={skip}>{t('Skip')}</button>
      </form>
      <div className={`cg-msg${msg?.err ? ' err' : ''}`} role="status">{msg?.text ?? ''}</div>
      {chainView(idx)}
      {confirmFree && <UntimedConfirm onCancel={() => setConfirmFree(false)} onConfirm={goUntimed} />}
    </div>
  )
}
