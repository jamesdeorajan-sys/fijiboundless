import { Link } from 'react-router-dom'
import { useSEO } from '../hooks/useSEO.js'
import ProviderCards from '../components/ProviderCards.jsx'
import BookingCTA from '../components/BookingCTA.jsx'
import { PUBLIC_PROVIDERS, PROVIDERS_LAST_REVIEWED } from '../data/providers.js'

const STEPS = [
  ['Tell us once', 'Your journey, wheelchair type and the help you need boarding. Two minutes, on your phone.'],
  ['We match a vehicle', 'Our Fiji team checks which operator has a lift or ramp vehicle that fits your chair, and gets a price.'],
  ['You confirm', 'We send you the vehicle details and price on WhatsApp or email. Nothing is booked until you agree.'],
]

const SERVICE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'Accessible transport booking in Fiji',
  serviceType: 'Wheelchair-accessible transfer booking',
  areaServed: { '@type': 'Country', name: 'Fiji' },
  provider: { '@type': 'Organization', name: 'FijiBoundless', url: 'https://fijiboundless.com' },
  url: 'https://fijiboundless.com/accessible-transport',
}

export default function AccessibleTransport() {
  useSEO({
    title: 'Wheelchair-Accessible Transport in Fiji — Compare & Book | FijiBoundless',
    description: `Compare ${PUBLIC_PROVIDERS.length} wheelchair-accessible transfer operators in Fiji with lift-equipped vehicles, then request a booking in one form. Our Fiji team confirms the vehicle and price.`,
    jsonLd: SERVICE_JSON_LD,
  })

  return (
    <div>
      <section style={s.hero}>
        <div style={s.heroInner}>
          <p style={s.eyebrow}>Accessible transport · Nadi · Suva</p>
          <h1 style={s.h1}>Wheelchair-accessible transfers in Fiji, booked by people who check</h1>
          <p style={s.sub}>
            Fiji now has more than one lift-equipped tourist vehicle — but they are few, and they book out. Tell us your
            journey once and our team finds the vehicle that actually fits your chair.
          </p>
          <BookingCTA compact />
        </div>
      </section>

      <div style={s.container}>
        <section aria-labelledby="how-title" style={s.section}>
          <h2 id="how-title" style={s.h2}>How it works</h2>
          <ol style={s.steps}>
            {STEPS.map(([t, d], i) => (
              <li key={t} style={s.step}>
                <span style={s.stepN} aria-hidden="true">{i + 1}</span>
                <div><h3 style={s.stepT}>{t}</h3><p style={s.stepD}>{d}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="prov-title" style={s.section}>
          <h2 id="prov-title" style={s.h2}>Accessible transport operators</h2>
          <p style={s.note}>
            Every fact below shows where it came from: <strong>public sources</strong>, <strong>confirmed by the operator</strong>,
            or <strong>inspected by our field team</strong>. Our field team is now inspecting vehicles; listings will
            be upgraded as evidence comes in. Last reviewed {PROVIDERS_LAST_REVIEWED}.
          </p>
          <ProviderCards from="/accessible-transport" />
        </section>

        <section aria-labelledby="know-title" style={s.section}>
          <h2 id="know-title" style={s.h2}>Before you book</h2>
          <ul style={s.list}>
            <li>Standard Fiji taxis are not wheelchair accessible. Pre-book; do not plan to find a lift vehicle on arrival.</li>
            <li>Vehicle lifts have weight and width limits. Have your chair’s weight (with you in it) and width ready.</li>
            <li>Aircraft boarding help (ambulift or aisle chair) at Nadi Airport is arranged with your airline, not the transfer operator.</li>
            <li>Ferries and island boats usually board with crew lifting, not a ramp. See our <Link to="/guides/accessible-ferries-yasawa" style={s.link}>ferry guide</Link>.</li>
          </ul>
          <p style={s.note}>
            More detail in our <Link to="/guides/fiji-accessible-transport" style={s.link}>accessible transport guide</Link> and{' '}
            <Link to="/guides/nadi-airport-accessibility" style={s.link}>Nadi Airport guide</Link>.
          </p>
        </section>

        <BookingCTA heading="Ready to request a vehicle?" />

        <p style={s.note}>
          Run an accessible vehicle in Fiji and not listed? <Link to="/partner" style={s.link}>Tell us about it</Link>.
        </p>
      </div>
    </div>
  )
}

const s = {
  hero: { background: 'linear-gradient(135deg, #0D2B3E 0%, #0A3D50 60%, #0D4A3A 100%)', padding: '52px 20px 46px' },
  heroInner: { maxWidth: 900, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' },
  eyebrow: { color: '#A8D5BA', fontSize: '0.85rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' },
  h1: { fontFamily: "'Playfair Display', serif", fontSize: 'clamp(1.8rem, 5vw, 2.8rem)', fontWeight: 900, color: '#FDFAF5', lineHeight: 1.15 },
  sub: { color: '#D8E8DE', fontSize: '1.05rem', lineHeight: 1.65, maxWidth: 680 },
  container: { maxWidth: 1100, margin: '0 auto', padding: '40px 20px 80px' },
  section: { marginBottom: 48 },
  h2: { fontFamily: "'Playfair Display', serif", fontSize: '1.6rem', color: '#0D2B3E', marginBottom: 16 },
  steps: { listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 },
  step: { display: 'flex', gap: 14, background: '#F5EDD6', borderRadius: 12, padding: '18px 16px' },
  stepN: { flexShrink: 0, width: 36, height: 36, borderRadius: '50%', background: '#0D2B3E', color: '#A8D5BA', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 },
  stepT: { fontSize: '1.05rem', color: '#0D2B3E', marginBottom: 4 },
  stepD: { fontSize: '0.92rem', color: '#4A3F2F', lineHeight: 1.55 },
  note: { fontSize: '0.92rem', color: '#4A3F2F', lineHeight: 1.6, marginBottom: 18 },
  list: { paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.95rem', color: '#1A1208', lineHeight: 1.6, marginBottom: 14 },
  link: { color: '#0A3D50', textDecoration: 'underline' },
}
