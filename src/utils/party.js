/**
 * The secret parts of the party games (The Bluffer, The Spy) run on the server — see
 * supabase/party.sql. Each browser tab has a random key that proves which player it is.
 */
import { supabase } from '../lib/supabase'

export function partyKey() {
  try {
    let k = sessionStorage.getItem('party-key')
    if (!k) { k = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); sessionStorage.setItem('party-key', k) }
    return k
  } catch { return 'nokey-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) }
}
export const newMatchId = () => Math.random().toString(36).slice(2, 10)

/** Call a party function on the server → its result (throws on a network or server error) */
export async function partyRpc(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data
}
