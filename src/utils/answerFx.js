import { subscribeAnswers } from './results'

/**
 * How every game answers back, in one place:
 *  · right → a green tint that fades. No movement: it happens dozens of times in a round.
 *  · wrong → one short shake with a red tint, so you know the answer was read and refused.
 * The tint alone is left for people who asked their device for less motion.
 */
const RIGHT = 'rgba(46,125,87,0.42)', WRONG = 'rgba(179,18,43,0.30)'
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const tint = (el, color, duration) => el.animate(
  [{ boxShadow: `inset 0 0 0 100px ${color}` }, { boxShadow: 'inset 0 0 0 100px transparent' }], { duration, easing: 'ease' })

export function showRight(el) {
  if (el?.animate) tint(el, RIGHT, 320)
}
export function showWrong(el) {
  if (!el?.animate) return
  tint(el, WRONG, 360)
  if (!calm()) el.animate([0, -6, 5, -3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 260, easing: EASE_OUT, composite: 'add' })
}

// the boxes where a country (or another answer) is typed; not a player's name, a room code or a number of km
const BOX = ':is(.tq-input, .country-input, .missing-input, #home-answer):not([maxlength], [inputmode="numeric"], .setup-input, .cq-join *)'
const NO = '.cg-msg.err, .cq-msg.err, .hn-msg.bad'
const YES = '.flash-hit, .missing-input.correct, .hn-msg.ok, .cg-form + .cg-msg:not(.err, :empty)'

/** After Enter or the button next to it: was the typed answer refused? Then it's still in the box, or the game says why. */
function checkTyped(el) {
  const typed = el.value.trim()
  if (!typed || el.disabled || el.readOnly) return
  setTimeout(() => {
    if (!el.isConnected || !el.offsetParent) return
    const game = el.closest('.panel-float, .quiz-shell, .hn-hero') ?? document
    if (game.querySelector('.dym-btn')) return                        // "did you mean…?" is an answer of its own
    if (game.querySelector(NO)) showWrong(el)
    else if (game.querySelector(YES)) showRight(el)
    else if (el.value.trim() === typed) showWrong(el)
  }, 70)
}

export function startAnswerFx() {
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.target.matches?.(BOX)) checkTyped(e.target)
  }, true)
  document.addEventListener('click', e => {
    if (!e.isTrusted) return
    // e.detail: 0 when Enter in a form "clicks" its button, already handled above
    const btn = e.detail && e.target.closest?.('.guess-btn, form button')
    const el = btn && btn.type !== 'button' && btn.closest('form, .input-row, .input-wrap')?.querySelector(BOX)
    if (el) checkTyped(el)
  }, true)
  subscribeAnswers(({ ok }) => {
    const el = document.activeElement
    if (ok && el?.matches?.(BOX)) showRight(el)
  })
}
