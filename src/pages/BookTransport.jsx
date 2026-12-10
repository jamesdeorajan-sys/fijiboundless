import { useState, useRef, useEffect } from 'react'
import { readEntry } from '../lib/attribution.js'
import TransferChoice from '../components/TransferChoice'
import { Link, useSearchParams } from 'react-router-dom'
import { useSEO } from '../hooks/useSEO.js'
import { PUBLIC_PROVIDERS, providerName } from '../data/providers.js'

const PLACES = [
  'Nadi International Airport', 'Port Denarau Marina', 'Denarau Island resorts', 'Nadi town / Martintar',
  'Wailoaloa Beach', 'Coral Coast resorts', 'Natadola', 'Pacific Harbour', 'Suva', 'Nausori Airport',
  'Lautoka cruise wharf', 'Suva cruise wharf', 'Vuda Point Marina',
]

const WHEELCHAIR = [
  ['none', 'No wheelchair'],
  ['manual_folding', 'Manual wheelchair – folding'],
  ['manual_rigid', 'Manual wheelchair – rigid frame'],
  ['power', 'Power wheelchair'],
  ['scooter', 'Mobility scooter'],
  ['other', 'Other mobility aid'],
]

const BOARDING = [
  ['none', 'No help needed'],
  ['some', 'Some help getting in and out'],
  ['full_transfer', 'Full transfer from wheelchair to seat'],
  ['stay_in_chair', 'Must stay in wheelchair (lift or ramp vehicle)'],
]

const FIELD_LABELS = {
  pickup: 'Pickup', destination: 'Destination', travel_date: 'Date', travel_time: 'Time',
  return_date: 'Return date', return_time: 'Return time', passengers: 'Passengers',
  wheelchair_type: 'Wheelchair', boarding_assistance: 'Boarding help', customer_name: 'Your name',
  whatsapp: 'WhatsApp number', email: 'Email', consent: 'Consent', preferred_provider: 'Preferred provider',
}

function fijiToday() {
  return new Date(Date.now() + 12 * 3600 * 1000).toISOString().slice(0, 10)
}

function newSessionKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

