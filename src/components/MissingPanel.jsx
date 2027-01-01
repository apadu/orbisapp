import { useState, useEffect, useRef, useCallback } from 'react'
import SetupCard from './SetupCard'
import GiveUpButton from './GiveUpButton'
import GameHeader from './GameHeader'
import GameSummary from './GameSummary'
import { resolveAlias } from '../utils/aliases'
import { t, cn } from '../i18n'
import { setPoolSize } from '../utils/results'
import { useGameHud } from '../utils/hudStore'
import { plain } from '../utils/plain'

const TOTAL = 20
const SECS  = 240   // 4 minutes
const PB_KEY = 'orbis_blind_map_pb'

// Too small to identify by shape on the globe
const EXCLUDED = new Set([
  'Antigua and Barbuda', 'Barbados', 'Grenada', 'Saint Lucia',
  'Saint Kitts and Nevis', 'Saint Vincent and the Grenadines',
  'Trinidad and Tobago', 'Dominica',
  'Andorra', 'Liechtenstein', 'Monaco', 'Vatican', 'San Marino',
  'Bahrain', 'Singapore', 'Brunei', 'Timor-Leste',
  'Gambia',
])

const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function loadPB() {
  try { return JSON.parse(localStorage.getItem(PB_KEY)) ?? null } catch { return null }
}
function savePB(secs) {
  try { localStorage.setItem(PB_KEY, JSON.stringify(secs)) } catch {}
}

