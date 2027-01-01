import { useMemo } from 'react'
import { geoDistance, geoOrthographic, geoPath } from 'd3-geo'
import { COUNTRY_INFO } from '../../utils/countryInfo'
import { flagCode, localFlagSrc } from '../../utils/flags'
import { mainland } from '../../utils/geoUtils'
import { promptOf } from '../../utils/classQuestions'
import { useCountryMap } from '../countryMap/useCountryMap'
import { COUNTRY_MAP_QUIZZES } from '../../data/countryMaps'

const W = 640, H = 420

/** One country in orange among its neighbours, seen from above it */
function WorldMap({ name, features }) {
  const drawn = useMemo(() => {
    const f = features.find(x => x.properties.NAME === name)
    if (!f) return null
    const { center, ring } = mainland(f)
    const reach = Math.max(...ring.map(p => geoDistance(center, p)))             // from the middle to its farthest point
    const view = Math.min(1.35, Math.max(0.16, reach * 2.4))                     // radians shown above and below it
    const proj = geoOrthographic().rotate([-center[0], -center[1]]).clipAngle(90).translate([W / 2, H / 2]).scale(H / 2 / Math.sin(Math.min(view, Math.PI / 2)))
    const path = geoPath(proj)
    return {
      sea: path({ type: 'Sphere' }), land: features.filter(x => x !== f).map(x => path(x)).filter(Boolean), it: path(f),
      small: reach / Math.sin(view) * (H / 2) < 14,
    }
  }, [name, features])
  if (!drawn) return null
  return (
    <svg className="cls-map" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path className="sea" d={drawn.sea} />
      {drawn.land.map((d, i) => <path key={i} className="land" d={d} />)}
      <path className="it" d={drawn.it} />
      {drawn.small && <circle className="ring" cx={W / 2} cy={H / 2} r="26" />}
    </svg>
  )
}

/** One county, state… in orange on the map of its country */
function SubMap({ quiz, id }) {
  const { drawn } = useCountryMap(COUNTRY_MAP_QUIZZES[quiz].map)
  if (!drawn) return <div className="cls-map" />
  return (
    <svg className="cls-map" viewBox={`0 0 ${drawn.W} ${drawn.H}`} aria-hidden="true">
      {drawn.ctx.map(c => <path key={c.key} className="far" d={c.d} />)}
      {drawn.subs.filter(s => s.id !== id).map(s => <path key={s.id} className="land" d={s.d} />)}
      {drawn.subs.filter(s => s.id === id).map(s => <path key={s.id} className="it" d={s.d} />)}
      {drawn.subs.filter(s => s.id === id && (s.small || s.city)).map(s => <circle key="r" className="ring" cx={s.cx} cy={s.cy} r="26" />)}
    </svg>
  )
}

export default function Question({ q, features }) {
  const pic = q.kind === 'text' ? q.pic ?? {} : q          // a teacher's question can come with a picture
  return (
    <div className={`cls-q cls-q-${q.kind}${q.kind === 'text' && !q.pic ? ' plain' : ''}`}>
      {pic.kind === 'flag' && <img className="cls-flag" src={localFlagSrc(flagCode(COUNTRY_INFO[pic.key].flag))} alt="" />}
      {pic.kind === 'map' && <WorldMap name={pic.key} features={features} />}
      {q.kind === 'sub' && <SubMap quiz={q.quiz} id={q.key} />}
      <h2>{promptOf(q)}</h2>
    </div>
  )
}
