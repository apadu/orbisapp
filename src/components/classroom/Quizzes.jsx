import { useState } from 'react'
import { openShare } from '../../utils/shareStore'
import { MAX_ANSWER, MAX_QUESTIONS, MAX_QUIZZES, MAX_TEXT, quizLink } from '../../utils/classQuizzes'
import { CAPITALS } from '../../utils/capitals'
import { COUNTRY_INFO } from '../../utils/countryInfo'
import { localName, resolveAlias } from '../../utils/aliases'
import { t, locale } from '../../i18n'

const KINDS = [
  ['text', () => t('My own question')], ['flag', () => t('The flag of a country')], ['map', () => t('A country on the map')],
  ['capital', () => t('The capital of a country')], ['by-capital', () => t('The country of a capital')],
]
const COUNTRIES = Object.keys(COUNTRY_INFO)
const NAMES = COUNTRIES.map(localName).sort((a, b) => a.localeCompare(b, locale))
let rowN = 0
const blank = (x) => ({ id: ++rowN, kind: 'text', text: '', answers: '', pic: '', country: '', ...x })
const toRow = (q) => (q.kind === 'text'
  ? blank({ text: q.text, answers: q.answers.join('; '), pic: q.pic?.kind ?? '', country: q.pic ? localName(q.pic.key) : '' })
  : blank({ kind: q.kind, country: localName(q.key) }))
const isEmpty = (r) => r.kind === 'text' && !r.text.trim() && !r.answers.trim() && !r.pic
/** A row → a question, or { error } */
function toQuestion(r) {
  const needsCountry = r.kind !== 'text' || r.pic
  const key = needsCountry ? resolveAlias(r.country, COUNTRIES) : null
  if (r.kind === 'text') {
    const answers = r.answers.split(';').map(a => a.trim()).filter(Boolean)
    if (!r.text.trim()) return { error: t('Write the question.') }
    if (!answers.length) return { error: t('Write the right answer.') }
    if (answers.some(a => a.length > MAX_ANSWER)) return { error: t('An answer can have {n} letters at most.', { n: MAX_ANSWER }) }
    if (r.pic && !key) return { error: t('Choose a country from the list.') }
    return { kind: 'text', text: r.text, answers, ...(r.pic ? { pic: { kind: r.pic, key } } : {}) }
  }
  if (!key) return { error: t('Choose a country from the list.') }
  if (r.kind.includes('capital') && !CAPITALS[key]) return { error: t('Choose another country: we don\'t have its capital.') }
  return { kind: r.kind, key }
}

/** "question = answer" lines, or two columns copied from a spreadsheet */
function readList(text) {
  return text.split(/\r?\n/).map(l => {
    const at = l.includes('\t') ? l.indexOf('\t') : l.lastIndexOf('=')
    return at > 0 ? { text: l.slice(0, at).trim().slice(0, MAX_TEXT), answers: l.slice(at + 1).replace(/\t/g, ' ').trim() } : null
  }).filter(x => x?.text && x.answers).map(blank)
}

