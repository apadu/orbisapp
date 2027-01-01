import { useEffect, useState } from 'react'
import { startStampWatch, subscribeStampToasts } from '../utils/stampWatch'
import { STAMP_BY_ID } from '../utils/stamps'
import { localFlagSrc } from '../utils/flags'
import Stamp from './Stamp'
import { t, isRo } from '../i18n'

const INK = () => [t('black ink'), t('blue ink'), t('red ink with gold foil')]
const VISA = () => [t('Tourist'), t('Residence'), t('Citizenship')]

/** A stamp or a visa just won: a slip of passport paper comes up and the stamp comes down on it. One at a time; a click opens the passport. */
export default function StampToast({ onOpen }) {
  const [queue, setQueue] = useState([])
  const now = queue[0]
  const done = () => setQueue(q => q.slice(1))

  useEffect(() => {
    startStampWatch()
    let n = 0
    return subscribeStampToasts(e => setQueue(q => [...q, { ...e, key: ++n }]))
  }, [])

  useEffect(() => {
    if (!now) return
    const id = setTimeout(done, 6000)
    return () => clearTimeout(id)
  }, [now])

  if (!now) return null
  const s = now.stamp && STAMP_BY_ID[now.stamp], v = now.visa
  if (!s && !v) return null
  const country = v && (v.region?.() ?? (isRo ? v.page.name.ro : v.page.name.en))
  return (
    <div className="stamp-toast" role="status" key={now.key}>
      <button className="stamp-toast-open" title={t('Open the passport')} onClick={() => { done(); onOpen(s ? 'passport' : 'visas') }}>
        <span className="stamp-toast-paper">
          {s
            ? <span className="press"><Stamp shape={s.shape} icon={s.icon} kicker={s.kicker()} tier={now.tier} rotate={-8} size={84} title={s.label()} /></span>
            : <>
                {v.code && <img src={localFlagSrc(v.code)} alt="" />}
                <span className={`press visa-press visa-press-${now.tier}`}>{VISA()[now.tier - 1]}</span>
              </>}
        </span>
        <span className="stamp-toast-text">
          <strong>{s
            ? (now.upgraded ? t('Your stamp got a new ink!') : t('New stamp in your passport!'))
            : (now.upgraded ? t('Your visa got better!') : t('New visa in your passport!'))}</strong>
          <span>{s ? `${s.label()} · ${INK()[now.tier - 1]}` : `${country} · ${VISA()[now.tier - 1]}`}</span>
        </span>
      </button>
      <button className="stamp-toast-x" aria-label={t('Close')} onClick={done}>✕</button>
    </div>
  )
}
