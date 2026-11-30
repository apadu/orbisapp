import { useEffect, useMemo, useRef, useState } from 'react'
import Avatar from './Avatar'
import { useAuth } from '../auth/AuthContext'
import { loadResults, subscribeResults } from '../utils/results'
import { levelForXp, computeXp, feverTemp } from '../utils/profileData'
import { t, lang, setLang, LANGS } from '../i18n'
import { DONATE_URL } from './InfoPage'
import { installMode, promptInstall, onInstallChange } from '../utils/install'
import { plain } from '../utils/plain'

function useLevel() {
  const [results, setResults] = useState(loadResults)
  useEffect(() => subscribeResults(() => setResults(loadResults())), [])
  return useMemo(() => {
    const xp = computeXp(results)
    return { ...levelForXp(xp), xp }
  }, [results])
}

/**
 * Top-right cluster: level chip + avatar with a dropdown
 * (profile, theme, bug report, sign in/out).
 */
export default function UserMenu({ displayName, onProfile, onOpenInfo }) {
  const auth = useAuth()
  const level = useLevel()
  const [open, setOpen] = useState(false)
  const [, rerender] = useState(0)
  useEffect(() => onInstallChange(() => rerender(x => x + 1)), [])
  const [iosHelp, setIosHelp] = useState(false)
  const install = installMode()
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const close = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc) }
  }, [open])

  const item = (fn) => () => { setOpen(false); fn() }

  return (
    <div className="um" ref={ref}>
      <button className="um-level" onClick={onProfile} title={t('{v} XP to {temp}', { v: level.next - level.xp, temp: feverTemp(level.level + 1) })}>
        <span className="um-level-num">🌡️ {feverTemp(level.level)}</span>
        <span className="um-level-bar"><span style={{ width: `${level.pct}%` }} /></span>
      </button>

      {!auth.user && auth.backendEnabled && (
        <button className="um-signin" onClick={auth.openAuth} aria-label={t('Sign in')}><span className="um-signin-long">{t('Sign in')}</span><span className="um-signin-short">{t('Sign in (short)') === 'Sign in (short)' ? t('Sign in') : t('Sign in (short)')}</span></button>
      )}

      <button className={`um-avatar${open ? ' open' : ''}`} onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}>
        {auth.profile
          ? <Avatar value={auth.profile.avatar_url} name={auth.profile.username} own />
          : <span className="um-avatar-letter">{displayName.charAt(0).toUpperCase()}</span>}
        <span className="um-avatar-name">{displayName}</span>
        <span className="um-caret">▾</span>
      </button>

      {open && (
        <div className="um-menu" role="menu">
          <div className="um-menu-head">
            <strong>{displayName}</strong>
            <span>{auth.user ? auth.user.email : t('Playing as guest')}</span>
          </div>
          <button role="menuitem" onClick={item(onProfile)}>{plain(t('My passport'))}</button>
          <div className="um-lang" role="group" aria-label={t('Language')}>
            {LANGS.map(l => (
              <button key={l.id} className={lang === l.id ? 'active' : ''} onClick={() => { if (lang !== l.id) setLang(l.id) }}>
                {l.flag} {l.id.toUpperCase()}{l.beta && <sup className="um-beta">beta</sup>}
              </button>
            ))}
          </div>
          {LANGS.find(l => l.id === lang)?.beta && <p className="um-ios-help">{t('Spanish is in beta: some pages are still in English.')}</p>}
          {install === 'prompt' && <button role="menuitem" onClick={item(promptInstall)}>{plain(t('📲 Install the app'))}</button>}
          {install === 'ios' && <button role="menuitem" onClick={() => setIosHelp(v => !v)}>{plain(t('📲 Install the app'))}</button>}
          {install === 'ios' && iosHelp && <p className="um-ios-help">{t('In Safari, tap the Share button, then “Add to Home Screen”.')}</p>}
          {onOpenInfo && <button role="menuitem" onClick={item(() => onOpenInfo('privacy'))}>{plain(t('🔒 Privacy & terms'))}</button>}
          {DONATE_URL && <a role="menuitem" href={DONATE_URL} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>{plain(t('☕ Support GeoFeverr'))}</a>}
          <a role="menuitem" href="https://forms.gle/hDpMyhns9PD7ghdBA" target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>{plain(t('🐛 Report a bug'))}</a>
          <div className="um-sep" />
          {auth.user
            ? <button role="menuitem" onClick={item(auth.signOut)}>{plain(t('↩ Sign out'))}</button>
            : auth.backendEnabled && <button role="menuitem" onClick={item(auth.openAuth)}>{plain(t('🔑 Sign in'))}</button>}
        </div>
      )}
    </div>
  )
}
