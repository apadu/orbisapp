import { useId } from 'react'
import { locale } from '../i18n'

/** The round GeoFeverr stamp that comes down on a result. `small`: a name or, if left out, today's date. */
export default function RubberStamp({ big, small, label, className = '' }) {
  const id = useId().replace(/:/g, '')
  const line = small ?? new Date().toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
  return (
    <svg className={`hn-stamp ${className}`} role="img" aria-label={label ?? big} viewBox="0 0 230 230">
      <defs><path id={`${id}a`} d="M31 115a84 84 0 1 1 168 0" /><path id={`${id}b`} d="M18 115a97 97 0 0 0 194 0" /></defs>
      <g fill="none" stroke="currentColor"><circle cx="115" cy="115" r="110" strokeWidth="6" /><circle cx="115" cy="115" r="102" strokeWidth="2" /><circle cx="115" cy="115" r="72" strokeWidth="3" /></g>
      <g fill="currentColor" textAnchor="middle">
        <text className="hn-stamp-ring"><textPath href={`#${id}a`} startOffset="50%">GEOFEVERR</textPath></text>
        <text className="hn-stamp-ring"><textPath href={`#${id}b`} startOffset="50%">★ ★ ★</textPath></text>
        <text className="hn-stamp-score" x="115" y="127" style={big.length > 4 ? { fontSize: 44 } : undefined}>{big}</text>
        <text className="hn-stamp-date" x="115" y={small ? 160 : 152} style={small ? { fontSize: Math.max(9, Math.min(22, 200 / line.length)) } : undefined}>{line}</text>
      </g>
    </svg>
  )
}
