import { useEffect, useState } from 'react'
import { MAX_QUIZZES, openShared } from '../../utils/classQuizzes'
import { answerOf, promptOf } from '../../utils/classQuestions'
import { localName } from '../../utils/aliases'
import { t } from '../../i18n'

const about = (q) => (q.kind === 'flag' || q.kind === 'map' ? `${promptOf(q)} (${localName(q.key)})` : `${promptOf(q)} — ${q.kind === 'text' ? q.answers.join(', ') : answerOf(q)}`)

/** A colleague's link (/class?quiz=…): look at the quiz, keep a copy. */
export default function Shared({ id, signedIn, onSignIn, quizzes, onKept, onClose }) {
  const [quiz, setQuiz] = useState(undefined)          // undefined = loading · null = not there
  const [state, setState] = useState('')               // '' · error · saving · failed
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!signedIn) return
    let live = true
    setState('')
    openShared(id).then(q => { if (live) setQuiz(q) }, () => { if (live) setState('error') })
    return () => { live = false }
  }, [id, signedIn, attempt])

  const back = <button className="cls-link" onClick={onClose}>{t('Back')}</button>
  if (!signedIn) return <div className="cls-note"><h1>{t('A colleague sent you a quiz')}</h1><p>{t('Sign in to see it and keep a copy. It\'s free.')}</p><div className="cls-acts"><button className="hn-btn" onClick={onSignIn}>{t('Sign in')}</button>{back}</div></div>
  if (state === 'error') return <div className="cls-note"><p role="alert">{t('That didn\'t work. Check your connection and try again.')}</p><div className="cls-acts"><button className="hn-btn" onClick={() => setAttempt(a => a + 1)}>{t('Try again')}</button>{back}</div></div>
  if (quiz === undefined || !quizzes.list) return <div className="cls-note"><p>{t('Loading…')}</p></div>
  if (!quiz) return <div className="cls-note"><p>{t('This link doesn\'t work any more. Ask your colleague for a new one.')}</p>{back}</div>

  const full = quizzes.list.length >= MAX_QUIZZES
  const keep = async () => { setState('saving'); if (await quizzes.save(quiz)) onKept(); else setState('failed') }
  return (
    <div className="cls-mine">
      <div><p>{t('A colleague sent you a quiz')}</p><h1>{quiz.title}</h1></div>
      <ol className="cls-peek">{quiz.questions.map((q, i) => <li key={i}>{about(q)}</li>)}</ol>
      {full && <p className="cls-bad">{t('You already have {n} quizzes, the most there\'s room for. Delete one first.', { n: MAX_QUIZZES })}</p>}
      {state === 'failed' && <p className="cls-bad" role="alert">{t('It couldn\'t be saved. Check your connection and try again.')}</p>}
      <div className="cls-acts"><button className="hn-btn" disabled={full || state === 'saving'} onClick={keep}>{t('Keep a copy')}</button>{back}</div>
      <p className="cls-foot">{t('The copy is yours: you can change it, and your colleague\'s stays as it is.')}</p>
    </div>
  )
}
