import { supabase } from '../lib/supabase'

/**
 * "Got a code?" on the homepage: a room code doesn't say which game it's for, so look for
 * somebody in that room in each multiplayer game and in class mode. → the invite link's path, or null
 */
const ROOMS = [['duel', '/quiz/duel'], ['spy', '/quiz/spy'], ['bluff', '/quiz/bluff'], ['conquest', '/play/conquest'], ['class', '/class']]
const WAIT_MS = 5000

export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)

export async function findRoom(code) {
  if (!supabase || code.length !== 5) return null
  const channels = []
  try {
    return await new Promise(ok => {
      let left = ROOMS.length
      for (const [game, path] of ROOMS) {
        let seen = false
        const ch = supabase.channel(`geofeverr-${game}-${code}`)
        channels.push(ch)
        // only listens: this visitor never shows up in the room
        ch.on('presence', { event: 'sync' }, () => {
          if (Object.keys(ch.presenceState()).length) ok(`${path}?room=${code}`)
          else if (!seen) { seen = true; if (--left === 0) ok(null) }
        }).subscribe()
      }
      setTimeout(() => ok(null), WAIT_MS)
    })
  } finally { channels.forEach(ch => supabase.removeChannel(ch)) }
}
