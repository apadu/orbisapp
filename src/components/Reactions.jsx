import { REACTIONS } from '../utils/useReactions'
import { t } from '../i18n'

/** The row of emoji buttons. Tapping one keeps the cursor (and the phone's keyboard) in the answer box. */
export function ReactionBar({ game, onReact }) {
  return (
    <div className="duel-reacts" role="group" aria-label={t('Reactions')}>
      {REACTIONS[game].map(e => <button key={e} type="button" onMouseDown={ev => ev.preventDefault()} onClick={() => onReact(e)}>{e}</button>)}
    </div>
  )
}

/** A player's latest reaction, next to their name for a couple of seconds. */
export function ReactionBubble({ r }) {
  return r ? <span key={r.at} className="duel-bubble">{r.emoji}</span> : null
}
