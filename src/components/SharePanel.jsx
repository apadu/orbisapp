import { useEffect, useMemo, useState } from 'react'
import { onShare, linkIn } from '../utils/shareStore'
import Icon from './Icon'
import { t } from '../i18n'

/**
 * The share panel (see utils/shareStore.js): the device's own share menu where there is one,
 * WhatsApp / Telegram / Facebook / X / Email, a QR code for room invites, copy and download.
 */
const enc = encodeURIComponent

// the message without its link, for apps that take the link separately
const withoutLink = (text, url) => (url ? String(text ?? '').replace(url, '').trim() : String(text ?? ''))

const APPS = [
  { id: 'whatsapp', label: 'WhatsApp', color: '#25D366', glyph: 'W', href: ({ msg }) => `https://wa.me/?text=${enc(msg)}` },
  { id: 'telegram', label: 'Telegram', color: '#2AABEE', glyph: 'T', href: ({ url, bare, msg }) => (url ? `https://t.me/share/url?url=${enc(url)}&text=${enc(bare)}` : `https://t.me/share/url?url=${enc(msg)}`) },
  { id: 'facebook', label: 'Facebook', color: '#1877F2', glyph: 'f', href: ({ url }) => (url ? `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` : null) },
  { id: 'x', label: 'X', color: '#111111', glyph: '𝕏', href: ({ url, bare, msg }) => (url ? `https://x.com/intent/post?text=${enc(bare)}&url=${enc(url)}` : `https://x.com/intent/post?text=${enc(msg)}`) },
  { id: 'email', label: t('Email'), color: '#5E5A52', glyph: '@', href: ({ msg, title }) => `mailto:?subject=${enc(title || 'GeoFeverr')}&body=${enc(msg)}` },
]

function useQr(url, on) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    if (!on || !url) { setSvg(''); return }
    let live = true
    import('qrcode').then(QR => QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1B2433', light: '#FBF6EC' } }))
      .then(s => { if (live) setSvg(s) }).catch(() => {})
    return () => { live = false }
  }, [url, on])
  return svg
}

export default function SharePanel() {
  const [opts, setOpts] = useState(null)
  const [copied, setCopied] = useState(false)
  const [shown, setShown] = useState('')
  useEffect(() => onShare((o) => { setCopied(false); setOpts(o) }), [])

  const url = opts ? (opts.url || linkIn(opts.text)) : ''
  const msg = opts ? (opts.text?.includes(url) || !url ? (opts.text || url) : `${opts.text} ${url}`) : ''
  const bare = withoutLink(msg, url)
  const file = useMemo(() => (opts?.image ? new File([opts.image], opts.filename || 'geofeverr.png', { type: 'image/png' }) : null), [opts])
  const qr = useQr(url, !!opts?.qr)

  // a preview of the picture
  useEffect(() => {
    if (!opts?.image) { setShown(''); return }
    const u = URL.createObjectURL(opts.image)
    setShown(u)
    return () => URL.revokeObjectURL(u)
  }, [opts])
  useEffect(() => {
    if (!opts) return
    const esc = (e) => { if (e.key === 'Escape') setOpts(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [opts])

  if (!opts) return null
  const close = () => setOpts(null)
  const canFiles = file && navigator.canShare?.({ files: [file] })
  const canNative = typeof navigator.share === 'function' && (!file || canFiles)
  const native = async () => {
    try {
      await navigator.share(file ? { files: [file], text: msg } : { title: opts.title || 'GeoFeverr', text: bare || msg, ...(url ? { url } : {}) })
      close()
    } catch { /* cancelled */ }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(opts.qr ? url : msg); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* no clipboard */ }
  }
  const download = () => {
    const a = Object.assign(document.createElement('a'), { href: shown, download: opts.filename || 'geofeverr.png' })
    document.body.appendChild(a); a.click(); a.remove()
  }

  return (
    <div className="shp-back" onClick={close}>
      <div className="shp" role="dialog" aria-modal="true" aria-label={opts.title || t('Share')} onClick={e => e.stopPropagation()}>
        <div className="shp-head">
          <h2>{opts.title || t('Share')}</h2>
          <button className="shp-x" onClick={close} aria-label={t('Close')}><Icon name="close" size={18} /></button>
        </div>

        {shown && <img className="shp-img" src={shown} alt="" />}
        {opts.qr && (
          <div className="shp-qr">
            {qr ? <div className="shp-qr-code" dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="shp-qr-code shp-qr-wait" />}
            <p>{t('Friends next to you can scan this code to join.')}{opts.code && <> {t('Room code')}: <b>{opts.code}</b></>}</p>
          </div>
        )}

        {canNative && (
          <button className="shp-native" onClick={native}>
            <Icon name="link" size={17} /> {t('Share…')}
            <small>{file ? t('Instagram, TikTok, WhatsApp and other apps') : t('Messages, WhatsApp and other apps')}</small>
          </button>
        )}

        <div className="shp-apps">
          {APPS.map(a => {
            const href = a.href({ url, bare, msg, title: opts.title })
            if (!href) return null
            return (
              <a key={a.id} className="shp-app" href={href} target={a.id === 'email' ? undefined : '_blank'} rel="noopener noreferrer">
                <span className="shp-badge" style={{ background: a.color }} aria-hidden="true">{a.glyph}</span>
                <span>{a.label}</span>
              </a>
            )
          })}
        </div>
        {file && <p className="shp-note">{t('These apps get the link and the text. To post the picture, use "Share…" or download it.')}</p>}

        <div className="shp-row">
          <button className="shp-btn" onClick={copy}><Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? t('Copied!') : opts.qr ? t('Copy the link') : t('Copy the text')}</button>
          {file && <button className="shp-btn" onClick={download}><Icon name="image" size={16} /> {t('Download the image')}</button>}
        </div>
      </div>
    </div>
  )
}
