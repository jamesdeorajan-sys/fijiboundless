import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PUBLIC_PROVIDERS, PROVIDER_LEADS, EVIDENCE_LEVELS, ACCESS_TYPES, REGIONS } from '../data/providers.js'

// Accessible transport provider directory. Every fact shows its evidence
// level; photos appear only once the provider's permission is recorded.
// `filters` adds region / accessibility-type filters (full directory page).
export default function ProviderCards({ compact = false, from = '/accessible-transport', filters = false }) {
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
      <div style={s.grid}>
        {list.map(p => <ProviderCard key={p.id} p={p} compact={compact} from={from} />)}
      </div>
      {filters && list.length === 0 && (
        <p style={s.count}>No listed operator matches. Send a general request and our team will look wider.</p>
      )}
    </div>
  )
}

function ProviderCard({ p, compact, from }) {
  const href = `/book-transport?provider=${encodeURIComponent(p.id)}&from=${encodeURIComponent(from)}`
  return (
    <article style={s.card} aria-labelledby={`prov-${p.id}`}>
      {p.photo ? (
        <figure style={s.figure}>
          <img src={p.photo.src} alt={p.photo.alt} style={s.img} loading="lazy" decoding="async"
            width={p.photo.width || 640} height={p.photo.height || 360} />
          <figcaption style={s.credit}>Photo: {p.photo.credit}</figcaption>
        </figure>
      ) : (
        <div style={s.photoPending}>
          <span aria-hidden="true" style={s.photoIcon}>🚐</span>
          <span>Vehicle photo pending operator permission</span>
        </div>
      )}

      <div style={s.body}>
        <h3 id={`prov-${p.id}`} style={s.name}>{p.name}</h3>
        <p style={s.badgeRow}>
          <span style={s.badge}>{EVIDENCE_LEVELS[p.evidence]?.label || 'Unverified'}</span>
          <span style={s.base}>{p.base}</span>
        </p>
        <p style={s.access}>
          <strong>Accessibility: </strong>
          <span>{ACCESS_TYPES[p.accessType]}</span>
        </p>
        <p style={s.summary}>{p.summary}</p>

        <details style={s.details}>
          <summary style={s.summaryToggle}>Details, limits and sources</summary>
          <h4 style={s.subhead}>Accessibility features</h4>
          <ul style={s.list}>
            {p.features.map(f => (
              <li key={f.text} style={s.li}>
                {f.text} <span style={s.evidence}>({EVIDENCE_LEVELS[f.evidence]?.short})</span>
              </li>
            ))}
          </ul>
          <h4 style={s.subhead}>Service area</h4>
          <p style={s.regions}>{p.regions.join(' · ')}</p>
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

        {!compact && (
          <p style={s.independent}>
            Independent operator — no commercial agreement with FijiBoundless. Our team contacts them for you and
            confirms suitability, availability and price.
          </p>
        )}
        <Link to={href} style={s.btn} aria-label={`Request transport, preferring ${p.name}`}>
          Request this operator
        </Link>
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
  // min(100%, 300px) keeps one full-width column on 320–480px phones.
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 18 },
  filters: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 },
  filterLabel: { fontSize: '0.9rem', fontWeight: 700, color: '#1A1208' },
  chip: {
    minHeight: 44, padding: '8px 14px', borderRadius: 999, border: '2px solid #0D2B3E', background: '#fff',
    color: '#0D2B3E', fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer',
  },
  chipOn: { background: '#0D2B3E', color: '#FDFAF5' },
  count: { fontSize: '0.88rem', color: '#4A3F2F', margin: '0 0 14px' },
  card: {
    background: '#FDFAF5', border: '1px solid #D4C9B0', borderRadius: 14, overflow: 'hidden',
    display: 'flex', flexDirection: 'column', boxShadow: '0 1px 4px rgba(13,43,62,0.08)', minWidth: 0,
  },
  figure: { margin: 0 },
  img: { width: '100%', height: 'auto', aspectRatio: '16 / 9', objectFit: 'cover' },
  credit: { fontSize: '0.75rem', color: '#4A3F2F', padding: '4px 12px' },
  photoPending: {
    display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', minHeight: 48,
    background: '#EEF3F0', color: '#2F4A3D', fontSize: '0.82rem', fontWeight: 600, borderBottom: '1px solid #D4C9B0',
  },
  photoIcon: { fontSize: '1.3rem' },
  body: { padding: '16px 18px 18px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 },
  name: { fontFamily: "'Playfair Display', serif", fontSize: '1.2rem', color: '#0D2B3E', overflowWrap: 'anywhere' },
  badgeRow: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  badge: { fontSize: '0.76rem', fontWeight: 700, background: '#A8D5BA', color: '#0D2B3E', borderRadius: 999, padding: '3px 10px' },
  base: { fontSize: '0.84rem', color: '#4A3F2F' },
  access: { fontSize: '0.9rem', color: '#1A1208', background: '#F5EDD6', borderRadius: 8, padding: '6px 10px' },
  summary: { fontSize: '0.92rem', color: '#1A1208', lineHeight: 1.6 },
  details: { borderTop: '1px solid #EDE5D0', paddingTop: 6 },
  summaryToggle: { cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem', color: '#0A3D50', minHeight: 44, display: 'flex', alignItems: 'center' },
  subhead: { fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#5E4A30', marginTop: 8, fontFamily: "'Source Sans 3', system-ui, sans-serif" },
  list: { paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 },
  li: { fontSize: '0.88rem', color: '#1A1208', lineHeight: 1.5, overflowWrap: 'anywhere' },
  evidence: { color: '#4A3F2F', fontSize: '0.8rem' },
  regions: { fontSize: '0.88rem', color: '#4A3F2F' },
  srcLink: { color: '#0A3D50', textDecoration: 'underline' },
  reviewed: { fontSize: '0.78rem', color: '#4A3F2F', marginTop: 6 },
  independent: { fontSize: '0.82rem', color: '#4A3F2F', background: '#F5EDD6', borderRadius: 8, padding: '8px 10px', marginTop: 'auto' },
  btn: {
    display: 'block', textAlign: 'center', padding: '12px 18px', minHeight: 48, background: '#B83E26',
    color: '#FDFAF5', borderRadius: 8, fontWeight: 700, fontSize: '0.98rem', marginTop: 4,
  },
  leads: { listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10, padding: 0 },
  lead: { border: '1px dashed #B5A88C', borderRadius: 10, padding: '12px 14px', background: '#fff' },
  leadTag: { fontSize: '0.76rem', fontWeight: 700, color: '#6B3A10', background: '#FBE9D7', borderRadius: 999, padding: '2px 8px', marginLeft: 6 },
  leadText: { fontSize: '0.88rem', color: '#1A1208', margin: '6px 0 4px', lineHeight: 1.5 },
  leadSrc: { fontSize: '0.8rem', color: '#4A3F2F' },
}
