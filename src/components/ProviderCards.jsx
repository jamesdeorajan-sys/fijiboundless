import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PUBLIC_PROVIDERS, PROVIDER_LEADS, EVIDENCE_LEVELS, ACCESS_TYPES, REGIONS, isBookableProviderId } from '../data/providers.js'

// Accessible transport provider directory. Every fact shows its evidence
// level; photos appear only once the provider's permission is recorded.
// `filters` adds region / accessibility-type filters (full directory page).
export default function ProviderCards({ from = '/accessible-transport', filters = false }) {
  const [region, setRegion] = useState('all')
  const [seatedOnly, setSeatedOnly] = useState(false)

  const list = PUBLIC_PROVIDERS.filter(p =>
    (region === 'all' || p.region === region) && (!seatedOnly || p.accessType === 'stay_seated'))

  return (
    <div>
      {filters && (
        <div style={s.filters} role="group" aria-label="Filter transport operators">
          <span style={s.filterLabel} id="flt-region">Area:</span>
          {[['all', 'All areas'], ['west', REGIONS.west], ['central', REGIONS.central]].map(([v, l]) => (
            <button key={v} type="button" aria-pressed={region === v} onClick={() => setRegion(v)}
              aria-describedby="flt-region" style={{ ...s.chip, ...(region === v ? s.chipOn : {}) }}>{l}</button>
          ))}
          <button type="button" aria-pressed={seatedOnly} onClick={() => setSeatedOnly(v => !v)}
            style={{ ...s.chip, ...(seatedOnly ? s.chipOn : {}) }}>Can stay seated in wheelchair</button>
        </div>
      )}
      {filters && (
        <p style={s.count} role="status" aria-live="polite">
          Showing {list.length} of {PUBLIC_PROVIDERS.length} operators
        </p>
      )}
      <div className="prov-grid">
        {list.map(p => <ProviderCard key={p.id} p={p} from={from} />)}
      </div>
      {filters && list.length === 0 && (
        <p style={s.count}>No listed operator matches. Send a general request and our team will look wider.</p>
      )}
    </div>
  )
}

// Photographic card when an authorised photo exists (photo.src + recorded
// imageRights); otherwise a compact text-only card. Never a stand-in image.
function ProviderCard({ p, from }) {
  // Operators whose equipment is unconfirmed get a general enquiry, not a
  // preferred-operator request that would imply suitable bookable inventory.
  const confirmed = isBookableProviderId(p.id)
  const href = confirmed
    ? `/book-transport?provider=${encodeURIComponent(p.id)}&from=${encodeURIComponent(from)}`
    : `/book-transport?from=${encodeURIComponent(from)}`
  const seated = p.accessType === 'stay_seated'
  return (
    <article className="prov-card" style={s.card} aria-labelledby={`prov-${p.id}`}>
      {p.photo && (
        <figure style={s.figure}>
          <picture>
            {p.photo.avif && <source srcSet={p.photo.avif} type="image/avif" />}
            {p.photo.webp && <source srcSet={p.photo.webp} type="image/webp" />}
            <img src={p.photo.src} alt={p.photo.alt} style={s.img} loading="lazy" decoding="async"
              width={p.photo.width} height={p.photo.height} />
          </picture>
          <figcaption style={s.credit}>Photo: {p.photo.credit}</figcaption>
        </figure>
      )}

      <div style={s.body}>
        <div style={s.head}>
          <h3 id={`prov-${p.id}`} style={s.name}>{p.name}</h3>
          <span style={s.badge}>{EVIDENCE_LEVELS[p.evidence]?.short || 'Unverified'}</span>
        </div>
        <p style={s.pills}>
          <span style={{ ...s.pill, ...(seated ? s.pillGood : s.pillUnknown) }}>
            {seated ? 'Stay seated in wheelchair' : ACCESS_TYPES[p.accessType]}
          </span>
          <span style={s.pill}>{p.base}</span>
        </p>
        <p style={s.tagline}>{p.tagline || p.summary}</p>

        {confirmed ? (
          <Link to={href} style={s.btn} aria-label={`Request transport, preferring ${p.name}`}>
            Request this operator
          </Link>
        ) : (
          <Link to={href} style={{ ...s.btn, ...s.btnSecondary }} aria-label={`Send a general transport enquiry (${p.name} not yet confirmed)`}>
            Send a general enquiry
          </Link>
        )}
        <p style={s.independent}>Our Fiji booking team will confirm vehicle suitability, availability and pricing before your booking is confirmed.</p>

        <details style={s.details}>
          <summary style={s.summaryToggle}>Specs and sources</summary>
          <p style={s.li}>{p.summary}</p>
          <h4 style={s.subhead}>Accessibility features</h4>
          <ul style={s.list}>
            {p.features.map(f => (
              <li key={f.text} style={s.li}>
                {f.text} <span style={s.evidence}>({EVIDENCE_LEVELS[f.evidence]?.short})</span>
              </li>
            ))}
          </ul>
          <h4 style={s.subhead}>Service area</h4>
          <p style={s.li}>{p.regions.join(' · ')}</p>
          {p.caveats?.length > 0 && (
            <>
              <h4 style={s.subhead}>Check before travel</h4>
              <ul style={s.list}>{p.caveats.map(c => <li key={c} style={s.li}>{c}</li>)}</ul>
            </>
          )}
          <h4 style={s.subhead}>Sources</h4>
          <ul style={s.list}>
            {p.sources.map(src => (
              <li key={src.url} style={s.li}>
                <a href={src.url} target="_blank" rel="noopener noreferrer" style={s.srcLink}>
                  {src.label}<span className="sr-only"> (opens in a new tab)</span>
                </a>
                {src.accessed && <span style={s.evidence}> — checked {src.accessed}</span>}
              </li>
            ))}
          </ul>
          <p style={s.reviewed}>Listing reviewed {p.lastReviewed}</p>
        </details>
      </div>
    </article>
  )
}

