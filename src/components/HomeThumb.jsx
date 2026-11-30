/**
 * The picture on top of a homepage game card: one simple drawing per kind of game
 * (flags, capitals, volcanoes…), and the country's own flag for the Countries section.
 */
import FlagImg from './FlagImg'
import { QUIZ_ITEMS } from './QuizHub'
import { COUNTRY_PAGES, COUNTRY_GAME_HOME } from '../data/countryPages'
import { groupOf } from '../utils/gameRegistry'
import { quizArt } from './thumbArt'

const INK = '#1B2433'
const ORANGE = '#E8622A'

// background and drawing for each kind
const ART = {
  flags: ['#F4D8C0', (
    <g><path d="M30 12 V74" stroke={INK} strokeWidth="3" strokeLinecap="round" /><path d="M32 14 C48 8 60 22 76 16 S96 14 100 14 V44 C88 48 82 40 68 46 S44 50 32 44 Z" fill={ORANGE} /><path d="M32 24 C48 18 60 32 76 26 S96 24 100 24 V34 C88 38 82 30 68 36 S44 40 32 34 Z" fill="#FBF6EC" /></g>
  )],
  capitals: ['#DCE6EE', (
    <g fill={INK}><path d="M24 30 L60 12 L96 30 Z" /><rect x="28" y="66" width="64" height="6" /><rect x="22" y="72" width="76" height="5" />{[32, 46, 60, 74, 84].map(x => <rect key={x} x={x} y="34" width="6" height="30" />)}</g>
  )],
  culture: ['#EADBC0', (
    <g><path d="M60 22 C48 14 30 14 18 18 V68 C30 64 48 64 60 72 Z" fill="#FBF6EC" stroke={INK} strokeWidth="3" strokeLinejoin="round" /><path d="M60 22 C72 14 90 14 102 18 V68 C90 64 72 64 60 72 Z" fill="#FBF6EC" stroke={INK} strokeWidth="3" strokeLinejoin="round" /><path d="M28 32 H50 M28 42 H50 M70 32 H92 M70 42 H86" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" /></g>
  )],
  lists: ['#D5E4D9', (
    <g strokeLinecap="round" strokeWidth="4">{[20, 40, 60].map((y, i) => <g key={y}><path d={`M28 ${y} l5 5 l9 -10`} fill="none" stroke={i < 2 ? '#2E7D57' : INK} /><path d={`M52 ${y} H94`} stroke={INK} /></g>)}</g>
  )],
  numbers: ['#DCE6EE', (
    <g fill={INK}><rect x="20" y="52" width="14" height="24" fill={ORANGE} /><rect x="42" y="40" width="14" height="36" /><rect x="64" y="26" width="14" height="50" /><rect x="86" y="10" width="14" height="66" /></g>
  )],
  words: ['#F1E0B4', (
    <g>{['G', 'E', 'O'].map((l, i) => <g key={l}><rect x={18 + i * 30} y="22" width="26" height="30" rx="4" fill="#FBF6EC" stroke={INK} strokeWidth="2.5" /><text x={31 + i * 30} y="44" textAnchor="middle" fontFamily="'IBM Plex Mono', monospace" fontWeight="600" fontSize="17" fill={i === 1 ? ORANGE : INK}>{l}</text></g>)}</g>
  )],
  history: ['#E7D3BD', (
    <g><path d="M48 12 H72 V20 C86 26 90 44 84 58 C80 68 72 74 60 74 C48 74 40 68 36 58 C30 44 34 26 48 20 Z" fill="#B36A3E" /><path d="M38 40 H82" stroke="#FBF6EC" strokeWidth="3" /><path d="M42 50 H78" stroke={INK} strokeWidth="2" /></g>
  )],
  maps: ['#CFE2EA', (
    <g><path d="M14 20 L42 12 L72 22 L104 14 V64 L72 72 L42 62 L14 70 Z" fill="#FBF6EC" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /><path d="M42 12 V62 M72 22 V72" stroke={INK} strokeWidth="1.5" /><path d="M58 26 C50 26 46 32 46 37 C46 45 58 56 58 56 C58 56 70 45 70 37 C70 32 66 26 58 26 Z" fill={ORANGE} /><circle cx="58" cy="37" r="4" fill="#FBF6EC" /></g>
  )],
  science: ['#F4D8C0', (
    <g><path d="M10 76 L50 22 L58 22 L70 38 L78 30 L110 76 Z" fill="#6E4A3A" /><path d="M50 22 L58 22 L54 10 Z" fill={ORANGE} /><path d="M46 14 Q54 2 62 12" fill="none" stroke="#8D8579" strokeWidth="3" strokeLinecap="round" /></g>
  )],
  space: ['#1F2D4A', (
    <g><circle cx="60" cy="40" r="20" fill="#E9A15F" /><ellipse cx="60" cy="40" rx="38" ry="9" fill="none" stroke="#F2E9D8" strokeWidth="3" transform="rotate(-14 60 40)" /><circle cx="18" cy="16" r="2" fill="#F2E9D8" /><circle cx="102" cy="62" r="2" fill="#F2E9D8" /><circle cx="96" cy="14" r="1.5" fill="#F2E9D8" /></g>
  )],
  puzzles: ['#DAE3EE', (
    <g fill="#FBF6EC" stroke={INK} strokeWidth="2.5" strokeLinejoin="round"><path d="M26 22 H46 C44 14 56 14 54 22 H74 V40 C82 38 82 50 74 48 V64 H26 Z" /><path d="M74 22 H94 V64 H74 V48 C82 50 82 38 74 40 Z" fill={ORANGE} /></g>
  )],
  arcade: ['#F6CDB6', (
    <g><path d="M70 10 L40 46 H58 L50 74 L82 34 H64 Z" fill={ORANGE} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /></g>
  )],
  globe: ['#13263D', (
    <g><circle cx="60" cy="40" r="30" fill="#1C3352" stroke="#F2E9D8" strokeWidth="2.5" /><g fill="none" stroke="#F2E9D8" strokeWidth="1.2" opacity="0.45"><ellipse cx="60" cy="40" rx="12" ry="30" /><path d="M30 40 H90 M34 26 Q60 32 86 26 M34 54 Q60 48 86 54" /></g><path d="M64 18 C58 18 55 22 55 26 C55 32 64 40 64 40 C64 40 73 32 73 26 C73 22 70 18 64 18 Z" fill={ORANGE} /><circle cx="64" cy="26" r="3" fill="#13263D" /></g>
  )],
  nameall: ['#EADBC0', (
    <g>{Array.from({ length: 18 }, (_, i) => <rect key={i} x={16 + (i % 6) * 15} y={14 + Math.floor(i / 6) * 18} width="11" height="11" rx="2" fill={i < 13 ? INK : 'none'} stroke={INK} strokeWidth="1.5" />)}<rect x={16 + 13 % 6 * 15} y={14 + 2 * 18} width="11" height="11" rx="2" fill={ORANGE} /></g>
  )],
}


