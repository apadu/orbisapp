/**
 * Visas and stamps won but not yet looked at: the passport presses them onto the page the first
 * time it shows them. { 'visa:country-ro': 1, 'stamp:countries': 2 } → tier
 */
const KEY = 'geofeverr-fresh'
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { return {} } }
const write = (x) => { try { localStorage.setItem(KEY, JSON.stringify(x)) } catch { /* private mode */ } }

export const addFresh = (id, tier) => write({ ...read(), [id]: tier })
export const freshIds = () => new Set(Object.keys(read()))
export function seenFresh(ids) {
  const x = read()
  for (const id of ids) delete x[id]
  write(x)
}
