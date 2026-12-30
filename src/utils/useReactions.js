import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Emoji reactions in a multiplayer room, shared by every multiplayer game.
 * They travel as 'react' broadcasts next to the game's own messages and never touch its state:
 * the host doesn't need to do anything for them.
 */
export const REACTIONS = {
  duel:     ['👏', '😂', '😱', '🔥', '😤', '🤝'],
  spy:      ['👀', '🤔', '🤫', '😂', '😱', '👏'],
  bluff:    ['🤥', '🤔', '😂', '😱', '🔥', '👏'],
  conquest: ['🔥', '😤', '😂', '😱', '👑', '👏'],
}
const SHOW_MS = 2600    // as long as the .duel-bubble animation
const EVERY_MS = 900    // one player can't flood the room

/** @returns { reactions: { playerId: { emoji, at } }, onReact: broadcast handler, react: send one } */
export function useReactions(game, send) {
  const [reactions, setReactions] = useState({})
  const last = useRef(0)
  useEffect(() => {
    if (!Object.keys(reactions).length) return
    const id = setTimeout(() => setReactions(r => Object.fromEntries(Object.entries(r).filter(([, v]) => Date.now() - v.at < SHOW_MS))), SHOW_MS + 100)
    return () => clearTimeout(id)
  }, [reactions])
  const onReact = useCallback(({ payload }) => {
    if (typeof payload?.from !== 'string' || !REACTIONS[game].includes(payload.emoji)) return
    setReactions(r => ({ ...r, [payload.from]: { emoji: payload.emoji, at: Date.now() } }))
  }, [game])
  const react = useCallback((emoji) => {
    if (Date.now() - last.current < EVERY_MS) return
    last.current = Date.now()
    send('react', { emoji })
  }, [send])
  return { reactions, onReact, react }
}