const NAVY = '#13263D'
const CREAM = '#F2E9D8'
const SAND = '#E9A15F'
const globeBase = <g><circle cx="60" cy="40" r="30" fill="#1C3352" stroke={CREAM} strokeWidth="2.5" /><g fill="none" stroke={CREAM} strokeWidth="1.2" opacity="0.4"><ellipse cx="60" cy="40" rx="12" ry="30" /><path d="M30 40 H90" /></g></g>

// globe games and "name them all": one drawing each
const GAME_ART = {
  conquest: [NAVY, <g><circle cx="60" cy="40" r="30" fill="#1C3352" stroke={CREAM} strokeWidth="2.5" /><path d="M42 22 L58 18 L62 34 L46 40 Z" fill="#E8452A" /><path d="M64 30 L84 28 L86 46 L68 50 Z" fill="#F5C518" /><path d="M44 46 L62 44 L64 62 L48 64 Z" fill="#8E44EC" /><path d="M68 54 L82 52 L78 64 L68 64 Z" fill="#1FB5A6" /></g>],
  locate: [NAVY, <g>{globeBase}<path d="M64 18 C58 18 55 22 55 26 C55 32 64 40 64 40 C64 40 73 32 73 26 C73 22 70 18 64 18 Z" fill={ORANGE} /><circle cx="64" cy="26" r="3" fill={NAVY} /></g>],
  neighbor: [NAVY, <g stroke={CREAM} strokeWidth="2" strokeLinejoin="round"><path d="M38 20 L58 14 L66 30 L50 40 L34 34 Z" fill="#1C3352" /><path d="M66 30 L86 24 L92 44 L74 52 L60 46 Z" fill="#1C3352" /><path d="M50 40 L66 30 L60 46 L74 52 L66 68 L44 62 Z" fill={ORANGE} /></g>],
  missing: [NAVY, <g><path d="M22 22 L52 14 L70 24 L98 18 V60 L70 66 L52 58 L22 64 Z" fill="#1C3352" stroke={CREAM} strokeWidth="2" strokeLinejoin="round" /><path d="M48 30 L64 28 L68 44 L54 50 L44 42 Z" fill="none" stroke={ORANGE} strokeWidth="2.5" strokeDasharray="4 3" /></g>],
  spotlight: [NAVY, <g><path d="M60 4 L36 62 H84 Z" fill={CREAM} opacity="0.16" /><ellipse cx="60" cy="62" rx="24" ry="8" fill={CREAM} opacity="0.22" /><path d="M50 54 C56 48 66 50 70 56 C72 62 64 66 58 64 C52 63 46 60 50 54 Z" fill={SAND} /></g>],
  seas: [NAVY, <g fill="none" stroke={CREAM} strokeWidth="3" strokeLinecap="round">{[24, 40, 56].map((y, i) => <path key={y} d={`M14 ${y} q12 -8 24 0 t24 0 t24 0 t24 0`} stroke={i === 1 ? ORANGE : CREAM} />)}</g>],
  mystery: [NAVY, <g>{globeBase}<text x="60" y="52" textAnchor="middle" fontFamily="'Big Shoulders', sans-serif" fontWeight="900" fontSize="36" fill={ORANGE}>?</text></g>],
  silhouette: [NAVY, <g><path d="M42 18 C56 10 72 16 76 28 C80 40 92 44 86 56 C80 66 62 64 54 70 C44 76 34 66 38 54 C40 46 30 40 34 30 C36 24 38 21 42 18 Z" fill="none" stroke={CREAM} strokeWidth="2.5" /><path d="M96 20 A40 40 0 0 1 100 52" fill="none" stroke={ORANGE} strokeWidth="2.5" /><path d="M96 52 L100 58 L104 51" fill="none" stroke={ORANGE} strokeWidth="2.5" /></g>],
  'capital-drop': [NAVY, <g>{globeBase}<path d="M60 22 L64 32 L75 33 L67 40 L69 51 L60 45 L51 51 L53 40 L45 33 L56 32 Z" fill={ORANGE} /></g>],
  'landmark-drop': [NAVY, <g><path d="M60 14 L92 66 H28 Z" fill={SAND} /><path d="M60 14 L74 66 H60 Z" fill="#C98546" /><path d="M14 66 H106" stroke={CREAM} strokeWidth="2" /></g>],
  distance: [NAVY, <g><circle cx="22" cy="40" r="6" fill={ORANGE} /><circle cx="98" cy="40" r="6" fill={ORANGE} /><path d="M30 40 H90" stroke={CREAM} strokeWidth="2.5" />{[38, 48, 58, 68, 78].map(x => <path key={x} d={`M${x} 34 V46`} stroke={CREAM} strokeWidth="1.5" />)}</g>],
  antipodes: [NAVY, <g><circle cx="60" cy="40" r="30" fill="none" stroke={CREAM} strokeWidth="2.5" /><path d="M40 18 L80 62" stroke={CREAM} strokeWidth="2" strokeDasharray="4 4" /><circle cx="40" cy="18" r="5.5" fill={ORANGE} /><circle cx="80" cy="62" r="5.5" fill={ORANGE} /></g>],
  'line-up': [NAVY, <g><path d="M8 40 H112" stroke={CREAM} strokeWidth="2.5" /><g fill={CREAM}><circle cx="22" cy="40" r="5.5" /><circle cx="48" cy="40" r="5.5" /><circle cx="74" cy="40" r="5.5" /></g><circle cx="100" cy="40" r="6.5" fill="none" stroke={ORANGE} strokeWidth="2.5" /></g>],
  'time-zones': [NAVY, <g><circle cx="60" cy="40" r="28" fill="#1C3352" stroke={CREAM} strokeWidth="2.5" /><path d="M60 40 V22 M60 40 L74 48" stroke={ORANGE} strokeWidth="3" strokeLinecap="round" />{[0, 90, 180, 270].map(a => <path key={a} d="M60 15 V19" stroke={CREAM} strokeWidth="2" transform={`rotate(${a} 60 40)`} />)}</g>],
  'name-all-caps': ['#DCE6EE', <g fill={INK}><rect x="16" y="40" width="14" height="34" /><rect x="34" y="22" width="16" height="52" /><rect x="54" y="32" width="12" height="42" fill={ORANGE} /><rect x="70" y="14" width="14" height="60" /><rect x="88" y="36" width="16" height="38" /></g>],
  'name-all-currencies': ['#F1E0B4', <g stroke={INK} strokeWidth="2.5">{[60, 50, 40].map((y, i) => <ellipse key={y} cx="52" cy={y} rx="22" ry="7" fill={i === 2 ? ORANGE : '#FBF6EC'} />)}<ellipse cx="84" cy="54" rx="16" ry="16" fill="#FBF6EC" /><path d="M84 46 V62 M79 50 Q84 46 88 50 Q84 54 80 58 Q84 62 89 58" fill="none" strokeWidth="2" /></g>],
  'name-all-languages': ['#EADBC0', <g strokeWidth="2.5" stroke={INK} strokeLinejoin="round"><path d="M16 16 H64 V44 H34 L24 54 V44 H16 Z" fill="#FBF6EC" /><path d="M56 30 H104 V58 H96 V68 L86 58 H56 Z" fill={ORANGE} /></g>],
  mountains: ['#D5E4D9', <g><path d="M4 76 L38 24 L58 52 L76 30 L116 76 Z" fill="#4E6B80" /><path d="M38 24 L48 40 L40 38 L32 44 L28 38 Z" fill="#FFF" /><path d="M76 30 L86 44 L78 42 L70 46 L68 40 Z" fill="#FFF" /></g>],
  'name-all-seas': ['#CFE2EA', <g fill="none" strokeWidth="4" strokeLinecap="round">{[26, 44, 62].map((y, i) => <path key={y} d={`M10 ${y} q12 -9 25 0 t25 0 t25 0 t25 0`} stroke={i === 1 ? ORANGE : '#2F6F9F'} />)}</g>],
  'name-all-rivers': ['#D5E4D9', <g fill="none" stroke="#2F6F9F" strokeLinecap="round"><path d="M2 20 C30 10 30 40 58 34 S90 60 118 50" strokeWidth="7" /><path d="M58 34 C64 20 76 16 86 8" strokeWidth="4" /></g>],
}

