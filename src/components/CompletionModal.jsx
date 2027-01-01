import { useEffect, useRef } from 'react'
import { t, cn } from '../i18n'
import { plain } from '../utils/plain'
import { shareText, siteLink } from '../utils/share'
import { curName, langName, seaName, riverName, rangeName } from '../i18n/names'
import RubberStamp from './RubberStamp'

// found names are stored in English; show them in the site language
const NAME_BY_TYPE = { currencies: curName, languages: langName, seas: seaName, rivers: riverName, mountains: rangeName }

/**
 * stats shape:
 * {
 *   game: string,        e.g. "Countries"
 *   icon: string,        e.g. "🌍"
 *   total: number,
 *   foundNames: string[],  display names in order found
 *   timeLabel: string,   e.g. "in 12:34" or "with 3:22 to spare" or ""
 *   type: 'countries'|'capitals'|'currencies'|'languages'|'seas'|'rivers'
 * }
 */
export default function CompletionModal({ stats, onClose, onPlayAgain }) {
  const { game, total, foundNames, timeLabel, type } = stats

  // what came last is what was really hard for this player
  const last = foundNames.slice(-3).reverse()

  // Share text
  const shareMsg = [`GeoFeverr · ${game}`, `${total}/${total} · ${timeLabel}`, siteLink(window.location.pathname)].join('\n')

  const handleShare = () => {
    shareText(shareMsg).then((r) => {
      if (r !== 'copied') return
      const btn = document.getElementById('cm-share-btn')
      if (btn) { btn.textContent = plain(t('✅ Copied!')); setTimeout(() => { btn.textContent = plain(t('📋 Copy result')) }, 2000) }
    })
  }

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  // Trap focus
  const modalRef = useRef(null)
  useEffect(() => { modalRef.current?.focus() }, [])

  return (
    <div className="cm-backdrop" onClick={onClose}>
      <div
        className="cm-card"
        onClick={e => e.stopPropagation()}
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('{game} complete', { game: game })}
      >
        {/* Header */}
        <div className="cm-header">
          <RubberStamp big="100%" />
          <div className="cm-title">{t('All')} {total} {game}!</div>
          {timeLabel && <div className="cm-time">{timeLabel}</div>}
          <button className="cm-close" onClick={onClose} aria-label={t('Close')}>✕</button>
        </div>

        {last.length > 0 && (
          <div className="cm-section">
            <div className="cm-section-label">{t('The last ones you found')}</div>
            <ul className="cm-last">{last.map(name => <li key={name}>{(NAME_BY_TYPE[type] ?? cn)(name)}</li>)}</ul>
          </div>
        )}

        {/* Actions */}
        <div className="cm-actions">
          <button id="cm-share-btn" className="cm-btn cm-btn-share" onClick={handleShare}>
            {plain(t('📋 Copy result'))}
          </button>
          <button className="cm-btn cm-btn-again" onClick={() => { onClose(); onPlayAgain?.() }}>
            {t('↺ Play again')}
          </button>
        </div>
      </div>
    </div>
  )
}
