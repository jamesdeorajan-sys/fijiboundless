import { Link } from 'react-router-dom'
import TransferChoice from '../components/TransferChoice'
import { useSEO } from '../hooks/useSEO.js'
import ProviderCards, { ProviderLeads } from '../components/ProviderCards.jsx'
import BookingCTA from '../components/BookingCTA.jsx'
import { TRANSPORT_PAGE, TRANSPORT_FAQS, transportJsonLd } from '../data/transportPage.js'

const STEPS = [
  ['Tell us once', 'Your journey, wheelchair type and the help you need boarding. Two minutes, on your phone.'],
  ['We match a vehicle', 'Our Fiji team checks which operator has a lift or ramp vehicle that fits your chair, and gets a price.'],
  ['You confirm', 'We send the vehicle details and price on WhatsApp or email. Nothing is booked until you agree.'],
]

// Computed once: useSEO re-runs whenever its jsonLd reference changes.
const JSON_LD = transportJsonLd()

export default function AccessibleTransport() {
  useSEO({ title: TRANSPORT_PAGE.title, description: TRANSPORT_PAGE.description, jsonLd: JSON_LD })

  return (
    <div>
      <section style={s.hero}>
        <div style={s.heroInner}>
          <nav aria-label="Breadcrumb" style={s.crumbs}>
            <Link to="/" style={s.crumbLink}>Home</Link> <span aria-hidden="true">›</span> <span aria-current="page">Accessible transport</span>
          </nav>
          <h1 style={s.h1}>{TRANSPORT_PAGE.h1}</h1>
          <p style={s.sub}>{TRANSPORT_PAGE.intro}</p>
          <TransferChoice />
          <BookingCTA compact />
        </div>
      </section>

      <div style={s.container}>
        <section aria-labelledby="prov-title" style={s.section}>
          <h2 id="prov-title" style={s.h2}>Accessible transport operators</h2>
          <p style={s.note}>
            Independent operators with sourced details. Open “Specs and sources” for lift limits and evidence. Reviewed {TRANSPORT_PAGE.reviewed}.
          </p>
          <ProviderCards from="/accessible-transport" filters />
        </section>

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

        <section aria-labelledby="leads-title" style={s.section}>
          <h2 id="leads-title" style={s.h2}>Being checked</h2>
          <p style={s.note}>
            These operators have an unconfirmed accessibility claim or may be able to help. We have not confirmed a lift
            or ramp, so we do not suggest them yet. A general request still reaches our team, who look wider.
          </p>
          <ProviderLeads />
        </section>

        <section aria-labelledby="faq-title" style={s.section}>
          <h2 id="faq-title" style={s.h2}>Questions</h2>
          {TRANSPORT_FAQS.map(f => (
            <details key={f.q} style={s.faq}>
              <summary style={s.faqQ}>{f.q}</summary>
              <p style={s.faqA}>{f.a}</p>
            </details>
          ))}
          <p style={{ ...s.note, marginTop: 16 }}>
            More detail: <Link to="/guides/fiji-accessible-transport" style={s.link}>accessible transport guide</Link>,{' '}
            <Link to="/guides/nadi-airport-accessibility" style={s.link}>Nadi Airport guide</Link>,{' '}
            <Link to="/guides/accessible-ferries-yasawa" style={s.link}>ferry guide</Link>.
          </p>
        </section>

        <BookingCTA heading="Ready to request a vehicle?" />

        <p style={{ ...s.note, borderTop: '1px solid #E2D8C3', paddingTop: 12 }} id="independence-disclosure">
          FijiBoundless is an independent booking and enquiry service. Listed transport providers are independent businesses; no affiliation or guaranteed fulfilment is implied. A preferred provider is a request only — our team confirms the operator's acceptance and vehicle suitability before any booking is confirmed.
        </p>

        <p style={s.note}>
          Run an accessible vehicle in Fiji and not listed? <Link to="/partner" style={s.link}>Tell us about it</Link>.
        </p>
      </div>

      {/* Phones: the central request stays one tap away while scrolling. */}
      <div className="bk-sticky-cta">
        <Link to="/book-transport?from=%2Faccessible-transport-sticky" className="bk-sticky-btn">Request accessible transport</Link>
      </div>
    </div>
  )
}

const s = {
  hero: { background: 'linear-gradient(135deg, #0D2B3E 0%, #0A3D50 60%, #0D4A3A 100%)', padding: '26px 18px 26px' },
  heroInner: { maxWidth: 1100, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' },
  crumbs: { color: '#D8E8DE', fontSize: '0.88rem' },
  crumbLink: { color: '#A8D5BA', textDecoration: 'underline' },
  h1: { fontFamily: "'Playfair Display', serif", fontSize: 'clamp(1.7rem, 5vw, 2.7rem)', fontWeight: 900, color: '#FDFAF5', lineHeight: 1.15 },
  sub: { color: '#D8E8DE', fontSize: '0.98rem', lineHeight: 1.55, maxWidth: 680 },
  container: { maxWidth: 1100, margin: '0 auto', padding: '22px 16px 80px' },
  section: { marginBottom: 28 },
  h2: { fontFamily: "'Playfair Display', serif", fontSize: '1.35rem', color: '#0D2B3E', marginBottom: 8 },
  steps: { listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 14, padding: 0 },
  step: { display: 'flex', gap: 12, background: '#F5EDD6', borderRadius: 12, padding: '12px 12px' },
  stepN: { flexShrink: 0, width: 36, height: 36, borderRadius: '50%', background: '#0D2B3E', color: '#A8D5BA', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 },
  stepT: { fontSize: '1.05rem', color: '#0D2B3E', marginBottom: 4 },
  stepD: { fontSize: '0.88rem', color: '#4A3F2F', lineHeight: 1.45 },
  note: { fontSize: '0.88rem', color: '#4A3F2F', lineHeight: 1.5, marginBottom: 12 },
  faq: { borderBottom: '1px solid #D4C9B0', padding: '4px 0' },
  faqQ: { cursor: 'pointer', fontWeight: 700, color: '#0D2B3E', fontSize: '1rem', minHeight: 44, display: 'flex', alignItems: 'center' },
  faqA: { fontSize: '0.95rem', color: '#1A1208', lineHeight: 1.65, padding: '0 0 12px' },
  link: { color: '#0A3D50', textDecoration: 'underline' },
}
