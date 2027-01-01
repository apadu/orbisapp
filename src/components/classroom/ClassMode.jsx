import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthContext'
import { cleanCode } from '../../utils/findRoom'
import { cleanName, forgetPupil, openClass, savedPupil } from './rooms'
import Teacher from './Teacher'
import Pupil from './Pupil'
import Quizzes from './Quizzes'
import Shared from './Shared'
import { useClassQuizzes } from '../../utils/classQuizzes'
import { t } from '../../i18n'

/**
 * Class mode (/class): a teacher asks, the whole class answers from their own screens.
 * Pupils need no account and give only a first name, which is never saved (see rooms.js).
 */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map(b => CODE_CHARS[b % 32]).join('')
const codeInUrl = () => cleanCode(new URLSearchParams(window.location.search).get('room'))
const quizInUrl = () => { const id = new URLSearchParams(window.location.search).get('quiz') ?? ''; return /^[0-9a-f-]{36}$/.test(id) ? id : '' }
function putInUrl(code) {
  const u = new URL(window.location.href)
  u.searchParams.delete('quiz')
  if (code) u.searchParams.set('room', code); else u.searchParams.delete('room')
  window.history.replaceState(window.history.state, '', u)
}

export default function ClassMode({ features }) {
  const auth = useAuth()
  const [teaching, setTeaching] = useState(openClass)                 // the code of the class opened in this tab
  const [code, setCode] = useState(codeInUrl)
  const [name, setName] = useState(() => savedPupil(codeInUrl()))
  const [inside, setInside] = useState(() => !!savedPupil(codeInUrl()))

  const [writing, setWriting] = useState(false)                       // "My quizzes", without a class
  const [gift, setGift] = useState(quizInUrl)                         // a colleague's quiz, from its link
  const quizzes = useClassQuizzes(auth.user?.id ?? null)

  const wrap = (x) => <div className="hn cls">{x}</div>
  if (!supabase) return wrap(<div className="cls-note"><p>{t('Multiplayer needs an internet connection to the GeoFeverr server.')}</p></div>)
  if (!features.length) return wrap(<div className="cls-note"><p>{t('Loading…')}</p></div>)
  if (gift) {
    const done = () => { putInUrl(''); setGift('') }
    return wrap(<Shared id={gift} signedIn={!!auth.user} onSignIn={auth.openAuth} quizzes={quizzes} onClose={done} onKept={() => { done(); setWriting(true) }} />)
  }
  if (teaching) return wrap(<Teacher key={teaching} code={teaching} features={features} quizzes={quizzes} onClose={() => { setTeaching(null); setCode(''); putInUrl('') }} />)
  if (inside) return wrap(<Pupil key={code} code={code} name={cleanName(name)} features={features} onLeave={() => { forgetPupil(); setInside(false); setName(''); setCode(''); putInUrl('') }} />)

  if (writing && auth.user) return wrap(<Quizzes quizzes={quizzes} onClose={() => setWriting(false)} />)

  const join = (e) => {
    e.preventDefault()
    if (code.length !== 5 || !cleanName(name)) return
    putInUrl(code); setInside(true)
  }
  return wrap(
    <div className="cls-door">
      <section>
        <h1>{t('Join your class')}</h1>
        <form onSubmit={join}>
          <label>{t('Code from your teacher')}
            <input className="cls-codein" value={code} onChange={e => setCode(cleanCode(e.target.value))} placeholder="K7PQ2" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          </label>
          <label>{t('Your first name')}
            <input value={name} maxLength={16} onChange={e => setName(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          <button className="hn-btn" disabled={code.length !== 5 || !cleanName(name)}>{t('Join')}</button>
        </form>
        <p className="cls-foot">{t('Only your teacher sees your name and answers. Nothing is saved after the class.')}</p>
      </section>
      <section>
        <h2>{t('For teachers')}</h2>
        <p>{t('Open a class, show the code on the projector, and everyone answers from their own phone or computer. Pupils need no account.')}</p>
        <ul>
          <li>{t('Flags, capitals, countries on the map, or the regions of one country')}</li>
          <li>{t('Or your own questions, from your lesson')}</li>
          <li>{t('You see what the class gets right and what it mixes up')}</li>
          <li>{t('Up to {n} pupils', { n: 40 })}</li>
        </ul>
        {auth.user
          ? <div className="cls-acts"><button className="hn-btn hn-btn-ink" onClick={() => { const c = newCode(); putInUrl(''); setTeaching(c) }}>{t('Open a class')}</button><button className="cls-link" onClick={() => setWriting(true)}>{t('My quizzes')}</button></div>
          : <><button className="hn-btn hn-btn-ink" onClick={auth.openAuth}>{t('Sign in')}</button><p className="cls-foot">{t('You need an account to open a class.')}</p></>}
      </section>
    </div>,
  )
}