// Unconfirmed leads: shown so travellers see the whole picture, but with no
// per-operator request button until accessibility is confirmed.
export function ProviderLeads() {
  if (!PROVIDER_LEADS.length) return null
  return (
    <ul style={s.leads}>
      {PROVIDER_LEADS.map(l => (
        <li key={l.id} style={s.lead}>
          <strong>{l.name}</strong> <span style={s.leadTag}>Not confirmed accessible</span>
          <p style={s.leadText}>{l.claim}</p>
          <p style={s.leadSrc}>
            Source:{' '}
            {l.sources.map((src, i) => (
              <span key={src.url}>{i > 0 && ', '}
                <a href={src.url} target="_blank" rel="noopener noreferrer" style={s.srcLink}>
                  {src.label}<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </span>
            ))}
          </p>
        </li>
      ))}
    </ul>
  )
}

const s = {
  filters: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 },
  filterLabel: { fontSize: '0.9rem', fontWeight: 700, color: '#1A1208' },
  chip: {
    minHeight: 44, padding: '8px 14px', borderRadius: 999, border: '2px solid #0D2B3E', background: '#fff',
    color: '#0D2B3E', fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer',
  },
  chipOn: { background: '#0D2B3E', color: '#FDFAF5' },
  count: { fontSize: '0.86rem', color: '#4A3F2F', margin: '0 0 10px' },
  card: {
    background: '#FFFFFF', border: '1px solid #E2D8C3', borderRadius: 14, overflow: 'hidden',
    display: 'flex', flexDirection: 'column', boxShadow: '0 2px 10px rgba(13,43,62,0.07)', minWidth: 0,
  },
  figure: { margin: 0, position: 'relative' },
  img: { display: 'block', width: '100%', height: 'auto', aspectRatio: '3 / 2', objectFit: 'cover' },
  credit: { position: 'absolute', right: 8, bottom: 6, fontSize: '0.7rem', color: '#fff', background: 'rgba(0,0,0,0.55)', padding: '2px 6px', borderRadius: 4 },
  body: { padding: '14px 16px 14px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  name: { fontFamily: "'Playfair Display', serif", fontSize: '1.12rem', lineHeight: 1.25, color: '#0D2B3E', overflowWrap: 'anywhere' },
  badge: { flexShrink: 0, fontSize: '0.72rem', fontWeight: 700, background: '#E4F1E8', color: '#1F4A33', borderRadius: 999, padding: '3px 8px', whiteSpace: 'nowrap' },
  pills: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  pill: { fontSize: '0.78rem', fontWeight: 600, color: '#3A3226', background: '#F3EEE3', borderRadius: 999, padding: '3px 10px' },
  pillGood: { background: '#0D2B3E', color: '#FDFAF5' },
  pillUnknown: { background: '#FBE9D7', color: '#6B3A10' },
  tagline: { fontSize: '0.92rem', color: '#1A1208', lineHeight: 1.5 },
  btn: {
    display: 'block', textAlign: 'center', padding: '12px 16px', minHeight: 48, background: '#B83E26',
    color: '#FDFAF5', borderRadius: 10, fontWeight: 700, fontSize: '0.98rem', marginTop: 'auto',
  },
  btnSecondary: { background: '#FFFFFF', color: '#0D2B3E', border: '2px solid #0D2B3E' },
  independent: { fontSize: '0.76rem', color: '#4A3F2F', textAlign: 'center' },
  details: { borderTop: '1px solid #EFE7D6', paddingTop: 2 },
  summaryToggle: { cursor: 'pointer', fontWeight: 700, fontSize: '0.86rem', color: '#0A3D50', minHeight: 44, display: 'flex', alignItems: 'center' },
  subhead: { fontSize: '0.76rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#5E4A30', marginTop: 8, fontFamily: "'Source Sans 3', system-ui, sans-serif" },
  list: { paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 },
  li: { fontSize: '0.86rem', color: '#1A1208', lineHeight: 1.5, overflowWrap: 'anywhere' },
  evidence: { color: '#4A3F2F', fontSize: '0.78rem' },
  srcLink: { color: '#0A3D50', textDecoration: 'underline' },
  reviewed: { fontSize: '0.76rem', color: '#4A3F2F', marginTop: 6 },
  leads: { listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: 10, padding: 0 },
  lead: { border: '1px dashed #B5A88C', borderRadius: 10, padding: '10px 12px', background: '#fff' },
  leadTag: { fontSize: '0.74rem', fontWeight: 700, color: '#6B3A10', background: '#FBE9D7', borderRadius: 999, padding: '2px 8px', marginLeft: 6 },
  leadText: { fontSize: '0.86rem', color: '#1A1208', margin: '6px 0 4px', lineHeight: 1.5 },
  leadSrc: { fontSize: '0.78rem', color: '#4A3F2F' },
}