/** Which drawing a game gets */
function kindOf(id) {
  const q = QUIZ_ITEMS.find(x => x.id === id)
  if (q && ART[q.cat]) return q.cat
  const g = groupOf(id)
  if (g === 'globe' || g === 'nameall') return g
  return 'maps'
}

/** The country flag for Countries-section games, if there is one */
function flagOf(id) {
  const home = COUNTRY_PAGES[id] ? id : COUNTRY_GAME_HOME[id]
  return home ? COUNTRY_PAGES[home]?.page?.flag : null
}

export default function HomeThumb({ id }) {
  const flag = flagOf(id)
  if (flag) {
    return <span className="hp2-thumb" style={{ background: '#E9E1D0' }}><FlagImg emoji={flag} className="hp2-thumb-flag" /></span>
  }
  let picked = GAME_ART[id]
  if (!picked) {
    const q = QUIZ_ITEMS.find(x => x.id === id)
    if (q) picked = quizArt(id, q.cat, QUIZ_ITEMS.filter(x => x.cat === q.cat).indexOf(q))
  }
  const [bg, art] = picked ?? ART[kindOf(id)]
  return (
    <span className="hp2-thumb" style={{ background: bg }}>
      <svg viewBox="0 0 120 80" width="120" height="80" aria-hidden="true">{art}</svg>
    </span>
  )
}
