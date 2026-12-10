import { Link, useLocation } from 'react-router-dom'

// Accessible transport call to action, reused across guides, facility pages
// and the homepage. Records the originating page (and, when given, which
// placement on that page: hero / intro / end) so demand and conversion can be
// measured by source in the admin dashboard.
export function bookingHref(pathname, { provider, cta } = {}) {
  const params = new URLSearchParams()
  if (provider) params.set('provider', provider)
  params.set('from', pathname)
  if (cta) params.set('cta', cta)
  return `/book-transport?${params.toString()}`
}

export default function BookingCTA({ provider, compact = false, heading, text, button, cta }) {
  const { pathname } = useLocation()
  const href = bookingHref(pathname, { provider, cta })

  if (compact) {
    return <Link to={href} style={s.compactBtn} data-cta={cta || 'compact'}>{button || 'Request accessible transport'} →</Link>
  }

  return (
    <aside style={s.box} aria-label="Accessible transport booking" data-cta={cta || 'box'}>
      <div>
        <h2 style={s.title}>{heading || 'Need a wheelchair-accessible transfer?'}</h2>
        <p style={s.text}>
          {text || 'Tell us your journey and mobility needs once. Our Fiji team checks which vehicle fits, gets you a price and confirms — no payment online.'}
        </p>
      </div>
      <Link to={href} style={s.btn}>{button || 'Request transport'}</Link>
    </aside>
  )
}

const s = {
  box: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16,
    background: '#0D2B3E', color: '#FDFAF5', borderRadius: 12, padding: '20px 22px', margin: '0 0 36px',
  },
  title: { fontFamily: "'Playfair Display', serif", fontSize: '1.15rem', color: '#A8D5BA', marginBottom: 6 },
  text: { fontSize: '0.92rem', lineHeight: 1.6, maxWidth: 520, color: '#FDFAF5' },
  btn: {
    display: 'inline-block', padding: '12px 22px', minHeight: 44, background: '#B83E26', color: '#FDFAF5',
    borderRadius: 8, fontWeight: 700, fontSize: '0.95rem', whiteSpace: 'nowrap',
  },
  compactBtn: {
    display: 'inline-block', padding: '12px 22px', minHeight: 44, background: '#B83E26', color: '#FDFAF5',
    borderRadius: 8, fontWeight: 700, fontSize: '0.92rem',
  },
}
