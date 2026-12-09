import { Link } from 'react-router-dom'
import { PUBLIC_PROVIDERS, EVIDENCE_LEVELS } from '../data/providers.js'

// Accessible transport provider listings. Facts are shown with their
// evidence level; photos only appear once we hold the provider's permission.
export default function ProviderCards({ compact = false, from = '/accessible-transport' }) {
  return (
    <div style={s.grid}>
      {PUBLIC_PROVIDERS.map(p => <ProviderCard key={p.id} p={p} compact={compact} from={from} />)}
    </div>
  )
}

function ProviderCard({ p, compact, from }) {
  const href = `/book-transport?provider=${encodeURIComponent(p.id)}&from=${encodeURIComponent(from)}`
  const features = compact ? p.features.slice(0, 3) : p.features
  return (
    <article style={s.card} aria-labelledby={`prov-${p.id}`}>
      {p.photo ? (
        <figure style={s.figure}>
          <img src={p.photo.src} alt={p.photo.alt} style={s.img} loading="lazy" width="640" height="360" />
          <figcaption style={s.credit}>Photo: {p.photo.credit}</figcaption>
        </figure>
      ) : (
        <div style={s.photoPending} role="img" aria-label={`Photo of ${p.name} vehicle not yet available`}>
          <span style={s.photoIcon} aria-hidden="true">🚐</span>
          <span style={s.photoText}>Vehicle photo pending provider permission</span>
        </div>
      )}

      <div style={s.body}>
        <h3 id={`prov-${p.id}`} style={s.name}>{p.name}</h3>
        <p style={s.badgeRow}>
          <span style={s.badge}>{EVIDENCE_LEVELS[p.evidence]?.label || 'Unverified'}</span>
          <span style={s.base}>Based in {p.base}</span>
        </p>
        <p style={s.summary}>{p.summary}</p>

        <h4 style={s.subhead}>Accessibility features</h4>
        <ul style={s.list}>
          {features.map(f => (
            <li key={f.text} style={s.li}>
              {f.text} <span style={s.evidence}>({EVIDENCE_LEVELS[f.evidence]?.short})</span>
            </li>
          ))}
        </ul>

        {!compact && (
          <>
            <h4 style={s.subhead}>Service areas</h4>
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
                  <a href={src.url} target="_blank" rel="noopener noreferrer" style={s.srcLink}>{src.label}</a>
                </li>
              ))}
            </ul>
            <p style={s.reviewed}>Listing reviewed {p.lastReviewed}</p>
          </>
        )}

        <p style={s.independent}>
          Independent operator. FijiBoundless has no commercial agreement with this provider; our team contacts
          them for you and confirms suitability and price.
        </p>
        <Link to={href} style={s.btn} aria-label={`Request transport with ${p.name}`}>
          Request this provider
        </Link>
      </div>
    </article>
  )
}

const s = {
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 },
  card: {
    background: '#FDFAF5', border: '1px solid #D4C9B0', borderRadius: 14, overflow: 'hidden',
    display: 'flex', flexDirection: 'column', boxShadow: '0 1px 4px rgba(13,43,62,0.08)',
  },
  figure: { margin: 0 },
  img: { width: '100%', aspectRatio: '16 / 9', objectFit: 'cover' },
  credit: { fontSize: '0.72rem', color: '#7A6E60', padding: '4px 12px' },
  photoPending: {
    aspectRatio: '16 / 9', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    gap: 8, background: 'linear-gradient(135deg, #0D2B3E 0%, #0A3D50 60%, #0D4A3A 100%)', color: '#A8D5BA',
  },
  photoIcon: { fontSize: '2.4rem' },
  photoText: { fontSize: '0.82rem', fontWeight: 600 },
  body: { padding: '18px 20px 20px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 },
  name: { fontFamily: "'Playfair Display', serif", fontSize: '1.2rem', color: '#0D2B3E' },
  badgeRow: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  badge: { fontSize: '0.74rem', fontWeight: 700, background: '#A8D5BA', color: '#0D2B3E', borderRadius: 999, padding: '3px 10px' },
  base: { fontSize: '0.82rem', color: '#4A3F2F' },
  summary: { fontSize: '0.9rem', color: '#1A1208', lineHeight: 1.6 },
  subhead: { fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#5E4A30', marginTop: 6, fontFamily: "'Source Sans 3', system-ui, sans-serif" },
  list: { paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 },
  li: { fontSize: '0.88rem', color: '#1A1208', lineHeight: 1.5 },
  evidence: { color: '#7A6E60', fontSize: '0.78rem' },
  regions: { fontSize: '0.88rem', color: '#4A3F2F' },
  srcLink: { color: '#0A3D50', textDecoration: 'underline' },
  reviewed: { fontSize: '0.76rem', color: '#7A6E60' },
  independent: { fontSize: '0.8rem', color: '#4A3F2F', background: '#F5EDD6', borderRadius: 8, padding: '8px 10px', marginTop: 'auto' },
  btn: {
    display: 'block', textAlign: 'center', padding: '12px 18px', minHeight: 44, background: '#B83E26',
    color: '#FDFAF5', borderRadius: 8, fontWeight: 700, fontSize: '0.95rem',
  },
}
