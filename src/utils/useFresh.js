import { useEffect, useState } from 'react'
import { freshIds, seenFresh } from './fresh'

/** Which of these (shown now) are new since the last look? They stop being new once they've been on screen. */
export function useFresh(ids) {
  const [fresh] = useState(freshIds)
  const key = ids.filter(id => fresh.has(id)).join(' ')
  useEffect(() => {
    if (!key) return
    const id = setTimeout(() => seenFresh(key.split(' ')), 1200)
    return () => clearTimeout(id)
  }, [key])
  return (id) => fresh.has(id)
}
