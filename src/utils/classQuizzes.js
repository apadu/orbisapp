/**
 * The quizzes a teacher writes for class mode: kept in their account (supabase/class_quizzes.sql),
 * so a quiz written at home can be played at school. When the account can't be reached they're kept
 * in this browser and moved into the account the next time it works.
 *   quiz { id, title, questions, shared? }     questions: see classQuestions.js
 * A shared quiz has a link, /class?quiz=<id>; whoever opens it keeps a copy of their own.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { COUNTRY_INFO } from './countryInfo'

export const MAX_QUESTIONS = 30, MAX_QUIZZES = 50, MAX_TEXT = 200, MAX_ANSWER = 60
const COUNTRY_KINDS = new Set(['flag', 'map', 'capital', 'by-capital'])

const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
function cleanQuestion(q) {
  if (COUNTRY_KINDS.has(q?.kind)) return COUNTRY_INFO[q.key] ? { kind: q.kind, key: q.key } : null
  const text = line(q?.text, MAX_TEXT), answers = (Array.isArray(q?.answers) ? q.answers : []).map(a => line(a, MAX_ANSWER)).filter(Boolean).slice(0, 10)
  if (q?.kind !== 'text' || !text || !answers.length) return null
  const pic = ['flag', 'map'].includes(q.pic?.kind) && COUNTRY_INFO[q.pic.key] ? { pic: { kind: q.pic.kind, key: q.pic.key } } : {}
  return { kind: 'text', text, answers, ...pic }
}
export function cleanQuiz(q) {
  const questions = (Array.isArray(q?.questions) ? q.questions : []).map(cleanQuestion).filter(Boolean).slice(0, MAX_QUESTIONS)
  const title = line(q?.title, 60)
  return typeof q?.id === 'string' && title && questions.length ? { id: q.id, title, questions, ...(q.shared === true ? { shared: true } : {}) } : null
}

const KEY = (uid) => `class-quizzes-${uid}`
const readLocal = (uid) => { try { return (JSON.parse(localStorage.getItem(KEY(uid))) ?? []).map(cleanQuiz).filter(Boolean) } catch { return [] } }
function writeLocal(uid, list) {
  try { if (list.length) localStorage.setItem(KEY(uid), JSON.stringify(list)); else localStorage.removeItem(KEY(uid)); return true } catch { return false }
}
const upload = async (q) => { const { error } = await supabase.from('class_quizzes').upsert({ id: q.id, title: q.title, questions: q.questions }); return !error }

export function useClassQuizzes(uid) {
  const [list, setList] = useState(null)              // null = loading
  const [inBrowser, setInBrowser] = useState(false)   // some are only in this browser
  const listRef = useRef([])
  const show = useCallback((next) => { listRef.current = next; setList(next) }, [])

  useEffect(() => {
    if (!uid) { show([]); return }
    let live = true
    setList(null)
    ;(async () => {
      const waiting = readLocal(uid), left = []
      let rows = []
      try {
        const { data, error } = await supabase.from('class_quizzes').select('*').order('updated_at', { ascending: false })
        if (error) throw error
        rows = data.map(cleanQuiz).filter(Boolean)
        for (const q of waiting) if (!await upload(q)) left.push(q)
      } catch { left.push(...waiting) }
      writeLocal(uid, left)
      if (!live) return
      setInBrowser(left.length > 0)
      show([...waiting, ...rows.filter(r => !waiting.some(q => q.id === r.id))])
    })()
    return () => { live = false }
  }, [uid, show])

  /** → false when it could be kept nowhere */
  const save = useCallback(async (quiz) => {
    const q = cleanQuiz(quiz)
    if (!q || !uid) return false
    const others = readLocal(uid).filter(x => x.id !== q.id)
    let ok = await upload(q).catch(() => false)
    if (ok) writeLocal(uid, others)
    else { ok = writeLocal(uid, [q, ...others]); if (ok) setInBrowser(true) }
    if (ok) show([q, ...listRef.current.filter(x => x.id !== q.id)])
    return ok
  }, [uid, show])
  const remove = useCallback(async (id) => {
    const local = readLocal(uid)
    const { error } = await supabase.from('class_quizzes').delete().eq('id', id).then(r => r, e => ({ error: e }))
    if (error && !local.some(q => q.id === id)) return false
    writeLocal(uid, local.filter(q => q.id !== id))
    show(listRef.current.filter(q => q.id !== id))
    return true
  }, [uid, show])

  /** Turns its link on or off → worked? */
  const share = useCallback(async (id, on) => {
    const q = listRef.current.find(x => x.id === id)
    if (!q || !uid) return false
    try {
      if (readLocal(uid).some(x => x.id === id)) {          // it has to be in the account first
        if (!await upload(q)) return false
        writeLocal(uid, readLocal(uid).filter(x => x.id !== id))
      }
      const { data, error } = await supabase.from('class_quizzes').update({ shared: on }).eq('id', id).select('id')
      if (error || !data?.length) return false
    } catch { return false }
    show(listRef.current.map(x => (x.id === id ? { ...x, shared: on } : x)))
    return true
  }, [uid, show])

  return { list, inBrowser, save, remove, share }
}

export const quizLink = (id) => `${window.location.origin}/class?quiz=${id}`
/** The quiz behind a colleague's link → quiz · null (not shared any more). Throws when the server can't be reached. */
export async function openShared(id) {
  const { data, error } = await supabase.rpc('shared_class_quiz', { p_id: id })
  if (error) throw error
  return data?.[0] ? cleanQuiz({ id: crypto.randomUUID(), ...data[0] }) : null      // a copy, with an id of its own
}
