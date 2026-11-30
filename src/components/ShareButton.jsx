import { useState } from 'react'
import { shareText, siteLink } from '../utils/share'
import { makeResultCard, shareImage, SQUARE } from '../utils/shareCard'
import Icon from './Icon'
import { t } from '../i18n'

/** "GeoFeverr · Capitals / 150/196 (77%) / 🟩🟩🟩🟩🟩🟩🟩🟩⬛⬛ / link" — for any quiz result. */
export function resultText({ title, score, total, extra }) {
  const pct = total ? score / total : 0
  const filled = Math.round(pct * 10)
  return [
    `GeoFeverr · ${title}`,
    `${score}/${total} (${Math.round(pct * 100)}%)${extra ? ` · ${extra}` : ''}`,
    '🟩'.repeat(filled) + '⬛'.repeat(10 - filled),
    siteLink(typeof window !== 'undefined' ? window.location.pathname : '/'),
  ].join('\n')
}

/**
 * "Share" copies or shares the text. With `card` (a function giving { title, score, total, extra })
 * there is also "Image": a story-sized picture of the result for Instagram or TikTok.
 */
export default function ShareButton({ text, card, className = 'tq-btn' }) {
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (await shareText(typeof text === 'function' ? text() : text) === 'copied') {
      setCopied(true); setTimeout(() => setCopied(false), 2000)
    }
  }
  const goImage = async () => {
    if (busy) return
    setBusy(true)
    try {
      const { title, score, total, extra } = card()
      const pct = total ? score / total : 0
      const filled = Math.round(pct * 10)
      const path = window.location.pathname
      const blob = await makeResultCard({
        kicker: title,
        big: String(score),
        bigSmall: `/${total}`,
        sub: [`${Math.round(pct * 100)}%`, extra].filter(Boolean).join(' · '),
        squares: Array.from({ length: 10 }, (_, i) => (i < filled ? SQUARE.ok : SQUARE.bad)),
        cta: t('Can you beat my score?'),
        path,
      })
      await shareImage(blob, { text: siteLink(path), filename: 'geofeverr-result.png' })
    } catch { /* nothing to share */ } finally { setBusy(false) }
  }
  return (
    <>
      <button className={`${className} share-result-btn`} onClick={go}>
        <Icon name={copied ? 'check' : 'link'} size={15} /> {copied ? t('Copied!') : t('Share')}
      </button>
      {card && (
        <button className={`${className} share-result-btn`} onClick={goImage} disabled={busy} title={t('Share as an image')}>
          <Icon name="image" size={15} /> {t('Image')}
        </button>
      )}
    </>
  )
}
