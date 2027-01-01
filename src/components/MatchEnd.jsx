import RubberStamp from './RubberStamp'
import { t } from '../i18n'

/**
 * The end of a match between friends: who won, the stamp coming down on their name, then what
 * the match will be remembered for (utils/moments.js). Nothing has to be waited for: the buttons work at once.
 */
export default function MatchEnd({ headline, winner, moments = [], as: H = 'h2', children }) {
  return (
    <div className="match-end">
      <div className="match-end-top">
        <H>{headline.replace(/\s*🏆$/u, '')}</H>
        <RubberStamp big={winner ? '1' : '='} small={winner ?? t('draw')} label={winner ? t('1st place: {p}', { p: winner }) : t('draw')} />
      </div>
      {moments.length > 0 && (
        <dl className="match-moments">
          {moments.map((m, i) => <div key={m.title} style={{ '--i': i }}><dt>{m.title}</dt><dd>{m.text}</dd></div>)}
        </dl>
      )}
      {children}
    </div>
  )
}