function Editor({ quiz, onSave, onClose }) {
  const [title, setTitle] = useState(quiz?.title ?? '')
  const [rows, setRows] = useState(() => (quiz ? quiz.questions.map(toRow) : [blank()]))
  const [dirty, setDirty] = useState(false)
  const [tried, setTried] = useState(false)
  const [state, setState] = useState('')               // '' · saving · failed
  const [leaving, setLeaving] = useState(false)
  const [paste, setPaste] = useState(null)             // the text of the pasted list, or null

  const change = (fn) => { setRows(fn); setDirty(true); setState('') }
  const set = (id, patch) => change(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)))
  const up = (i) => change(rs => { const n = [...rs]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n })
  const used = rows.filter(r => !isEmpty(r)), read = used.map(toQuestion)
  const pasted = paste ? readList(paste) : []

  const save = async () => {
    setTried(true)
    if (!title.trim() || !used.length || read.some(q => q.error)) return
    setState('saving')
    if (await onSave({ id: quiz?.id ?? crypto.randomUUID(), title, questions: read })) onClose()
    else setState('failed')
  }
  const addPasted = () => { change(rs => [...rs.filter(r => !isEmpty(r)), ...pasted].slice(0, MAX_QUESTIONS)); setPaste(null) }

  return (
    <div className="cls-edit">
      <label className="cls-edit-title">{t('Name of the quiz')}
        <input value={title} maxLength={60} onChange={e => { setTitle(e.target.value); setDirty(true) }} placeholder={t('e.g. Rivers of Europe, class 6B')} />
        {tried && !title.trim() && <span className="cls-bad">{t('Give it a name.')}</span>}
      </label>
      <datalist id="cls-countries">{NAMES.map(n => <option key={n} value={n} />)}</datalist>
      <ol className="cls-rows">
        {rows.map((r, i) => {
          const error = tried && !isEmpty(r) && toQuestion(r).error
          return (
            <li key={r.id}>
              <b className="cls-row-n">{i + 1}</b>
              <div className="cls-row">
                <label>{t('Kind')}<select value={r.kind} onChange={e => set(r.id, { kind: e.target.value })}>{KINDS.map(([id, label]) => <option key={id} value={id}>{label()}</option>)}</select></label>
                {r.kind === 'text' ? <>
                  <label className="wide">{t('Question')}<input value={r.text} maxLength={MAX_TEXT} onChange={e => set(r.id, { text: e.target.value })} placeholder={t('e.g. What river runs through Vienna?')} /></label>
                  <label className="wide">{t('Right answer')}<input value={r.answers} onChange={e => set(r.id, { answers: e.target.value })} placeholder={t('e.g. Danube; the Danube')} /></label>
                  <label>{t('Picture')}<select value={r.pic} onChange={e => set(r.id, { pic: e.target.value })}><option value="">{t('None')}</option><option value="flag">{t('A flag')}</option><option value="map">{t('A country on the map')}</option></select></label>
                </> : null}
                {(r.kind !== 'text' || r.pic) && <label>{t('Country')}<input value={r.country} list="cls-countries" onChange={e => set(r.id, { country: e.target.value })} autoComplete="off" /></label>}
                {error && <span className="cls-bad">{error}</span>}
              </div>
              <div className="cls-row-acts">
                <button aria-label={t('Move question {n} up', { n: i + 1 })} disabled={i === 0} onClick={() => up(i)}>↑</button>
                <button aria-label={t('Delete question {n}', { n: i + 1 })} onClick={() => change(rs => (rs.length > 1 ? rs.filter(x => x.id !== r.id) : [blank()]))}>✕</button>
              </div>
            </li>
          )
        })}
      </ol>
      {rows.length < MAX_QUESTIONS
        ? <div className="cls-acts">
            <button className="hn-btn hn-btn-paper" onClick={() => change(rs => [...rs, blank({ kind: rs.at(-1)?.kind ?? 'text' })])}>{t('Add a question')}</button>
            <button className="cls-link" aria-expanded={paste !== null} onClick={() => setPaste(p => (p === null ? '' : null))}>{t('Paste a list')}</button>
          </div>
        : <p className="cls-foot">{t('That\'s the most a quiz can have: {n} questions.', { n: MAX_QUESTIONS })}</p>}
      {paste !== null && (
        <div className="cls-paste">
          <label>{t('One question on each line, then = and the answer. Two columns copied from Excel work too.')}
            <textarea rows={6} value={paste} onChange={e => setPaste(e.target.value)} placeholder={t('What river runs through Vienna? = Danube')} />
          </label>
          <button className="hn-btn hn-btn-paper" disabled={!pasted.length} onClick={addPasted}>{t('Add them: {n}', { n: pasted.length })}</button>
        </div>
      )}
      <p className="cls-foot">{t('Several answers are right? Put ; between them. Capital letters, accents and spaces don\'t matter.')}</p>
      {tried && !used.length && <p className="cls-bad">{t('Write at least one question.')}</p>}
      {state === 'failed' && <p className="cls-bad" role="alert">{t('It couldn\'t be saved. Check your connection and try again.')}</p>}
      <div className="cls-acts">
        <button className="hn-btn" disabled={state === 'saving'} onClick={save}>{t('Save the quiz')}</button>
        {leaving
          ? <span className="cls-sure">{t('Leave without saving?')} <button className="cls-link" onClick={onClose}>{t('Leave')}</button> <button className="cls-link" onClick={() => setLeaving(false)}>{t('Keep writing')}</button></span>
          : <button className="cls-link" onClick={() => (dirty ? setLeaving(true) : onClose())}>{t('Back')}</button>}
      </div>
    </div>
  )
}

