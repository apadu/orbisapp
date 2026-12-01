/**
 * One drawing per quiz (or per small family of quizzes) for the cards in the Quiz Hub,
 * so neighbouring cards don't all show the same picture. viewBox 0 0 120 80.
 */
const INK = '#1B2433'
const OR = '#E8622A'
const CR = '#FBF6EC'
const BLUE = '#2F6F9F'
const GREEN = '#3E9B6A'
const SAND = '#E9A15F'

// backgrounds
const PEACH = '#F4D8C0', SKY = '#DCE6EE', SAGE = '#D5E4D9', WHEAT = '#EADBC0', BUTTER = '#F1E0B4', ICE = '#CFE2EA', CLAY = '#E7D3BD', NIGHT = '#1F2D4A', ROSE = '#F6CDB6'

const flagRect = (x, y, w, h, kids) => <g><rect x={x} y={y} width={w} height={h} rx="2" fill={CR} stroke={INK} strokeWidth="2" />{kids}</g>
const tile = (x, y, ch, on = false, s = 26) => (
  <g key={`${x}-${ch}`}><rect x={x} y={y} width={s} height={s + 4} rx="4" fill={on ? OR : CR} stroke={INK} strokeWidth="2.5" />
    <text x={x + s / 2} y={y + s / 2 + 8} textAnchor="middle" fontFamily="'Plex Mono', monospace" fontWeight="600" fontSize={s * 0.7} fill={on ? CR : INK}>{ch}</text></g>
)
const bigText = (txt, size = 34, color = INK) => <text x="60" y={40 + size * 0.36} textAnchor="middle" fontFamily="'Big Shoulders', sans-serif" fontWeight="900" fontSize={size} fill={color}>{txt}</text>
const person = (x, c = INK) => <g key={x} fill={c}><circle cx={x} cy="30" r="7" /><path d={`M${x - 11} 62 C${x - 11} 46 ${x + 11} 46 ${x + 11} 62 Z`} /></g>
const coin = (cx, cy, sym, c = CR) => <g key={sym + cx}><circle cx={cx} cy={cy} r="17" fill={c} stroke={INK} strokeWidth="2.5" /><text x={cx} y={cy + 7} textAnchor="middle" fontFamily="'Big Shoulders', sans-serif" fontWeight="900" fontSize="20" fill={INK}>{sym}</text></g>
const bubbles = <g strokeWidth="2.5" stroke={INK} strokeLinejoin="round"><path d="M16 16 H64 V44 H34 L24 54 V44 H16 Z" fill={CR} /><path d="M56 30 H104 V58 H96 V68 L86 58 H56 Z" fill={OR} /></g>
const mountain = <g><path d="M4 76 L38 24 L58 52 L76 30 L116 76 Z" fill="#4E6B80" /><path d="M38 24 L48 40 L40 38 L32 44 L28 38 Z" fill="#FFF" /><path d="M76 30 L86 44 L78 42 L70 46 L68 40 Z" fill="#FFF" /></g>
const stars = (pts, c = '#F2E9D8') => <g>{pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.6" fill={c} />)}<path d={`M${pts.map(p => p.join(' ')).join(' L')}`} fill="none" stroke={c} strokeWidth="1.2" opacity="0.6" /></g>

const A = {
  // flags
  wave: [PEACH, <g><path d="M30 12 V74" stroke={INK} strokeWidth="3" strokeLinecap="round" /><path d="M32 14 C48 8 60 22 76 16 S96 14 100 14 V44 C88 48 82 40 68 46 S44 50 32 44 Z" fill={OR} /><path d="M32 24 C48 18 60 32 76 26 S96 24 100 24 V34 C88 38 82 30 68 36 S44 40 32 34 Z" fill={CR} /></g>],
  columns: [SKY, <g fill={INK}><path d="M24 30 L60 12 L96 30 Z" /><rect x="28" y="66" width="64" height="6" /><rect x="22" y="72" width="76" height="5" />{[32, 46, 60, 74, 84].map(x => <rect key={x} x={x} y="34" width="6" height="30" />)}</g>],
  tripoint: [SAGE, <g stroke={INK} strokeWidth="2.5" strokeLinejoin="round"><path d="M60 42 L60 0 H0 V60 Z" fill="#E9B44C" /><path d="M60 42 L60 0 H120 V58 Z" fill="#B8D08C" /><path d="M60 42 L0 60 V80 H120 V58 Z" fill="#F29B6E" /><circle cx="60" cy="42" r="6" fill={CR} /></g>],
  swatches: [PEACH, <g stroke={INK} strokeWidth="2">{['#C8102E', '#FFFFFF', '#0B4EA2', '#FFD100', '#009A44'].map((c, i) => <rect key={c} x={14 + i * 19} y="22" width="16" height="36" rx="2" fill={c} />)}</g>],
  crescent: ['#D7E6D9', flagRect(26, 16, 68, 46, <g><rect x="27" y="17" width="66" height="44" fill="#1E7B4F" /><circle cx="56" cy="39" r="12" fill="#FFF" /><circle cx="60" cy="39" r="10" fill="#1E7B4F" /><path d="M70 33 L71.8 37.6 L76.6 37.8 L72.8 40.8 L74.2 45.4 L70 42.6 L65.8 45.4 L67.2 40.8 L63.4 37.8 L68.2 37.6 Z" fill="#FFF" /></g>)],
  cross: [SKY, flagRect(26, 16, 68, 46, <g><rect x="27" y="17" width="66" height="44" fill="#0B4EA2" /><rect x="44" y="17" width="10" height="44" fill="#FFD100" /><rect x="27" y="34" width="66" height="10" fill="#FFD100" /></g>)],
  sun: [BUTTER, flagRect(26, 16, 68, 46, <g><rect x="27" y="17" width="66" height="44" fill="#74ACDF" /><rect x="27" y="32" width="66" height="14" fill="#FFF" /><circle cx="60" cy="39" r="6" fill="#F6B40E" />{Array.from({ length: 8 }, (_, i) => <path key={i} d="M60 30 V27" stroke="#F6B40E" strokeWidth="2" transform={`rotate(${i * 45} 60 39)`} />)}</g>)],
  threeFlags: [ROSE, <g>{flagRect(10, 22, 30, 22, <g><rect x="11" y="23" width="9" height="20" fill="#0055A4" /><rect x="29" y="23" width="10" height="20" fill="#EF4135" /></g>)}{flagRect(45, 30, 30, 22, <circle cx="60" cy="41" r="6" fill="#BC002D" />)}{flagRect(80, 22, 30, 22, <g><rect x="81" y="23" width="28" height="7" fill={INK} /><rect x="81" y="36" width="28" height="7" fill="#FFCE00" /><rect x="81" y="30" width="28" height="6" fill="#DD0000" /></g>)}</g>],
  oldFlag: [CLAY, <g><path d="M30 12 V74" stroke={INK} strokeWidth="3" strokeLinecap="round" /><path d="M32 14 H96 L86 30 L96 46 H32 Z" fill="#A23B2A" stroke={INK} strokeWidth="2" /><circle cx="56" cy="30" r="7" fill="#E9C46A" /></g>],
  // capitals and cities
  dome: [SKY, <g fill={INK}><path d="M40 44 C40 28 80 28 80 44 Z" /><rect x="57" y="16" width="6" height="14" /><circle cx="60" cy="14" r="3" fill={OR} /><rect x="34" y="44" width="52" height="5" />{[38, 48, 58, 68, 78].map(x => <rect key={x} x={x} y="50" width="5" height="18" />)}<rect x="30" y="68" width="60" height="6" /></g>],
  skyline: [WHEAT, <g fill={INK}><rect x="12" y="42" width="14" height="34" /><rect x="28" y="24" width="16" height="52" /><rect x="46" y="34" width="12" height="42" fill={OR} /><rect x="60" y="12" width="12" height="64" /><path d="M66 4 V12" stroke={INK} strokeWidth="2" /><rect x="74" y="30" width="16" height="46" /><rect x="92" y="46" width="16" height="30" /></g>],
  pinStar: [SAGE, <g><path d="M60 10 C46 10 38 20 38 31 C38 46 60 70 60 70 C60 70 82 46 82 31 C82 20 74 10 60 10 Z" fill={OR} stroke={INK} strokeWidth="2.5" /><path d="M60 21 L63 28 L70.5 28.4 L64.7 33 L66.7 40.2 L60 36 L53.3 40.2 L55.3 33 L49.5 28.4 L57 28 Z" fill={CR} /></g>],
  twoPins: [BUTTER, <g strokeWidth="2.5" stroke={INK}><path d="M38 14 C28 14 22 22 22 30 C22 42 38 60 38 60 C38 60 54 42 54 30 C54 22 48 14 38 14 Z" fill={OR} /><path d="M82 14 C72 14 66 22 66 30 C66 42 82 60 82 60 C82 60 98 42 98 30 C98 22 92 14 82 14 Z" fill={CR} /><path d="M38 66 H82" strokeDasharray="4 4" /></g>],
  // culture
  passport: [WHEAT, <g><rect x="38" y="10" width="44" height="60" rx="5" fill="#173B5C" stroke={INK} strokeWidth="2.5" /><circle cx="60" cy="36" r="11" fill="none" stroke="#E9C46A" strokeWidth="2" /><path d="M49 36 H71 M60 25 C54 31 54 41 60 47 C66 41 66 31 60 25" fill="none" stroke="#E9C46A" strokeWidth="1.5" /><rect x="48" y="54" width="24" height="3" fill="#E9C46A" /></g>],
  coinsEuro: [BUTTER, <g>{coin(46, 44, '€', CR)}{coin(74, 36, '€', OR)}</g>],
  coinsDollar: ['#D9E8D4', <g>{coin(46, 44, '$', CR)}{coin(74, 36, '$', GREEN)}</g>],
  coins: [BUTTER, <g>{coin(36, 44, '€')}{coin(60, 34, '$', OR)}{coin(84, 44, '¥')}</g>],
  bubbles: [WHEAT, bubbles],
  book: [WHEAT, <g><path d="M60 22 C48 14 30 14 18 18 V68 C30 64 48 64 60 72 Z" fill={CR} stroke={INK} strokeWidth="3" strokeLinejoin="round" /><path d="M60 22 C72 14 90 14 102 18 V68 C90 64 72 64 60 72 Z" fill={CR} stroke={INK} strokeWidth="3" strokeLinejoin="round" /><path d="M28 32 H50 M28 42 H50 M70 32 H92 M70 42 H86" stroke={OR} strokeWidth="3" strokeLinecap="round" /></g>],
  // numbers
  people: [SKY, <g>{person(32)}{person(60, OR)}{person(88)}</g>],
  onePerson: [ROSE, <g>{person(60, OR)}<path d="M20 72 H100" stroke={INK} strokeWidth="2" /></g>],
  circles: [SAGE, <g stroke={INK} strokeWidth="2.5"><circle cx="46" cy="42" r="28" fill={CR} /><circle cx="90" cy="54" r="12" fill={OR} /></g>],
  tiny: [BUTTER, <g><circle cx="52" cy="36" r="20" fill="none" stroke={INK} strokeWidth="4" /><path d="M66 50 L84 68" stroke={INK} strokeWidth="6" strokeLinecap="round" /><circle cx="52" cy="36" r="3.5" fill={OR} /></g>],
  bars: [SKY, <g fill={INK}><rect x="20" y="52" width="14" height="24" fill={OR} /><rect x="42" y="40" width="14" height="36" /><rect x="64" y="26" width="14" height="50" /><rect x="86" y="10" width="14" height="66" /></g>],
  // lists
  checklist: [SAGE, <g strokeLinecap="round" strokeWidth="4">{[20, 40, 60].map((y, i) => <g key={y}><path d={`M28 ${y} l5 5 l9 -10`} fill="none" stroke={i < 2 ? GREEN : INK} /><path d={`M52 ${y} H94`} stroke={INK} /></g>)}</g>],
  landlocked: [WHEAT, <g><path d="M24 22 C40 10 82 14 96 26 C108 38 98 62 80 66 C60 72 34 70 24 56 C16 46 14 30 24 22 Z" fill="#B8D08C" stroke={INK} strokeWidth="2.5" /><path d="M48 30 L72 28 L78 48 L56 54 L42 44 Z" fill={OR} stroke={INK} strokeWidth="2" /></g>],
  island: [ICE, <g><ellipse cx="60" cy="62" rx="40" ry="9" fill="#E9C46A" /><path d="M58 60 C58 44 62 34 66 24" stroke="#6E4A3A" strokeWidth="4" fill="none" strokeLinecap="round" /><path d="M66 24 C56 16 44 20 40 26 M66 24 C76 14 88 18 92 24 M66 24 C64 14 70 8 76 8" stroke={GREEN} strokeWidth="5" fill="none" strokeLinecap="round" /></g>],
  euStars: ['#D7E0F0', <g><rect x="22" y="12" width="76" height="56" rx="3" fill="#003399" />{Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return <circle key={i} cx={60 + Math.cos(a) * 18} cy={40 + Math.sin(a) * 18} r="2.8" fill="#FFCC00" /> })}</g>],
  compassStar: [SKY, <g><circle cx="60" cy="40" r="26" fill={CR} stroke={INK} strokeWidth="2.5" /><path d="M60 16 L66 40 L60 64 L54 40 Z" fill={INK} /><path d="M36 40 L60 34 L84 40 L60 46 Z" fill={OR} /></g>],
  badge20: [BUTTER, <g><circle cx="60" cy="40" r="28" fill={CR} stroke={INK} strokeWidth="3" />{bigText('G20', 26)}</g>],
  equator: [ICE, <g><circle cx="60" cy="40" r="30" fill="#CFE0E6" stroke={INK} strokeWidth="2.5" /><path d="M30 40 H90" stroke={OR} strokeWidth="3" /><path d="M44 22 C52 26 56 22 62 26 M48 54 C58 50 66 58 74 52" stroke={GREEN} strokeWidth="4" fill="none" strokeLinecap="round" /></g>],
  stan: [CLAY, bigText('-STAN', 34)],
  crown: [BUTTER, <g><path d="M30 60 L26 26 L44 40 L60 18 L76 40 L94 26 L90 60 Z" fill="#E9B44C" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /><rect x="30" y="60" width="60" height="8" fill="#E9B44C" stroke={INK} strokeWidth="2.5" /><circle cx="60" cy="48" r="4" fill={OR} /></g>],
  road: [SAGE, <g><path d="M40 78 L54 2 H66 L80 78 Z" fill="#4A4F57" /><path d="M60 6 V74" stroke={CR} strokeWidth="2.5" strokeDasharray="7 6" /><path d="M46 46 L34 46 M38 40 L32 46 L38 52" stroke={OR} strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>],
  abc: [BUTTER, <g>{tile(18, 22, 'A')}{tile(47, 22, 'B', true)}{tile(76, 22, 'C')}</g>],
  // history
  year: (y) => [CLAY, <g><rect x="28" y="14" width="64" height="52" rx="4" fill={CR} stroke={INK} strokeWidth="2.5" /><rect x="28" y="14" width="64" height="12" rx="4" fill={OR} stroke={INK} strokeWidth="2.5" /><text x="60" y="56" textAnchor="middle" fontFamily="'Big Shoulders', sans-serif" fontWeight="900" fontSize="26" fill={INK}>{y}</text></g>],
  redStar: ['#EED3C8', <g><path d="M60 12 L68 32 L90 33 L73 47 L79 68 L60 56 L41 68 L47 47 L30 33 L52 32 Z" fill="#C8102E" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /></g>],
  mapPieces: [CLAY, <g stroke={INK} strokeWidth="2" strokeLinejoin="round"><path d="M30 18 L56 14 L60 34 L40 42 L26 32 Z" fill="#E9B44C" /><path d="M60 34 L84 26 L94 44 L72 54 Z" fill={OR} /><path d="M40 42 L60 34 L72 54 L58 68 L36 62 Z" fill="#B8D08C" /></g>],
  scroll: [WHEAT, <g><rect x="30" y="16" width="60" height="48" fill={CR} stroke={INK} strokeWidth="2.5" /><circle cx="30" cy="16" r="6" fill={CR} stroke={INK} strokeWidth="2.5" /><circle cx="90" cy="64" r="6" fill={CR} stroke={INK} strokeWidth="2.5" /><path d="M40 32 H80 M40 42 H74" stroke={INK} strokeWidth="2.5" /><path d="M40 52 H72" stroke={OR} strokeWidth="2.5" /><path d="M38 52 L74 52" stroke={OR} strokeWidth="2.5" /></g>],
  amphora: [CLAY, <g><path d="M48 12 H72 V20 C86 26 90 44 84 58 C80 68 72 74 60 74 C48 74 40 68 36 58 C30 44 34 26 48 20 Z" fill="#B36A3E" /><path d="M38 40 H82" stroke={CR} strokeWidth="3" /><path d="M42 50 H78" stroke={INK} strokeWidth="2" /></g>],
  // maps
  lake: [SAGE, <g><path d="M24 40 C24 22 50 18 66 22 C88 26 100 36 94 52 C88 66 52 66 36 60 C28 56 24 50 24 40 Z" fill="#6FA8C9" stroke={INK} strokeWidth="2.5" /><path d="M44 40 q8 -6 16 0 t16 0" stroke={CR} strokeWidth="2.5" fill="none" /></g>],
  desert: [BUTTER, <g><circle cx="90" cy="20" r="9" fill={OR} /><path d="M0 62 C24 44 44 44 64 60 C80 50 100 48 120 58 V80 H0 Z" fill="#E2B866" /><path d="M0 72 C30 60 60 64 120 70 V80 H0 Z" fill="#C9984A" /></g>],
  waves: [ICE, <g fill="none" strokeWidth="4" strokeLinecap="round">{[26, 44, 62].map((y, i) => <path key={y} d={`M10 ${y} q12 -9 25 0 t25 0 t25 0 t25 0`} stroke={i === 1 ? OR : BLUE} />)}</g>],
  strait: [ICE, <g stroke={INK} strokeWidth="2.5"><path d="M0 0 H52 C48 24 54 40 46 80 H0 Z" fill="#D8C8A0" /><path d="M120 0 H70 C74 24 66 40 74 80 H120 Z" fill="#D8C8A0" /><path d="M60 14 V66" stroke={OR} strokeDasharray="5 5" /></g>],
  anchor: [SKY, <g fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round"><circle cx="60" cy="16" r="6" /><path d="M60 22 V68 M46 32 H74 M34 50 C36 64 50 68 60 68 C70 68 84 64 86 50" /></g>],
  contours: [SAGE, <g fill="none" stroke="#5F7A5A" strokeWidth="2">{[34, 26, 18, 10].map((r, i) => <ellipse key={r} cx="60" cy="42" rx={r * 1.6} ry={r} stroke={i === 3 ? OR : '#5F7A5A'} />)}</g>],
  river: [SAGE, <g fill="none" stroke={BLUE} strokeLinecap="round"><path d="M2 20 C30 10 30 40 58 34 S90 60 118 50" strokeWidth="7" /><path d="M58 34 C64 20 76 16 86 8" strokeWidth="4" /></g>],
  pyramid: [BUTTER, <g><path d="M60 14 L96 66 H24 Z" fill={SAND} /><path d="M60 14 L74 66 H60 Z" fill="#C98546" /><path d="M10 66 H110" stroke={INK} strokeWidth="2" /></g>],
  colosseum: [CLAY, <g><rect x="16" y="22" width="88" height="46" rx="6" fill="#D9B98A" stroke={INK} strokeWidth="2.5" />{[24, 38, 52, 66, 80, 94].map(x => <g key={x}><rect x={x - 4} y="30" width="8" height="12" rx="4" fill={INK} /><rect x={x - 4} y="50" width="8" height="12" rx="4" fill={INK} /></g>)}</g>],
  peak: [SKY, <g><path d="M10 74 L60 10 L110 74 Z" fill="#4E6B80" /><path d="M60 10 L74 28 L64 26 L56 32 L48 26 Z" fill="#FFF" /><path d="M60 10 V2" stroke={OR} strokeWidth="2" /><path d="M60 2 L70 5 L60 8" fill={OR} /></g>],
  waterfall: [SAGE, <g><path d="M0 26 H48 V80 H0 Z M72 26 H120 V80 H72 Z" fill="#7E8E6A" /><path d="M48 26 H72 V70 H48 Z" fill="#7FB6D6" /><path d="M54 30 V66 M60 30 V66 M66 30 V66" stroke={CR} strokeWidth="2" /><ellipse cx="60" cy="72" rx="22" ry="5" fill="#CFE6F0" /></g>],
  compass: [WHEAT, <g><circle cx="60" cy="40" r="28" fill={CR} stroke={INK} strokeWidth="2.5" /><path d="M60 14 L65 40 L60 66 L55 40 Z" fill={INK} /><path d="M60 14 L65 40 L55 40 Z" fill={OR} /><text x="60" y="11" textAnchor="middle" fontSize="9" fontWeight="700" fill={INK}>N</text></g>],
  ice: [ICE, mountain],
  trophy: [BUTTER, <g fill="#E9B44C" stroke={INK} strokeWidth="2.5" strokeLinejoin="round"><path d="M44 14 H76 V34 C76 46 68 52 60 52 C52 52 44 46 44 34 Z" /><path d="M44 20 H34 C34 32 40 36 46 36 M76 20 H86 C86 32 80 36 74 36" fill="none" /><rect x="52" y="56" width="16" height="6" /><rect x="44" y="62" width="32" height="8" /></g>],
  peninsula: [ICE, <g><path d="M0 0 H120 V22 C90 22 78 26 70 40 C64 52 66 66 58 74 C50 66 52 50 46 40 C40 28 24 22 0 22 Z" fill="#B8D08C" stroke={INK} strokeWidth="2.5" /></g>],
  islands: [ICE, <g fill="#B8D08C" stroke={INK} strokeWidth="2"><path d="M18 30 C24 20 40 22 42 32 C44 42 30 46 22 42 C16 40 14 34 18 30 Z" /><path d="M58 46 C64 38 82 40 84 50 C86 60 70 64 62 60 C56 56 54 50 58 46 Z" /><path d="M90 20 C94 14 104 16 104 24 C104 30 96 32 92 28 C90 26 88 23 90 20 Z" /></g>],
  // science
  volcano: [PEACH, <g><path d="M10 76 L50 22 L58 22 L70 38 L78 30 L110 76 Z" fill="#6E4A3A" /><path d="M50 22 L58 22 L54 10 Z" fill={OR} /><path d="M46 14 Q54 2 62 12" fill="none" stroke="#8D8579" strokeWidth="3" strokeLinecap="round" /></g>],
  layers: [CLAY, <g stroke={INK} strokeWidth="2"><circle cx="60" cy="40" r="32" fill="#4E6B80" /><circle cx="60" cy="40" r="23" fill="#C9875A" /><circle cx="60" cy="40" r="14" fill={OR} /><circle cx="60" cy="40" r="6" fill="#F6DA68" /></g>],
  plates: [ICE, <g><circle cx="60" cy="40" r="30" fill="#B8D08C" stroke={INK} strokeWidth="2.5" /><path d="M34 26 L50 36 L46 52 L62 60 M50 36 L72 30 L80 50" stroke={OR} strokeWidth="2.5" fill="none" strokeLinejoin="round" /></g>],
  rock: [WHEAT, <g stroke={INK} strokeWidth="2.5" strokeLinejoin="round"><path d="M24 64 L32 34 L54 20 L82 26 L98 48 L90 66 Z" fill="#9C8F80" /><path d="M32 34 L54 40 L82 26 M54 40 L60 66" fill="none" /></g>],
  strata: [CLAY, <g>{['#C9875A', '#E2B866', '#9C8F80', '#B36A3E', '#6E5A4A'].map((c, i) => <path key={c} d={`M0 ${10 + i * 14} C40 ${4 + i * 14} 80 ${16 + i * 14} 120 ${10 + i * 14} V${24 + i * 14} C80 ${30 + i * 14} 40 ${18 + i * 14} 0 ${24 + i * 14} Z`} fill={c} />)}</g>],
  cloudRain: [SKY, <g><path d="M34 46 C24 46 22 32 34 30 C36 18 56 16 60 28 C66 20 84 24 82 36 C92 36 92 46 84 46 Z" fill={CR} stroke={INK} strokeWidth="2.5" />{[44, 58, 72].map(x => <path key={x} d={`M${x} 54 L${x - 4} 66`} stroke={BLUE} strokeWidth="3" strokeLinecap="round" />)}</g>],
  storm: [NIGHT, <g><path d="M34 40 C24 40 22 26 34 24 C36 12 56 10 60 22 C66 14 84 18 82 30 C92 30 92 40 84 40 Z" fill="#B9C3D0" /><path d="M62 40 L52 58 H62 L56 74 L74 52 H64 L70 40 Z" fill="#F6DA68" /></g>],
  currents: [ICE, <g fill="none" stroke={BLUE} strokeWidth="3.5" strokeLinecap="round"><path d="M14 30 C40 14 70 46 102 26" /><path d="M96 22 L102 26 L96 31" /><path d="M106 54 C80 70 50 38 18 58" stroke={OR} /><path d="M24 54 L18 58 L24 63" stroke={OR} /></g>],
  bands: [SKY, <g><circle cx="60" cy="40" r="30" fill="#CFE0E6" stroke={INK} strokeWidth="2.5" /><path d="M32 30 H88 M30 40 H90 M32 50 H88" stroke={OR} strokeWidth="2" /><path d="M36 22 H84" stroke={CR} strokeWidth="4" /></g>],
  tree: [SAGE, <g><path d="M60 10 L84 44 H70 L88 66 H32 L50 44 H36 Z" fill={GREEN} stroke={INK} strokeWidth="2" strokeLinejoin="round" /><rect x="56" y="66" width="8" height="10" fill="#6E4A3A" /></g>],
  crystal: [ROSE, <g stroke={INK} strokeWidth="2" strokeLinejoin="round"><path d="M46 70 L40 34 L52 14 L64 34 L58 70 Z" fill="#9C8CE0" /><path d="M64 70 L62 40 L74 24 L84 42 L76 70 Z" fill="#C7BDF0" /></g>],
  ruler: [BUTTER, <g><rect x="12" y="30" width="96" height="22" rx="3" fill={CR} stroke={INK} strokeWidth="2.5" />{Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${18 + i * 8.4} 30 V${i % 5 === 0 ? 44 : 38}`} stroke={INK} strokeWidth="2" />)}</g>],
  atmosphere: [ICE, <g><path d="M0 80 A90 90 0 0 1 120 80" fill="#B8D08C" /><path d="M-10 80 A100 70 0 0 1 130 80" fill="none" stroke="#7FB6D6" strokeWidth="8" /><path d="M-20 80 A110 80 0 0 1 140 80" fill="none" stroke="#B9D6E6" strokeWidth="8" /><path d="M-30 80 A120 90 0 0 1 150 80" fill="none" stroke={OR} strokeWidth="2" strokeDasharray="5 5" /></g>],
  waterCycle: [SKY, <g><circle cx="94" cy="18" r="8" fill={OR} /><path d="M24 34 C16 34 16 22 26 22 C28 12 44 12 46 22 C54 18 62 26 56 32 Z" fill={CR} stroke={INK} strokeWidth="2" /><path d="M36 40 V52 M44 40 V52" stroke={BLUE} strokeWidth="2.5" strokeLinecap="round" /><path d="M0 66 Q30 58 60 66 T120 66 V80 H0 Z" fill="#7FB6D6" /><path d="M80 58 C84 46 86 40 92 32" stroke={INK} strokeWidth="2" fill="none" strokeDasharray="3 3" /></g>],
  hourglass: [WHEAT, <g stroke={INK} strokeWidth="2.5" strokeLinejoin="round"><path d="M40 12 H80 M40 68 H80" /><path d="M44 12 C44 32 76 32 76 12 M44 68 C44 48 76 48 76 68" fill="none" /><path d="M48 18 C52 28 68 28 72 18 Z" fill={SAND} /><path d="M50 66 C52 56 68 56 70 66 Z" fill={SAND} /></g>],
  scaleBal: [SKY, <g stroke={INK} strokeWidth="2.5" fill="none"><path d="M60 14 V66 M44 66 H76 M30 24 H90" /><path d="M30 24 L20 46 H40 Z M90 24 L80 46 H100 Z" fill={CR} /><circle cx="60" cy="14" r="3" fill={OR} /></g>],
  // space
  planet: [NIGHT, <g><circle cx="60" cy="40" r="20" fill={SAND} /><ellipse cx="60" cy="40" rx="38" ry="9" fill="none" stroke="#F2E9D8" strokeWidth="3" transform="rotate(-14 60 40)" /><circle cx="18" cy="16" r="2" fill="#F2E9D8" /><circle cx="102" cy="62" r="2" fill="#F2E9D8" /></g>],
  orbit: [NIGHT, <g><ellipse cx="60" cy="40" rx="44" ry="20" fill="none" stroke="#F2E9D8" strokeWidth="1.5" strokeDasharray="4 4" /><circle cx="60" cy="40" r="11" fill="#F6B40E" /><circle cx="102" cy="44" r="6" fill="#4F8FD6" /></g>],
  solar: [NIGHT, <g><circle cx="4" cy="40" r="22" fill="#F6B40E" />{[[34, 3, '#B9A88E'], [46, 5, '#E9C46A'], [60, 5.5, '#4F8FD6'], [74, 4, '#D9774B'], [94, 10, SAND]].map(([x, r, c]) => <circle key={x} cx={x} cy="40" r={r} fill={c} />)}</g>],
  phases: [NIGHT, <g>{[18, 42, 66, 90].map((x, i) => <g key={x}><circle cx={x + 6} cy="40" r="9" fill="#2E3D5C" /><path d={i === 0 ? '' : i === 3 ? `M${x + 6} 31 A9 9 0 1 1 ${x + 6} 49 A9 9 0 1 1 ${x + 6} 31` : `M${x + 6} 31 A9 9 0 0 1 ${x + 6} 49 A${9 - i * 3} 9 0 0 ${i === 1 ? 0 : 1} ${x + 6} 31`} fill="#F2E9D8" /></g>)}</g>],
  eclipse: [NIGHT, <g><circle cx="60" cy="40" r="22" fill="#F6B40E" /><circle cx="66" cy="38" r="21" fill="#0D1A2B" /></g>],
  sunRays: [BUTTER, <g><circle cx="60" cy="40" r="16" fill={OR} />{Array.from({ length: 12 }, (_, i) => <path key={i} d="M60 16 V8" stroke={OR} strokeWidth="3" strokeLinecap="round" transform={`rotate(${i * 30} 60 40)`} />)}</g>],
  moons: [NIGHT, <g><circle cx="60" cy="40" r="16" fill={SAND} /><circle cx="28" cy="26" r="5" fill="#B9C3D0" /><circle cx="94" cy="30" r="4" fill="#B9C3D0" /><circle cx="86" cy="62" r="6" fill="#B9C3D0" /></g>],
  constellation: [NIGHT, stars([[18, 52], [36, 30], [58, 38], [74, 18], [96, 30], [102, 58]])],
  rocket: [NIGHT, <g><path d="M60 8 C72 18 74 40 70 56 H50 C46 40 48 18 60 8 Z" fill="#F2E9D8" stroke={INK} strokeWidth="2" /><circle cx="60" cy="30" r="5" fill="#4F8FD6" /><path d="M50 46 L40 60 H50 Z M70 46 L80 60 H70 Z" fill={OR} /><path d="M54 58 L60 74 L66 58 Z" fill="#F6B40E" /></g>],
  spiral: [NIGHT, <g fill="none" stroke="#F2E9D8" strokeWidth="2.5" strokeLinecap="round"><path d="M60 40 C60 34 68 34 68 40 C68 48 54 50 52 40 C50 28 70 24 76 36 C82 50 64 62 50 56 C36 50 36 28 50 20" /><circle cx="60" cy="40" r="3" fill="#F6B40E" stroke="none" /></g>],
  starLife: [NIGHT, <g><circle cx="20" cy="40" r="5" fill="#F6DA68" /><circle cx="46" cy="40" r="9" fill="#F6B40E" /><circle cx="80" cy="40" r="16" fill="#D9574B" /><circle cx="108" cy="40" r="3" fill="#F2E9D8" /></g>],
  moonMap: [NIGHT, <g><circle cx="60" cy="40" r="28" fill="#C9C3B6" /><circle cx="50" cy="30" r="6" fill="#A9A396" /><circle cx="70" cy="48" r="8" fill="#A9A396" /><circle cx="64" cy="26" r="3" fill="#A9A396" /></g>],
  mars: [NIGHT, <g><circle cx="60" cy="40" r="28" fill="#C1440E" /><path d="M40 30 C52 26 60 34 72 30 M44 50 C56 46 66 54 80 48" stroke="#8A2E0A" strokeWidth="3" fill="none" /><circle cx="60" cy="14" r="5" fill="#F2E9D8" opacity="0.8" /></g>],
  zodiac: [NIGHT, <g><circle cx="60" cy="40" r="28" fill="none" stroke="#F2E9D8" strokeWidth="2" />{Array.from({ length: 12 }, (_, i) => <circle key={i} cx={60 + Math.cos(i / 12 * Math.PI * 2) * 28} cy={40 + Math.sin(i / 12 * Math.PI * 2) * 28} r="2.5" fill="#F6B40E" />)}<circle cx="60" cy="40" r="6" fill="#F6B40E" /></g>],
  // games
  duo: [ROSE, <g>{person(42)}{person(78, OR)}</g>],
  spy: [SKY, <g><path d="M30 34 H90 L84 26 H36 Z" fill={INK} /><rect x="44" y="14" width="32" height="14" rx="3" fill={INK} /><circle cx="46" cy="50" r="10" fill={CR} stroke={INK} strokeWidth="3" /><circle cx="74" cy="50" r="10" fill={CR} stroke={INK} strokeWidth="3" /><path d="M56 50 H64" stroke={INK} strokeWidth="3" /><circle cx="46" cy="50" r="3.5" fill={OR} /><circle cx="74" cy="50" r="3.5" fill={OR} /></g>],
  bluff: [WHEAT, <g strokeWidth="2.5" stroke={INK} strokeLinejoin="round"><path d="M14 14 H58 V42 H32 L22 52 V42 H14 Z" fill={CR} /><path d="M62 26 H106 V54 H98 V64 L88 54 H62 Z" fill={OR} /><text x="36" y="36" textAnchor="middle" fontFamily="'Big Shoulders', sans-serif" fontWeight="900" fontSize="22" fill={INK} stroke="none">?</text><text x="84" y="48" textAnchor="middle" fontFamily="'Big Shoulders', sans-serif" fontWeight="900" fontSize="22" fill={CR} stroke="none">!</text></g>],
  upDown: [SKY, <g stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M44 56 V22 M32 34 L44 22 L56 34" /><path d="M76 24 V58 M64 46 L76 58 L88 46" stroke={OR} /></g>],
  trueFalse: [SAGE, <g strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M24 40 L36 52 L56 28" stroke={GREEN} /><path d="M72 28 L96 52 M96 28 L72 52" stroke="#C8102E" /></g>],
  wordle: [BUTTER, <g>{['#3E9B6A', '#E9B44C', '#9C8F80', '#3E9B6A', '#9C8F80'].map((c, i) => <rect key={i} x={14 + i * 19} y="28" width="16" height="22" rx="2" fill={c} stroke={INK} strokeWidth="1.5" />)}</g>],
  groups: [ROSE, <g stroke={INK} strokeWidth="2">{['#E9B44C', '#74C08F', '#7FB6D6', '#B79CE0'].map((c, i) => <rect key={c} x="22" y={10 + i * 15} width="76" height="12" rx="3" fill={c} />)}</g>],
  chain: [WHEAT, <g fill="none" stroke={INK} strokeWidth="5"><rect x="14" y="30" width="36" height="20" rx="10" /><rect x="42" y="30" width="36" height="20" rx="10" stroke={OR} /><rect x="70" y="30" width="36" height="20" rx="10" /></g>],
}

// which drawing a quiz gets, by its id (first match wins)
const RULES = [
  [/^flag$/, 'wave'], [/^capital$/, 'columns'], [/tripoint/, 'tripoint'],
  [/^flag-colors/, 'swatches'], [/crescent/, 'crescent'], [/flags-cross|nordic/, 'cross'], [/flags-sun/, 'sun'], [/^flags-(pick|sprint|survival)/, 'threeFlags'], [/flags-historical/, 'oldFlag'],
  [/^capitals-(europe|americas)/, 'dome'], [/^capitals-(asia|africa|oceania)/, 'pinStar'], [/^cities-/, 'skyline'], [/cap-to-country/, 'pinStar'], [/capital-same-name/, 'twoPins'], [/capitals-a-z/, 'abc'],
  [/euro/, 'coinsEuro'], [/dollar/, 'coinsDollar'], [/currency/, 'coins'], [/speaking|^language/, 'bubbles'], [/named-after/, 'book'], [/country-fact/, 'passport'],
  [/least-populous/, 'onePerson'], [/^pop/, 'people'], [/^area/, 'circles'], [/smallest/, 'tiny'],
  [/landlocked/, 'landlocked'], [/island-nations|caribbean/, 'island'], [/eu-members/, 'euStars'], [/nato/, 'compassStar'], [/g20/, 'badge20'], [/equator|earth-lines/, 'equator'], [/stans/, 'stan'], [/monarch/, 'crown'], [/drive-left/, 'road'], [/alphabet/, 'abc'], [/gulf|central-america/, 'mapPieces'],
  [/former-ussr/, 'redStar'], [/former-yugoslavia/, 'mapPieces'], [/former-names/, 'scroll'], [/ww1/, 'year:1914'], [/ww2/, 'year:1939'],
  [/^islands/, 'islands'], [/lakes/, 'lake'], [/deserts/, 'desert'], [/seas-map/, 'waves'], [/straits/, 'strait'], [/ports/, 'anchor'], [/^phys-/, 'contours'], [/rivers|river-coast/, 'river'], [/wonders-ancient/, 'pyramid'], [/wonders-new|natural-wonders/, 'colosseum'], [/peaks/, 'peak'], [/waterfalls/, 'waterfall'], [/extreme-points/, 'compass'], [/glaciers/, 'ice'], [/records/, 'trophy'], [/peninsulas/, 'peninsula'],
  [/earth-layers|atmosphere/, 'layers'], [/plate/, 'plates'], [/rock-cycle|minerals/, 'crystal'], [/^rocks|landscape/, 'rock'], [/volcano/, 'volcano'], [/ocean-floor|geologic-time/, 'strata'], [/water-cycle/, 'waterCycle'], [/currents/, 'currents'], [/climate/, 'bands'], [/biomes/, 'tree'], [/clouds/, 'cloudRain'], [/phenomena/, 'storm'], [/scales|scale-sort/, 'ruler'],
  [/earth-orbit/, 'orbit'], [/solar-system/, 'solar'], [/^planets/, 'planet'], [/moon-phases/, 'phases'], [/eclipses/, 'eclipse'], [/sun-anatomy/, 'sunRays'], [/^moons/, 'moons'], [/sky-map|constellations|bright-stars/, 'constellation'], [/missions/, 'rocket'], [/milky-way/, 'spiral'], [/star-life/, 'starLife'], [/moon-map/, 'moonMap'], [/mars-map/, 'mars'], [/zodiac/, 'zodiac'],
  [/duel/, 'duo'], [/^bluff$/, 'bluff'], [/^spy$/, 'spy'], [/higher-lower/, 'upDown'], [/true-false/, 'trueFalse'], [/wordle/, 'wordle'], [/connections/, 'groups'], [/border-chain/, 'chain'],
]

// when no rule matches: a few drawings per category, taken in turn so neighbours differ
const FALLBACK = {
  flags: ['swatches', 'threeFlags', 'cross'], capitals: ['skyline', 'dome', 'pinStar'], culture: ['passport', 'book', 'bubbles'],
  numbers: ['bars', 'people', 'circles'], lists: ['checklist', 'compassStar', 'mapPieces'], history: ['amphora', 'scroll', 'crown'],
  maps: ['contours', 'compass', 'islands'], science: ['volcano', 'strata', 'cloudRain'], space: ['planet', 'constellation', 'orbit'],
  puzzles: ['groups', 'chain', 'wordle'], arcade: ['upDown', 'duo', 'trueFalse'], words: ['abc'],
}

/** [background, drawing] for a quiz, or null if nothing fits */
export function quizArt(id, cat, indexInCat = 0) {
  const az = /^az-([a-z])$/.exec(id)
  if (az) return [BUTTER, <g>{tile(46, 22, az[1].toUpperCase(), true, 28)}</g>]
  if (id === 'scramble') return [BUTTER, <g>{tile(18, 22, 'P')}{tile(47, 22, 'E', true)}{tile(76, 22, 'U')}</g>]
  if (id === 'missing-vowels') return [BUTTER, <g>{tile(18, 22, 'R')}{tile(47, 22, '_', true)}{tile(76, 22, 'M')}</g>]
  if (id === 'endonyms') return [WHEAT, <g>{bubbles}<text x="40" y="36" textAnchor="middle" fontWeight="800" fontSize="13" fill={INK}>Ελλάς</text></g>]
  const hist = /^hist-(\d+)$/.exec(id)
  if (hist) return A.year(hist[1])
  for (const [re, key] of RULES) {
    if (!re.test(id)) continue
    if (key.startsWith('year:')) return A.year(key.slice(5))
    return A[key]
  }
  const list = FALLBACK[cat]
  return list ? A[list[indexInCat % list.length]] : null
}