export default function BookTransport() {
  const [params] = useSearchParams()
  const initialProvider = PUBLIC_PROVIDERS.some(p => p.id === params.get('provider')) ? params.get('provider') : ''
  const from = params.get('from')
  const entry = readEntry()

  useSEO({
    title: 'Book Accessible Transport in Fiji | FijiBoundless',
    description: 'Request a wheelchair-accessible airport or resort transfer in Fiji. Tell us your journey and mobility needs once — our Fiji team confirms a suitable vehicle and price.',
  })

  const [sessionKey] = useState(newSessionKey)
  const [form, setForm] = useState({
    pickup: '', destination: '', travel_date: '', travel_time: '', trip_type: 'one_way',
    return_date: '', return_time: '', passengers: '2', wheelchair_type: '', boarding_assistance: '',
    accessibility_needs: '', preferred_provider: initialProvider, customer_name: '', whatsapp: '',
    email: '', notes: '', consent: false, hp_field: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const errorRef = useRef(null)
  const doneRef = useRef(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => { if (error && errorRef.current) errorRef.current.focus() }, [error])
  useEffect(() => {
    if (result && doneRef.current) { window.scrollTo({ top: 0, behavior: 'instant' }); doneRef.current.focus({ preventScroll: true }) }
  }, [result])

  async function submit(e) {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          passengers: Number(form.passengers),
          idempotency_key: sessionKey,
          source_path: from && from.startsWith('/') ? from : '/book-transport',
          cta: params.get('cta') || undefined,
          entry_channel: entry?.channel,
          entry_path: entry?.path,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (data.field === 'hp_field' || data.field === 'company') {
          // The hidden spam trap was filled — almost always a browser extension
          // or autofill. Clear it and let the guest send again; nothing was saved.
          setForm(f => ({ ...f, hp_field: '' }))
          setError({ message: 'Your request was not sent because a browser extension or autofill changed a hidden field. We have cleared it — please press Send again. Your details are still in the form.' })
          return
        }
        setError({ message: data.error || 'We could not save your request. Please try again.', field: data.field })
        return
      }
      setResult(data)
    } catch {
      setError({ message: 'Connection problem — your request was not sent. Check your connection and press Send again (it will not be duplicated).' })
    } finally {
      setSubmitting(false)
    }
  }

  function openWhatsApp() {
    if (!result) return
    try {
      fetch('/api/bookings/handover', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: result.reference, handover_token: result.handover_token }),
      }).catch(() => {})
    } catch { /* recording the click is best-effort; the booking is already saved */ }
  }

  if (result) {
    return (
      <div>
        <section style={s.hero}>
          <div style={s.heroInner}>
            <h1 style={s.h1} tabIndex={-1} ref={doneRef}>Request received</h1>
            <p style={s.heroSub}>Your request is saved. Nothing is booked or charged yet.</p>
          </div>
        </section>
        <div style={s.container}>
          <div style={s.doneCard} role="status">
            {result.reference ? (
              <>
                <p style={s.refLabel}>Your booking reference</p>
                <p style={s.ref}>{result.reference}</p>
              </>
            ) : (
              <p style={s.doneText}>
                <strong>We already have this request.</strong> The same journey was sent from your WhatsApp number a few
                minutes ago, so we have not created a second one. Your reference is on that earlier confirmation, and our
                team will contact you on WhatsApp or email.
              </p>
            )}
            <p style={s.doneText}>
              Our Fiji team will check which vehicle suits your mobility needs, contact the operator, and come back
              to you on WhatsApp or email with availability and a price.{result.reference ? ' Please keep this reference.' : ''}
            </p>
            {result.whatsapp_url ? (
              <>
                <a href={result.whatsapp_url} target="_blank" rel="noopener noreferrer" style={s.waBtn} onClick={openWhatsApp}>
                  Continue on WhatsApp
                </a>
                <p style={s.small}>Optional — opens WhatsApp with your request details so you can chat with our team now.</p>
              </>
            ) : (
              <p style={s.small}>Our team will message you on the WhatsApp number you gave us.</p>
            )}
          </div>
          <p style={s.backRow}>
            <Link to="/accessible-transport" style={s.link}>← Accessible transport in Fiji</Link>
            {' · '}
            <Link to="/guides/fiji-accessible-transport" style={s.link}>Transport guide</Link>
          </p>
        </div>
      </div>
    )
  }

  const today = fijiToday()
  const fieldError = name => error?.field === name
  const describedBy = name => (fieldError(name) ? 'form-error' : undefined)

  return (
    <div>
      <section style={s.hero}>
        <div style={s.heroInner}>
          <Link to="/accessible-transport" style={s.backLink}>← Accessible transport</Link>
          <h1 style={s.h1}>Request accessible transport</h1>
          <p style={s.heroSub}>
            One short form. Our Fiji team matches you with a suitable wheelchair-accessible vehicle, confirms the price
            with you, and books it. No online payment.
          </p>
          <TransferChoice />
        </div>
      </section>

      <div style={s.container}>
        <form onSubmit={submit} style={s.form} aria-describedby="form-intro">
          <p id="form-intro" style={s.intro}>Fields marked <span aria-hidden="true">*</span><span className="sr-only">with an asterisk</span> are required.</p>

          {error && (
            <div id="form-error" ref={errorRef} tabIndex={-1} role="alert" style={s.errorBox}>
              <strong>{error.field && FIELD_LABELS[error.field] ? `${FIELD_LABELS[error.field]}: ` : ''}</strong>{error.message}
            </div>
          )}

          <fieldset style={s.fieldset}>
            <legend style={s.legend}>Your journey</legend>
            <datalist id="fiji-places">{PLACES.map(p => <option key={p} value={p} />)}</datalist>
            <Field id="bk-pickup" label="Pickup *">
              <input id="bk-pickup" style={inp(fieldError('pickup'))} list="fiji-places" required maxLength={200}
                value={form.pickup} onChange={e => set('pickup', e.target.value)} aria-describedby={describedBy('pickup')}
                aria-invalid={fieldError('pickup') || undefined} placeholder="e.g. Nadi International Airport" />
            </Field>
            <Field id="bk-dest" label="Destination *">
              <input id="bk-dest" style={inp(fieldError('destination'))} list="fiji-places" required maxLength={200}
                value={form.destination} onChange={e => set('destination', e.target.value)} aria-describedby={describedBy('destination')}
                aria-invalid={fieldError('destination') || undefined} placeholder="Hotel, resort or address" />
            </Field>
            <div className="bk-row">
              <Field id="bk-date" label="Date *">
                <input id="bk-date" type="date" style={inp(fieldError('travel_date'))} required min={today}
                  value={form.travel_date} onChange={e => set('travel_date', e.target.value)}
                  aria-invalid={fieldError('travel_date') || undefined} aria-describedby={describedBy('travel_date')} />
              </Field>
              <Field id="bk-time" label="Pickup time (Fiji time) *">
                <input id="bk-time" type="time" style={inp(fieldError('travel_time'))} required
                  value={form.travel_time} onChange={e => set('travel_time', e.target.value)}
                  aria-invalid={fieldError('travel_time') || undefined} aria-describedby={describedBy('travel_time')} />
              </Field>
            </div>

            <fieldset style={s.inner}>
              <legend style={s.label}>Trip *</legend>
              <div style={s.choiceRow}>
                {[['one_way', 'One way'], ['return', 'Return']].map(([v, l]) => (
                  <label key={v} style={s.choice}>
                    <input type="radio" name="trip_type" value={v} checked={form.trip_type === v}
                      onChange={() => set('trip_type', v)} style={s.radio} /> {l}
                  </label>
                ))}
              </div>
            </fieldset>

            {form.trip_type === 'return' && (
              <div className="bk-row">
                <Field id="bk-rdate" label="Return date *">
                  <input id="bk-rdate" type="date" style={inp(fieldError('return_date'))} required min={form.travel_date || today}
                    value={form.return_date} onChange={e => set('return_date', e.target.value)}
                    aria-invalid={fieldError('return_date') || undefined} aria-describedby={describedBy('return_date')} />
                </Field>
                <Field id="bk-rtime" label="Return pickup time *">
                  <input id="bk-rtime" type="time" style={inp(fieldError('return_time'))} required
                    value={form.return_time} onChange={e => set('return_time', e.target.value)}
                    aria-invalid={fieldError('return_time') || undefined} aria-describedby={describedBy('return_time')} />
                </Field>
              </div>
            )}

            <Field id="bk-pax" label="Passengers (including wheelchair users) *">
              <select id="bk-pax" style={inp(fieldError('passengers'))} value={form.passengers} onChange={e => set('passengers', e.target.value)}>
                {Array.from({ length: 15 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </Field>
          </fieldset>

          <fieldset style={s.fieldset}>
            <legend style={s.legend}>Accessibility</legend>
            <fieldset style={s.inner} aria-invalid={fieldError('wheelchair_type') || undefined}>
              <legend style={s.label}>Wheelchair or mobility aid *</legend>
              <div style={s.choiceGrid}>
                {WHEELCHAIR.map(([v, l]) => (
                  <label key={v} style={s.choice}>
                    <input type="radio" name="wheelchair_type" value={v} required checked={form.wheelchair_type === v}
                      onChange={() => set('wheelchair_type', v)} style={s.radio} /> {l}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset style={s.inner} aria-invalid={fieldError('boarding_assistance') || undefined}>
              <legend style={s.label}>Help getting into the vehicle *</legend>
              <div style={s.choiceGrid}>
                {BOARDING.map(([v, l]) => (
                  <label key={v} style={s.choice}>
                    <input type="radio" name="boarding_assistance" value={v} required checked={form.boarding_assistance === v}
                      onChange={() => set('boarding_assistance', v)} style={s.radio} /> {l}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field id="bk-needs" label="Other accessibility needs" hint="Wheelchair weight and width help us match a vehicle lift, e.g. “Power chair, about 140 kg, 64 cm wide”.">
              <textarea id="bk-needs" style={{ ...inp(false), minHeight: 88 }} maxLength={1000}
                value={form.accessibility_needs} onChange={e => set('accessibility_needs', e.target.value)} aria-describedby="bk-needs-hint" />
            </Field>
            <Field id="bk-prov" label="Preferred provider (optional)">
              <select id="bk-prov" style={inp(fieldError('preferred_provider'))} value={form.preferred_provider} onChange={e => set('preferred_provider', e.target.value)}>
                <option value="">No preference — match me with a suitable vehicle</option>
                {PUBLIC_PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </fieldset>

          <fieldset style={s.fieldset}>
            <legend style={s.legend}>Your contact details</legend>
            <Field id="bk-name" label="Full name *">
              <input id="bk-name" style={inp(fieldError('customer_name'))} required maxLength={100} autoComplete="name"
                value={form.customer_name} onChange={e => set('customer_name', e.target.value)}
                aria-invalid={fieldError('customer_name') || undefined} aria-describedby={describedBy('customer_name')} />
            </Field>
            <Field id="bk-wa" label="WhatsApp number *" hint="Include your country code, e.g. +61 412 345 678.">
              <input id="bk-wa" type="tel" inputMode="tel" style={inp(fieldError('whatsapp'))} required autoComplete="tel"
                value={form.whatsapp} onChange={e => set('whatsapp', e.target.value)}
                aria-invalid={fieldError('whatsapp') || undefined}
                aria-describedby={['bk-wa-hint', describedBy('whatsapp')].filter(Boolean).join(' ')} />
            </Field>
            <Field id="bk-email" label="Email *">
              <input id="bk-email" type="email" style={inp(fieldError('email'))} required autoComplete="email" maxLength={254}
                value={form.email} onChange={e => set('email', e.target.value)}
                aria-invalid={fieldError('email') || undefined} aria-describedby={describedBy('email')} />
            </Field>
            <Field id="bk-notes" label="Notes (optional)" hint="Flight number, luggage, anything else we should know.">
              <textarea id="bk-notes" style={{ ...inp(false), minHeight: 72 }} maxLength={1000}
                value={form.notes} onChange={e => set('notes', e.target.value)} aria-describedby="bk-notes-hint" />
            </Field>

            {/* Spam trap for bots. Truly hidden (display:none), so browsers and
                password managers never autofill it, and named so autofill
                heuristics (name, company, address…) do not recognise it. */}
            <div hidden style={s.trap} aria-hidden="true">
              <label htmlFor="bk-hpx">Leave this empty</label>
              <input id="bk-hpx" name="fb_hpx" type="text" tabIndex={-1} autoComplete="off" data-lpignore="true" data-1p-ignore="true"
                data-form-type="other" value={form.hp_field} onChange={e => set('hp_field', e.target.value)} />
            </div>

            <label style={{ ...s.choice, alignItems: 'flex-start' }}>
              <input type="checkbox" required checked={form.consent} onChange={e => set('consent', e.target.checked)}
                style={{ ...s.radio, marginTop: 3 }} aria-invalid={fieldError('consent') || undefined} />
              <span>
                I agree that FijiBoundless may store these details and share the journey and accessibility details with
                transport operators to arrange this trip. *
              </span>
            </label>
            <p style={s.small} id="privacy-note">
              FijiBoundless is an independent booking and enquiry service. Listed transport providers are independent businesses; no affiliation or guaranteed fulfilment is implied. A preferred provider is a request only — our team confirms the operator's acceptance and vehicle suitability before any booking is confirmed. Your details are only used to arrange this trip. Our team shares your journey and mobility needs with the
              operator it contacts, never your email. To have your details deleted, <Link to="/contact" style={s.link}>contact us</Link> with
              your booking reference.
            </p>
          </fieldset>

          <div style={s.submitRow}>
            <button type="submit" style={{ ...s.submit, opacity: submitting ? 0.7 : 1 }} disabled={submitting} aria-busy={submitting}>
              {submitting ? 'Saving your request…' : 'Send request'}
            </button>
            <p style={s.small}>
              This is a request, not a confirmed booking. We do not show prices or availability until a suitable vehicle
              is confirmed with the operator.
              {form.preferred_provider && <> You asked for <strong>{providerName(form.preferred_provider)}</strong>; we will check them first.</>}
            </p>
          </div>
        </form>
      </div>
    </div>
  )
}

function Field({ id, label, hint, children }) {
  return (
    <div style={s.field}>
      <label htmlFor={id} style={s.label}>{label}</label>
      {hint && <span id={`${id}-hint`} style={s.hint}>{hint}</span>}
      {children}
    </div>
  )
}

const inp = invalid => ({
  width: '100%', minHeight: 48, padding: '10px 12px', fontSize: '1rem', fontFamily: 'inherit',
  border: `2px solid ${invalid ? '#B71C1C' : '#D4C9B0'}`, borderRadius: 8, background: '#fff', color: '#1A1208',
})

const s = {
  hero: { background: 'linear-gradient(135deg, #0D2B3E 0%, #0A3D50 60%, #0D4A3A 100%)', padding: '40px 20px 36px' },
  heroInner: { maxWidth: 720, margin: '0 auto' },
  backLink: { display: 'inline-block', color: '#A8D5BA', fontSize: '0.88rem', fontWeight: 600, marginBottom: 14 },
  h1: { fontFamily: "'Playfair Display', serif", fontSize: 'clamp(1.7rem, 5vw, 2.4rem)', fontWeight: 900, color: '#FDFAF5', lineHeight: 1.15, outline: 'none' },
  heroSub: { color: '#D8E8DE', fontSize: '1rem', lineHeight: 1.6, marginTop: 10, maxWidth: 600 },
  container: { maxWidth: 720, margin: '0 auto', padding: '28px 16px 72px' },
  form: { display: 'flex', flexDirection: 'column', gap: 22 },
  intro: { fontSize: '0.88rem', color: '#4A3F2F' },
  errorBox: { background: '#FDECEA', border: '2px solid #B71C1C', color: '#7F1212', borderRadius: 10, padding: '12px 14px', fontSize: '0.95rem', outline: 'none' },
  fieldset: { border: '1px solid #D4C9B0', borderRadius: 12, padding: '18px 16px 20px', display: 'flex', flexDirection: 'column', gap: 16, background: '#FDFAF5' },
  inner: { border: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  legend: { fontFamily: "'Playfair Display', serif", fontSize: '1.2rem', color: '#0D2B3E', padding: '0 6px' },
  field: { display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 },
  label: { fontSize: '0.95rem', fontWeight: 700, color: '#1A1208' },
  hint: { fontSize: '0.84rem', color: '#4A3F2F' },
  choiceRow: { display: 'flex', flexWrap: 'wrap', gap: 10 },
  choiceGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 8 },
  choice: {
    display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, padding: '10px 12px', border: '1px solid #D4C9B0',
    borderRadius: 8, background: '#fff', fontSize: '0.95rem', color: '#1A1208', cursor: 'pointer',
  },
  radio: { width: 22, height: 22, flexShrink: 0, accentColor: '#0D2B3E' },
  trap: { display: 'none' },
  submitRow: { display: 'flex', flexDirection: 'column', gap: 10 },
  submit: {
    minHeight: 54, padding: '14px 24px', background: '#B83E26', color: '#FDFAF5', border: 'none', borderRadius: 10,
    fontSize: '1.05rem', fontWeight: 700,
  },
  small: { fontSize: '0.85rem', color: '#4A3F2F', lineHeight: 1.55 },
  doneCard: { background: '#FDFAF5', border: '1px solid #D4C9B0', borderRadius: 14, padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 12 },
  refLabel: { fontSize: '0.85rem', color: '#4A3F2F', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' },
  ref: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '1.6rem', fontWeight: 700, color: '#0D2B3E', letterSpacing: '0.04em' },
  doneText: { fontSize: '1rem', color: '#1A1208', lineHeight: 1.65 },
  waBtn: {
    display: 'block', textAlign: 'center', minHeight: 52, padding: '14px 20px', background: '#1B7F4B', color: '#FFFFFF',
    borderRadius: 10, fontWeight: 700, fontSize: '1.05rem',
  },
  backRow: { marginTop: 20, fontSize: '0.92rem' },
  link: { color: '#0A3D50', textDecoration: 'underline' },
}