export default function MissingPanel({ gameCountries, countryInfo, onHiddenChange, onMissedChange, onFoundChange, onComplete }) {
  const [phase,      setPhase]      = useState('idle')
  const [target,     setTarget]     = useState([])
  const [found,      setFound]      = useState([])
  const [timeLeft,   setTimeLeft]   = useState(SECS)
  const [input,      setInput]      = useState('')
  const [flash,      setFlash]      = useState(null)
  const [pb,         setPb]         = useState(loadPB)       // seconds (lower = better), null if none
  const [finishTime, setFinishTime] = useState(null)         // seconds used this run
  const [isNewPB,    setIsNewPB]    = useState(false)

  const inputRef  = useRef(null)
  const timerRef  = useRef(null)
  const targetRef = useRef([])
  const foundRef  = useRef([])

  targetRef.current = target
  useEffect(() => { setPoolSize('missing', target.length) }, [target.length])
  foundRef.current  = found

  const stillHidden = target.filter(n => !found.includes(n))

  // ── Tell the globe which countries to hide ────────────────────────────────
  useEffect(() => {
    if (phase === 'playing') {
      onHiddenChange(new Set(target.filter(n => !found.includes(n))))
      onFoundChange?.(found)
    } else {
      onHiddenChange(new Set())
      // done: report the final list too — the last answer ends the game in the same render,
      // and without this the last country stayed uncoloured instead of green
      onFoundChange?.(phase === 'idle' ? [] : found)
    }
  }, [phase, found, target, onHiddenChange, onFoundChange])

  // ── End game ─────────────────────────────────────────────────────────────
  const endGame = useCallback((completedAll = false, timeUsed = null) => {
    clearInterval(timerRef.current)
    setPhase('done')
    const missedNames = targetRef.current.filter(n => !foundRef.current.includes(n))
    onMissedChange(missedNames)
    onHiddenChange(new Set())

    if (completedAll && timeUsed !== null) {
      setFinishTime(timeUsed)
      const prevPB = loadPB()
      if (prevPB === null || timeUsed < prevPB) {
        savePB(timeUsed)
        setPb(timeUsed)
        setIsNewPB(true)
      } else {
        setIsNewPB(false)
      }
      onComplete?.()
    }
  }, [onMissedChange, onHiddenChange, onComplete])

  // ── Countdown timer ───────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'playing') return
    timerRef.current = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) { endGame(false, null); return 0 }
        return t - 1
      })
    }, 1000)
    return () => clearInterval(timerRef.current)
  }, [phase, endGame])

  // ── Start / restart ───────────────────────────────────────────────────────
  const startGame = () => {
    clearInterval(timerRef.current)
    onMissedChange([])
    const picked = [...gameCountries]
      .filter(f => !EXCLUDED.has(f.properties.NAME))
      .sort(() => Math.random() - 0.5)
      .slice(0, TOTAL)
      .map(f => f.properties.NAME)
    setTarget(picked)
    targetRef.current = picked
    setFound([])
    foundRef.current = []
    setTimeLeft(SECS)
    setInput('')
    setFlash(null)
    setFinishTime(null)
    setIsNewPB(false)
    setPhase('playing')
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  // ── Guess checking ────────────────────────────────────────────────────────
  const tryGuess = (raw) => {
    if (phase !== 'playing') return
    const resolved = resolveAlias(raw, targetRef.current)
    if (!resolved) return
    const curr = foundRef.current
    if (curr.includes(resolved)) return

    const next = [...curr, resolved]
    foundRef.current = next
    setFound(next)
    setInput('')
    setFlash('correct')
    setTimeout(() => setFlash(null), 500)

    if (next.length === targetRef.current.length) {
      // All found — capture time used before clearing timer
      setTimeLeft(t => {
        const used = SECS - t
        endGame(true, used)
        return t
      })
    }
  }

  const handleInputChange = e => {
    const val = e.target.value
    setInput(val)
    tryGuess(val)
  }

  const [confirmGiveUp, setConfirmGiveUp] = useState(false)
  const handleGiveUp    = () => setConfirmGiveUp(true)
  const cancelGiveUp    = () => { setConfirmGiveUp(false); inputRef.current?.focus() }
  const confirmGiveUpFn = () => { setConfirmGiveUp(false); endGame(false, null) }

  const urgent = timeLeft <= 30 && phase === 'playing'

  // ── Setup screen ──────────────────────────────────────────────────────────
  // Phones: key numbers stay visible over the globe
  useGameHud(phase === 'playing' ? [{ icon: '✓', text: `${found.length}/${TOTAL}` }, { icon: '⏳', text: fmt(timeLeft), urgent }] : null)
  if (phase === 'idle') {
    return (
      <SetupCard
        mode="missing"
        icon="🗺️"
        title={t('Blind Map')}
        desc={t('20 countries vanish from the globe. You have 4 minutes to bring them back.')}
        rules={[
          plain(t('⏱ 4 minutes on the clock')),
          plain(t('🌍 Countries reappear as you find them')),
          t('🔴 Missed ones revealed in red at the end'),
          plain(t('🔹 Tiny countries are left out — too small to spot')),
        ]}
        typeToStart
        onStart={(_, typed) => { startGame(); if (typed) setInput(typed) }}
      />
    )
  }

  // ── Playing / Done screen ─────────────────────────────────────────────────
  return (
    <div className="missing-panel">
      <GameHeader title={t('Blind Map')} />
      {/* Progress bar + timer */}
      <div className="missing-header">
        <div className="missing-progress-wrap">
          <div className="missing-progress-bar">
            <div
              className="missing-progress-fill"
              style={{ width: `${(found.length / TOTAL) * 100}%` }}
            />
          </div>
          <span className="missing-count">{found.length} / {TOTAL}</span>
        </div>
        <div className={`missing-timer ${urgent ? 'urgent' : ''}`}>
          {fmt(timeLeft)}
        </div>
      </div>

      {/* Input + give up (playing only) */}
      {phase === 'playing' && (
        <div className="missing-form">
          <input
            ref={inputRef}
            className={`missing-input ${flash ?? ''}`}
            value={input}
            onChange={handleInputChange}
            placeholder={t('Type a country name…')}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <GiveUpButton compact onConfirm={confirmGiveUpFn} />
        </div>
      )}

      {/* Done banner */}
      {phase === 'done' && (
        <div className="missing-done-banner">
          {found.length === TOTAL ? (
            <div className="missing-perfect-wrap">
              <span className="missing-perfect">{plain(t('🎉 Perfect! All 20 found!'))}</span>
              <span className="missing-finish-time">{t('Time:')} {fmt(finishTime)}</span>
              {isNewPB
                ? <span className="missing-new-pb">{plain(t('🏆 New personal best!'))}</span>
                : pb !== null && <span className="missing-pb-ref">{t('PB:')} {fmt(pb)}</span>
              }
            </div>
          ) : (
            <span className="missing-score">{found.length === 0 ? t('No countries found.') : t('Found {length} of 20', { length: found.length })}</span>
          )}
          <button className="missing-start-btn" onClick={startGame}>{t('Play Again')}</button>
        </div>
      )}

      {/* End-of-game summary */}
      {phase === 'done' && (
        <GameSummary
          noun={t('countries')}
          total={TOTAL}
          timeLabel={finishTime != null ? fmt(finishTime) : null}
          found={found.map(n => ({ label: cn(n), icon: countryInfo[n]?.flag }))}
          missed={stillHidden.map(n => ({ label: cn(n), icon: countryInfo[n]?.flag }))}
        />
      )}

      {/* Found list (live, during play) */}
      {phase !== 'done' && found.length > 0 && (
        <div className="missing-list-block">
          <div className="missing-list-header found-header">{plain(t('✓ Found ('))}{found.length})</div>
          {[...found].reverse().map(name => (
            <div key={name} className="missing-list-item found-item">
              <span className="missing-item-flag">{countryInfo[name]?.flag ?? '🏳️'}</span>
              <span className="missing-item-name">{cn(name)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