/** "My quizzes": the list, and the editor. onPlay: in an open class, picks the quiz for it. */
export default function Quizzes({ quizzes, onClose, onPlay }) {
  const { list, inBrowser, save, remove, share } = quizzes
  const [editing, setEditing] = useState(null)         // null · 'new' · a quiz
  const [sure, setSure] = useState(null)
  const [sending, setSending] = useState(null)         // the quiz whose link is being shown
  const [failed, setFailed] = useState(false)
  const send = async (q) => {
    setFailed(false); setSending(null)
    if (q.shared || await share(q.id, true)) setSending(q.id); else setFailed(true)
  }

  if (editing) return <Editor quiz={editing === 'new' ? null : editing} onSave={save} onClose={() => setEditing(null)} />
  return (
    <div className="cls-mine">
      <h1>{t('My quizzes')}</h1>
      {!list ? <p>{t('Loading…')}</p> : list.length === 0
        ? <p>{t('None yet. Write the questions from your lesson, and the class answers them live.')}</p>
        : <ul>{list.map(q => (
            <li key={q.id}>
              <b>{q.title}</b><span>{t('Questions: {n}', { n: q.questions.length })}</span>
              {sure === q.id
                ? <span className="cls-sure">{t('Delete it?')} <button className="cls-link" onClick={() => { remove(q.id); setSure(null) }}>{t('Delete')}</button> <button className="cls-link" onClick={() => setSure(null)}>{t('Keep it')}</button></span>
                : <span className="cls-mine-acts">
                    {onPlay && <button className="cls-link" onClick={() => onPlay(q.id)}>{t('Use it now')}</button>}
                    <button className="cls-link" onClick={() => setEditing(q)}>{t('Edit')}</button>
                    <button className="cls-link" aria-expanded={sending === q.id} onClick={() => (sending === q.id ? setSending(null) : send(q))}>{t('Send to a colleague')}</button>
                    <button className="cls-link" onClick={() => setSure(q.id)}>{t('Delete')}</button>
                  </span>}
              {sending === q.id && q.shared && (
                <div className="cls-send">
                  <p>{t('Whoever opens the link sees the questions and the answers, and can keep a copy. Send it to colleagues, not to the class.')}</p>
                  <input readOnly value={quizLink(q.id)} aria-label={t('The link')} onFocus={e => e.target.select()} />
                  <div className="cls-acts">
                    <button className="hn-btn hn-btn-paper" onClick={() => openShare({ title: q.title, text: t('A geography quiz for your class: {title}', { title: q.title }), url: quizLink(q.id) })}>{t('Send the link')}</button>
                    <button className="cls-link" onClick={async () => { if (await share(q.id, false)) setSending(null); else setFailed(true) }}>{t('Turn the link off')}</button>
                  </div>
                </div>
              )}
            </li>
          ))}</ul>}
      {failed && <p className="cls-bad" role="alert">{t('That didn\'t work. Check your connection and try again.')}</p>}
      {inBrowser && <p className="cls-away">{t('Saved only in this browser for now. They move into your account when the connection to it works.')}</p>}
      <div className="cls-acts">
        {list && list.length < MAX_QUIZZES && <button className="hn-btn" onClick={() => setEditing('new')}>{t('Write a quiz')}</button>}
        <button className="cls-link" onClick={onClose}>{t('Back')}</button>
      </div>
    </div>
  )
}
