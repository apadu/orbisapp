import { useEffect, useRef, useState } from 'react'
import { useLeft, usePupil } from './rooms'
import Question from './Question'
import RubberStamp from '../RubberStamp'
import { answerOf, isRight, readAnswer } from '../../utils/classQuestions'
import { showWrong } from '../../utils/answerFx'
import { t, lang, setLang } from '../../i18n'

/** A pupil's screen: the question, one box, and only their own result. */
export default function Pupil({ code, name, features, onLeave }) {
  const { me, status, teacher, g, deadline, sent, answer } = usePupil(code, name)
  const [input, setInput] = useState('')
  const [err, setErr] = useState('')
  const box = useRef(null)
  const left = useLeft(g?.phase === 'ask' ? deadline : 0)
  const mine = sent && g && sent.i === g.i ? sent : null
  const late = left === 0

  // somebody who never chose a language gets the teacher's
  useEffect(() => {
    try { if (g?.lang && g.lang !== lang && !localStorage.getItem('orbis-lang')) setLang(g.lang) } catch { /* private mode */ }
  }, [g?.lang])
  useEffect(() => { setInput(''); setErr(''); if (g?.phase === 'ask') setTimeout(() => box.current?.focus(), 50) }, [g?.phase, g?.i])
  useEffect(() => { if (err) showWrong(box.current) }, [err])

  const send = (e) => {
    e.preventDefault()
    const text = input.trim()
    if (!text || late) return
    const keys = readAnswer(g.q, text, features)
    if (!keys.length) { setErr(''); setTimeout(() => setErr(t('I don\'t know that name. Check how it\'s written.'))); return }
    setErr(''); setInput(''); answer(g.i, keys, text)
  }

  const note = {
    connecting: t('Connecting…'),
    error: t('Could not connect to the room. Check your connection and try again.'),
    none: t('There\'s no class with the code {code}. Check it with your teacher.', { code }),
    full: t('This class is full.'),
    out: t('The teacher took you out of this class.'),
    ended: t('The class is over. Your name and answers were deleted.'),
  }[status]
  if (note || !g) return <div className="cls-note"><p role="status">{note ?? t('Connecting…')}</p>{status !== 'connecting' && <button className="hn-btn" onClick={onLeave}>{t('Back')}</button>}</div>

  const away = !teacher && <p className="cls-away" role="status">{t('The teacher\'s connection dropped. Stay here, it will carry on.')}</p>
  const score = g.scores?.[me]

  if (g.phase === 'lobby') return <div className="cls-note"><h2>{t('You\'re in, {name}', { name })}</h2><p>{t('Wait for your teacher to start.')}</p>{away}<button className="cls-link" onClick={onLeave}>{t('Leave')}</button></div>
  if (g.phase === 'over') return (
    <div className="cls-note">
      {score != null && <RubberStamp big={`${score}/${g.n}`} small={name} />}
      <h2>{score == null ? t('That\'s all') : t('{n} right out of {m}', { n: score, m: g.n })}</h2>
      <p>{t('Only you and your teacher can see this.')}</p>{away}
    </div>
  )

  const right = mine && isRight(g.q, mine.keys)
  return (
    <div className="cls-play cls-pupil">
      <div className="cls-line"><span>{t('Question {n} of {m}', { n: g.i + 1, m: g.n })}</span>{left != null && <b className={`cls-clock${left <= 5 ? ' low' : ''}`}>{left}</b>}</div>
      <Question q={g.q} features={features} />
      {g.phase === 'ask' ? (
        <>
          <form className="cls-form" onSubmit={send}>
            <input ref={box} value={input} onChange={e => { setInput(e.target.value); setErr('') }} disabled={late} maxLength={60} aria-label={t('Your answer…')}
              placeholder={mine ? t('Change your answer…') : t('Your answer…')} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="send" />
            <button className="hn-btn" disabled={late || !input.trim()}>{t('Send')}</button>
          </form>
          <p className={`cls-msg${err ? ' err' : ''}`} role="status">{err || (mine ? (mine.got ? t('Sent: {a}', { a: answerOf(g.q, mine.keys[0]) }) : t('Sending…')) : late ? t('Time\'s up') : '')}</p>
        </>
      ) : (
        <div className="cls-answer">
          <p className={`cls-right${right ? '' : ' miss'}`}>{right ? t('Right!') : mine ? t('Not this time') : t('No answer')}</p>
          <p>{t('The answer: {a}', { a: answerOf(g.q) })}{mine && !right && <> · {t('You wrote: {a}', { a: answerOf(g.q, mine.keys[0]) })}</>}</p>
        </div>
      )}
      {away}
    </div>
  )
}
