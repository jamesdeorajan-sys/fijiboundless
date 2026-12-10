import { useState, useEffect, useCallback } from 'react'
import { PROVIDERS } from '../../data/providers.js'

// Central booking administration, mounted inside the existing password-gated
// Admin panel. Every call sends the same X-Admin-Password header the rest of
// the admin panel uses; booking API responses are never cached.

const STATUSES = [
  ['new', 'New request'], ['acknowledged', 'Acknowledged'], ['provider_contacted', 'Provider contacted'],
  ['quote_supplied', 'Quote supplied'], ['confirmed', 'Confirmed'], ['completed', 'Completed'],
  ['paid', 'Paid'], ['cancelled', 'Cancelled'],
]
const STATUS_LABEL = Object.fromEntries(STATUSES)
const CANCEL_REASONS = [
  ['customer_cancelled', 'Customer cancelled'], ['no_suitable_vehicle', 'No suitable vehicle (unmet demand)'],
  ['no_provider_response', 'No provider response (unmet demand)'], ['price_declined', 'Customer declined price'],
  ['duplicate', 'Duplicate request'], ['test', 'Test booking'], ['other', 'Other'],
]
const MOBILITY = {
  none: 'No wheelchair', manual_folding: 'Manual (folding)', manual_rigid: 'Manual (rigid)',
  power: 'Power wheelchair', scooter: 'Mobility scooter', other: 'Other aid',
}
const BOARDING = {
  none: 'No help', some: 'Some help', full_transfer: 'Full transfer', stay_in_chair: 'Stays in chair (lift)',
}
const STATUS_COLOURS = {
  new: '#B83E26', acknowledged: '#8C7355', provider_contacted: '#0A3D50', quote_supplied: '#5B4B8A',
  confirmed: '#1B7F4B', completed: '#2E6B3F', paid: '#0D2B3E', cancelled: '#7A6E60',
}

const providerOptions = PROVIDERS.map(p => p.id)

export default function BookingAdmin({ password }) {
  const api = useCallback(async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(path, {
      method,
      headers: { 'X-Admin-Password': password, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok && res.status !== 503) throw new Error(data.error || `Request failed (${res.status})`)
    return data
  }, [password])

  const [refreshKey, setRefreshKey] = useState(0)
  const refresh = () => setRefreshKey(k => k + 1)

  return (
    <>
      <BookingHealthPanel api={api} refreshKey={refreshKey} />
      <BookingStatsPanel api={api} refreshKey={refreshKey} />
      <BookingQueuePanel api={api} refreshKey={refreshKey} onChanged={refresh} />
      <ProviderEvidencePanel api={api} />
    </>
  )
}

function Panel({ title, children, actions }) {
  return (
    <section style={s.panel}>
      <div style={s.panelHead}>
        <h2 style={s.panelTitle}>{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

// ── Health ───────────────────────────────────────────────────────────────────
function BookingHealthPanel({ api, refreshKey }) {
  const [health, setHealth] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    api('/api/admin/bookings/health').then(setHealth).catch(e => setError(e.message))
  }, [api, refreshKey])

  return (
    <Panel title="Booking system health">
      {error && <p style={s.error} role="alert">⚠ {error}</p>}
      {health && (
        <>
          <p style={{ ...s.muted, marginBottom: 10 }}>
            Environment: <strong>{health.environment}</strong> · Open requests: <strong>{health.open_requests}</strong> ·
            Last request: <strong>{health.last_request_at ? `${health.last_request_at} UTC` : 'none yet'}</strong>
          </p>
          <ul style={s.healthList}>
            {health.checks.map(c => (
              <li key={c.check} style={s.healthItem}>
                <span aria-hidden="true">{c.ok ? '✅' : '⚠️'}</span>
                <span><strong>{c.ok ? 'OK' : 'Attention'}:</strong> {c.detail}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}

// ── Totals ───────────────────────────────────────────────────────────────────
function BookingStatsPanel({ api, refreshKey }) {
  const [stats, setStats] = useState(null)
  const [error, setError] = useState(null)
  const [view, setView] = useState('daily')
  useEffect(() => {
    api('/api/admin/bookings/stats').then(setStats).catch(e => setError(e.message))
  }, [api, refreshKey])

  const t = stats?.totals
  const rows = stats ? (view === 'daily' ? stats.daily : stats.monthly) : []

  return (
    <Panel title="Bookings: totals, conversion, revenue, unmet demand">
      {error && <p style={s.error} role="alert">⚠ {error}</p>}
      {t && (
        <>
          <div style={s.tiles}>
            <Tile n={t.requests} label="Requests (excl. tests/duplicates)" />
            <Tile n={t.confirmed} label="Confirmed or later" />
            <Tile n={`${t.conversion_percent}%`} label="Conversion" />
            <Tile n={`FJ$${fmt(t.revenue_fjd)}`} label="Platform revenue (paid)" />
            <Tile n={`FJ$${fmt(t.confirmed_fares_fjd)}`} label="Approved fares (confirmed+)" />
            <Tile n={t.unmet_demand} label="Unmet demand" />
            <Tile n={t.stale_new} label="New > 48 h, not actioned" warn={t.stale_new > 0} />
            <Tile n={t.whatsapp_opened} label="Opened WhatsApp" />
            <Tile n={t.avg_hours_to_first_action == null ? '—' : `${t.avg_hours_to_first_action} h`} label={`Avg time to first action (${t.actioned_requests} requests)`} />
          </div>

          <div role="group" aria-label="Period" style={s.tabs}>
            {[['daily', 'Daily (31 days)'], ['monthly', 'Monthly (12 months)']].map(([v, l]) => (
              <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v}
                style={{ ...s.tab, ...(view === v ? s.tabOn : {}) }}>{l}</button>
            ))}
          </div>

          {rows.length === 0 ? <p style={s.muted}>No requests in this period yet.</p> : (
            <div style={s.tableWrap} tabIndex={0} role="region" aria-label={`${view === 'daily' ? 'Daily' : 'Monthly'} totals table (scrolls sideways)`}>
              <table style={s.table}>
                <caption className="sr-only">{view === 'daily' ? 'Daily' : 'Monthly'} booking totals, Fiji time</caption>
                <thead><tr>
                  {['Period', 'Requests', 'Confirmed+', 'Conversion', 'Unmet', 'Revenue FJ$'].map(h => <th key={h} scope="col" style={s.th}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.period}>
                      <th scope="row" style={s.td}>{r.period}</th>
                      <td style={s.td}>{r.requests}</td>
                      <td style={s.td}>{r.confirmed}</td>
                      <td style={s.td}>{r.conversion}%</td>
                      <td style={s.td}>{r.unmet_demand}</td>
                      <td style={s.td}>{fmt(r.revenue_fjd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {stats.by_source?.length > 0 && (
            <>
              <h3 style={s.h3}>Bookings by source</h3>
              <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Bookings by source table">
                <table style={s.table}>
                  <thead><tr><th style={s.th}>Booking page</th><th style={s.th}>First arrived from</th><th style={s.th}>Requests</th><th style={s.th}>Confirmed</th><th style={s.th}>Conversion</th><th style={s.th}>Paid</th><th style={s.th}>Revenue (FJD)</th></tr></thead>
                  <tbody>
                    {stats.by_source.map(r => (
                      <tr key={`${r.page}|${r.channel}`}>
                        <td style={s.td}>{r.page}</td><td style={s.td}>{r.channel}</td><td style={s.td}>{r.requests}</td>
                        <td style={s.td}>{r.confirmed}</td><td style={s.td}>{r.conversion}%</td><td style={s.td}>{r.paid}</td><td style={s.td}>{r.revenue_fjd}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {stats.by_placement?.length > 0 && (
                <p style={s.muted}>By button position: {stats.by_placement.map(p => `${p.placement}: ${p.requests} requests, ${p.confirmed} confirmed`).join(' · ')}</p>
              )}
            </>
          )}

          {stats.top_routes.length > 0 && (
            <>
              <h3 style={s.h3}>Most requested routes</h3>
              <ul style={s.plainList}>
                {stats.top_routes.map(r => (
                  <li key={`${r.pickup}-${r.destination}`}>{r.pickup} → {r.destination}: <strong>{r.n}</strong>{r.unmet ? ` (${r.unmet} unmet)` : ''}</li>
                ))}
              </ul>
            </>
          )}
          {stats.by_mobility.length > 0 && (
            <>
              <h3 style={s.h3}>Requests by mobility aid</h3>
              <p style={s.muted}>{stats.by_mobility.map(m => `${MOBILITY[m.wheelchair_type] || m.wheelchair_type}: ${m.n}`).join(' · ')}</p>
            </>
          )}
          <p style={{ ...s.muted, marginTop: 10 }}>Days and months are in {stats.timezone}. {stats.notes}</p>
        </>
      )}
    </Panel>
  )
}

function Tile({ n, label, warn }) {
  return (
    <div style={{ ...s.tile, ...(warn ? { borderColor: '#B83E26' } : {}) }}>
      <span style={s.tileN}>{n}</span>
      <span style={s.tileL}>{label}</span>
    </div>
  )
}

const fmt = n => Number(n || 0).toLocaleString('en-FJ', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

// ── Queue ────────────────────────────────────────────────────────────────────
function BookingQueuePanel({ api, refreshKey, onChanged }) {
  const [filter, setFilter] = useState('open')
  const [q, setQ] = useState('')
  const [list, setList] = useState(null)
  const [error, setError] = useState(null)
  const [opsName, setOpsName] = useState('')

  const load = useCallback(() => {
    const p = new URLSearchParams({ limit: '100' })
    if (filter !== 'all') p.set('status', filter)
    if (q.trim()) p.set('q', q.trim())
    setError(null)
    api(`/api/admin/bookings?${p}`).then(d => setList(d.bookings)).catch(e => setError(e.message))
  }, [api, filter, q])

  useEffect(() => { load() }, [load, refreshKey])

  return (
    <Panel title="Booking queue" actions={<button type="button" style={s.smallBtn} onClick={load}>Refresh</button>}>
      <div style={s.filterRow}>
        <label style={s.label} htmlFor="bq-filter">Show</label>
        <select id="bq-filter" style={s.input} value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="open">Open (not completed, paid or cancelled)</option>
          <option value="all">All</option>
          {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <label style={s.label} htmlFor="bq-q">Search</label>
        <input id="bq-q" style={s.input} placeholder="Reference, name, phone or email" value={q}
          onChange={e => setQ(e.target.value)} />
        <label style={s.label} htmlFor="bq-ops">Your name (recorded on changes)</label>
        <input id="bq-ops" style={s.input} value={opsName} onChange={e => setOpsName(e.target.value)} maxLength={60} />
      </div>

      <datalist id="provider-ids">{providerOptions.map(p => <option key={p} value={p} />)}</datalist>
      {error && <p style={s.error} role="alert">⚠ {error}</p>}
      {list && list.length === 0 && <p style={s.muted}>No bookings match.</p>}
      <div style={s.queue}>
        {list?.map(b => <BookingCard key={b.reference} b={b} api={api} opsName={opsName} onSaved={onChanged} />)}
      </div>
    </Panel>
  )
}

function BookingCard({ b, api, opsName, onSaved }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(() => editable(b))
  const [msg, setMsg] = useState(null)
  const [saving, setSaving] = useState(false)
  const [events, setEvents] = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  useEffect(() => { setForm(editable(b)) }, [b])
  // Checks belong to one operator: changing the operator clears them (they
  // return only if the original operator is put back) and asks for the fare
  // to be reconfirmed.
  const setProvider = v => setForm(f => {
    const original = editable(b)
    const same = v.trim() === original.assigned_provider
    return {
      ...f,
      assigned_provider: v,
      operator_accepted: same ? original.operator_accepted : false,
      suitability_checked: same ? original.suitability_checked : false,
      fare_reconfirmed: false,
    }
  })
  const providerChanged = form.assigned_provider.trim() !== (b.assigned_provider || '')
  const needsFareReconfirm = providerChanged && Boolean(b.assigned_provider) && form.assigned_provider.trim() !== ''
    && b.approved_fare_fjd != null && String(form.approved_fare_fjd) === String(b.approved_fare_fjd)
  const noOperator = form.assigned_provider.trim() === ''

  async function save(e) {
    e.preventDefault()
    setSaving(true); setMsg(null)
    try {
      await api('/api/admin/bookings', {
        method: 'POST',
        body: {
          reference: b.reference,
          expected_version: b.version,
          status: form.status,
          cancel_reason: form.status === 'cancelled' ? form.cancel_reason || null : null,
          assigned_provider: form.assigned_provider.trim(),
          approved_fare_fjd: form.approved_fare_fjd === '' ? null : form.approved_fare_fjd,
          platform_revenue_fjd: form.platform_revenue_fjd === '' ? null : form.platform_revenue_fjd,
          ops_notes: form.ops_notes,
          operator_accepted: form.operator_accepted,
          suitability_checked: form.suitability_checked,
          checks_for_provider: form.assigned_provider.trim() || null,
          fare_reconfirmed: needsFareReconfirm ? form.fare_reconfirmed : undefined,
          changed_by: opsName || undefined,
        },
      })
      setMsg({ ok: true, text: 'Saved.' })
      setEvents(null)
      onSaved()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setSaving(false)
    }
  }

  const [eraseText, setEraseText] = useState('')
  async function erase() {
    setMsg(null)
    try {
      await api('/api/admin/bookings/erase', { method: 'POST', body: { reference: b.reference, confirm: eraseText, changed_by: opsName || undefined } })
      setMsg({ ok: true, text: 'Personal details erased.' })
      setEraseText('')
      onSaved()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  async function loadEvents() {
    try {
      const d = await api(`/api/admin/bookings?reference=${encodeURIComponent(b.reference)}&events=1`)
      setEvents(d.events)
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  const id = b.reference
  return (
    <article style={s.card} aria-labelledby={`bk-${id}`}>
      <div style={s.cardHead}>
        <h3 id={`bk-${id}`} style={s.ref}>{b.reference}</h3>
        <span style={{ ...s.status, background: STATUS_COLOURS[b.status] }}>{STATUS_LABEL[b.status]}</span>
      </div>
      <p style={s.route}><strong>{b.pickup}</strong> → <strong>{b.destination}</strong></p>
      <p style={s.meta}>
        {b.travel_date} {b.travel_time} · {b.trip_type === 'return' ? `Return ${b.return_date} ${b.return_time}` : 'One way'} ·
        {' '}{b.passengers} pax · {MOBILITY[b.wheelchair_type]} · {BOARDING[b.boarding_assistance]}
      </p>
      {b.accessibility_needs && <p style={s.meta}><strong>Needs:</strong> {b.accessibility_needs}</p>}
      <p style={s.meta}>
        <strong>{b.customer_name}</strong> ·{' '}
        <a style={s.link} href={`https://wa.me/${b.whatsapp}`} target="_blank" rel="noopener noreferrer">WhatsApp +{b.whatsapp}</a> ·{' '}
        <a style={s.link} href={`mailto:${b.email}?subject=${encodeURIComponent(`Your FijiBoundless transport request ${b.reference}`)}`}>{b.email}</a>
      </p>
      {b.notes && <p style={s.meta}><strong>Customer notes:</strong> {b.notes}</p>}
      <p style={s.small}>
        Received {b.created_at} UTC
        {b.preferred_provider && <> · Prefers <strong>{PROVIDERS.find(p => p.id === b.preferred_provider)?.name || b.preferred_provider}</strong></>}
        {b.source_path && <> · From {b.source_path}</>}
        {b.whatsapp_opened_at ? ' · Opened WhatsApp' : ' · Did not open WhatsApp'}
        {b.assigned_provider && <> · Assigned: <strong>{b.assigned_provider}</strong></>}
        {b.approved_fare_fjd != null && <> · Fare FJ${fmt(b.approved_fare_fjd)}</>}
        {b.platform_revenue_fjd != null && <> · Revenue FJ${fmt(b.platform_revenue_fjd)}</>}
        {b.cancel_reason && <> · Cancelled: {b.cancel_reason.replace(/_/g, ' ')}</>}
        {b.operator_accepted ? ' · Operator accepted' : ''}
        {b.suitability_checked ? ' · Suitability checked' : ''}
        {b.paid_at && <> · Paid {b.paid_at} UTC</>}
      </p>

      {b.erased_at ? (
        <p style={s.small}>Personal details erased {b.erased_at} UTC. Kept for anonymous totals only.</p>
      ) : (
      <button type="button" style={s.smallBtn} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {open ? 'Close' : 'Update'}
      </button>
      )}

      {open && (
        <form onSubmit={save} style={s.editForm}>
          <div className="grid-responsive-2col">
            <div style={s.field}>
              <label style={s.label} htmlFor={`st-${id}`}>Status</label>
              <select id={`st-${id}`} style={s.input} value={form.status} onChange={e => set('status', e.target.value)}>
                {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            {form.status === 'cancelled' && (
              <div style={s.field}>
                <label style={s.label} htmlFor={`cr-${id}`}>Cancellation reason</label>
                <select id={`cr-${id}`} style={s.input} value={form.cancel_reason} onChange={e => set('cancel_reason', e.target.value)}>
                  <option value="">Choose…</option>
                  {CANCEL_REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            )}
            <div style={s.field}>
              <label style={s.label} htmlFor={`ap-${id}`}>Assigned provider</label>
              <input id={`ap-${id}`} style={s.input} list="provider-ids" value={form.assigned_provider}
                onChange={e => setProvider(e.target.value)} maxLength={100} />
            </div>
            <div style={s.field}>
              <label style={s.label} htmlFor={`af-${id}`}>Approved fare (FJ$)</label>
              <input id={`af-${id}`} style={s.input} type="number" min="0" step="0.01" inputMode="decimal"
                value={form.approved_fare_fjd} onChange={e => set('approved_fare_fjd', e.target.value)} />
            </div>
            <div style={s.field}>
              <label style={s.label} htmlFor={`pr-${id}`}>Actual platform revenue (FJ$)</label>
              <input id={`pr-${id}`} style={s.input} type="number" min="0" step="0.01" inputMode="decimal"
                value={form.platform_revenue_fjd} onChange={e => set('platform_revenue_fjd', e.target.value)} />
            </div>
          </div>
          <fieldset style={s.checks}>
            <legend style={s.label}>Before confirming (required)</legend>
            <label style={s.checkRow}>
              <input type="checkbox" checked={form.operator_accepted} onChange={e => set('operator_accepted', e.target.checked)}
                disabled={noOperator || ['confirmed', 'completed', 'paid'].includes(b.status)} style={s.checkbox} />
              Operator accepted this booking (not just the customer's preference)
            </label>
            <label style={s.checkRow}>
              <input type="checkbox" checked={form.suitability_checked} onChange={e => set('suitability_checked', e.target.checked)}
                disabled={noOperator || ['confirmed', 'completed', 'paid'].includes(b.status)} style={s.checkbox} />
              Vehicle suitability checked (chair weight and width against the lift or ramp)
            </label>
            {needsFareReconfirm && (
              <label style={s.checkRow}>
                <input type="checkbox" checked={form.fare_reconfirmed} onChange={e => set('fare_reconfirmed', e.target.checked)}
                  style={s.checkbox} />
                Fare reconfirmed with the new operator (or enter the new fare above)
              </label>
            )}
            {providerChanged && !noOperator && b.assigned_provider && (
              <p style={s.small} role="note">Operator changed: the previous operator's acceptance and suitability checks no longer apply. Record them again for the new operator.</p>
            )}
            {noOperator && <p style={s.small}>Assign the operator first, then record their acceptance and the suitability check.</p>}
            {['confirmed', 'completed', 'paid'].includes(b.status) && (
              <p style={s.small}>Operator, fare and checks are locked after confirmation. Cancel the booking to change them.</p>
            )}
          </fieldset>
          <div style={s.field}>
            <label style={s.label} htmlFor={`on-${id}`}>Operational notes</label>
            <textarea id={`on-${id}`} style={{ ...s.input, minHeight: 70 }} maxLength={4000}
              value={form.ops_notes} onChange={e => set('ops_notes', e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="submit" style={s.saveBtn} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
            <button type="button" style={s.smallBtn} onClick={loadEvents}>Show history</button>
          </div>
          {msg && <p role="status" style={msg.ok ? s.ok : s.error}>{msg.ok ? '✓' : '⚠'} {msg.text}</p>}
          <details style={s.eraseBox}>
            <summary style={s.eraseSummary}>Erase customer's personal details (privacy request)</summary>
            <p style={s.small}>Removes name, WhatsApp, email, notes and accessibility details permanently. The anonymous journey stays for totals.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
              <div style={s.field}>
                <label style={s.label} htmlFor={`er-${id}`}>Type ERASE to confirm</label>
                <input id={`er-${id}`} style={s.input} value={eraseText} onChange={e => setEraseText(e.target.value)} autoComplete="off" />
              </div>
              <button type="button" style={s.dangerBtn} disabled={eraseText !== 'ERASE'} onClick={erase}>Erase details</button>
            </div>
          </details>
          {events && (
            <ol style={s.history}>
              {events.map((ev, i) => (
                <li key={i}>{ev.created_at} UTC — {ev.from_status ? `${STATUS_LABEL[ev.from_status]} → ` : ''}{STATUS_LABEL[ev.to_status]} by {ev.changed_by || 'admin'}</li>
              ))}
            </ol>
          )}
        </form>
      )}
    </article>
  )
}

function editable(b) {
  return {
    status: b.status,
    cancel_reason: b.cancel_reason || '',
    assigned_provider: b.assigned_provider || '',
    approved_fare_fjd: b.approved_fare_fjd ?? '',
    platform_revenue_fjd: b.platform_revenue_fjd ?? '',
    ops_notes: b.ops_notes || '',
    operator_accepted: Boolean(b.operator_accepted),
    suitability_checked: Boolean(b.suitability_checked),
    fare_reconfirmed: false,
  }
}

// ── Provider evidence from the field team ────────────────────────────────────
const EMPTY_EVIDENCE = {
  provider_id: PROVIDERS[0].id, evidence_level: 'physically_verified', field: '', value: '', source_url: '',
  photo_urls: '', image_rights: '', inspector_name: '', inspected_at: '', notes: '',
}

function ProviderEvidencePanel({ api }) {
  const [form, setForm] = useState(EMPTY_EVIDENCE)
  const [status, setStatus] = useState(null)
  const [recent, setRecent] = useState([])
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const load = useCallback(() => {
    api('/api/admin/provider-evidence').then(d => setRecent(d.evidence || [])).catch(() => {})
  }, [api])
  useEffect(() => { load() }, [load])

  async function submit(e) {
    e.preventDefault()
    setStatus(null)
    try {
      const d = await api('/api/admin/provider-evidence', { method: 'POST', body: form })
      setStatus({ ok: true, text: `Evidence saved (id ${d.evidence_id}) — pending review before it appears on the public listing.` })
      setForm(f => ({ ...EMPTY_EVIDENCE, provider_id: f.provider_id, inspector_name: f.inspector_name, inspected_at: f.inspected_at }))
      load()
    } catch (err) {
      setStatus({ ok: false, text: err.message })
    }
  }

  return (
    <Panel title="Transport provider evidence (field team)">
      <p style={{ ...s.muted, marginBottom: 12 }}>
        Record what the field team inspected or what an operator confirmed. Photos need written permission from the
        owner — record it in “Image rights”. Evidence is reviewed before public listings are upgraded.
      </p>
      <form onSubmit={submit} style={s.editForm}>
        <div className="grid-responsive-2col">
          <div style={s.field}>
            <label style={s.label} htmlFor="pe-provider">Provider</label>
            <select id="pe-provider" style={s.input} value={form.provider_id} onChange={e => set('provider_id', e.target.value)}>
              {PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div style={s.field}>
            <label style={s.label} htmlFor="pe-level">Evidence level</label>
            <select id="pe-level" style={s.input} value={form.evidence_level} onChange={e => set('evidence_level', e.target.value)}>
              <option value="physically_verified">Physically inspected by our team</option>
              <option value="operator_confirmed">Confirmed by the operator</option>
              <option value="public_documented">Public source</option>
            </select>
          </div>
          <div style={s.field}>
            <label style={s.label} htmlFor="pe-field">What was checked</label>
            <input id="pe-field" style={s.input} required placeholder="e.g. lift_capacity_kg, vehicle_count, photo" value={form.field} onChange={e => set('field', e.target.value)} />
          </div>
          <div style={s.field}>
            <label style={s.label} htmlFor="pe-value">Finding</label>
            <input id="pe-value" style={s.input} required value={form.value} onChange={e => set('value', e.target.value)} />
          </div>
          <div style={s.field}>
            <label style={s.label} htmlFor="pe-inspector">Inspector name</label>
            <input id="pe-inspector" style={s.input} value={form.inspector_name} onChange={e => set('inspector_name', e.target.value)} />
          </div>
          <div style={s.field}>
            <label style={s.label} htmlFor="pe-date">Inspection date</label>
            <input id="pe-date" type="date" style={s.input} value={form.inspected_at} onChange={e => set('inspected_at', e.target.value)} />
          </div>
          <div style={s.field}>
            <label style={s.label} htmlFor="pe-source">Source link (optional)</label>
            <input id="pe-source" type="url" style={s.input} value={form.source_url} onChange={e => set('source_url', e.target.value)} />
          </div>
          <div style={s.field}>
            <label style={s.label} htmlFor="pe-photos">Photo links (https, one per line)</label>
            <textarea id="pe-photos" style={{ ...s.input, minHeight: 60 }} value={form.photo_urls} onChange={e => set('photo_urls', e.target.value)} />
          </div>
        </div>
        <div style={s.field}>
          <label style={s.label} htmlFor="pe-rights">Image rights (who owns the photos, what use was permitted)</label>
          <input id="pe-rights" style={s.input} value={form.image_rights} onChange={e => set('image_rights', e.target.value)} />
        </div>
        <div style={s.field}>
          <label style={s.label} htmlFor="pe-notes">Notes</label>
          <textarea id="pe-notes" style={{ ...s.input, minHeight: 60 }} value={form.notes} onChange={e => set('notes', e.target.value)} />
        </div>
        <button type="submit" style={s.saveBtn}>Save evidence</button>
        {status && <p role="status" style={status.ok ? s.ok : s.error}>{status.ok ? '✓' : '⚠'} {status.text}</p>}
      </form>

      {recent.length > 0 && (
        <>
          <h3 style={s.h3}>Recent evidence</h3>
          <ul style={s.plainList}>
            {recent.slice(0, 15).map(r => (
              <li key={r.id}>
                {r.created_at} · <strong>{r.provider_id}</strong> · {r.field}: {r.value} ({r.evidence_level.replace(/_/g, ' ')}
                {r.inspector_name ? `, ${r.inspector_name}` : ''}) — {r.review_status}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}

const s = {
  panel: { background: '#FDFAF5', border: '1px solid #D4C9B0', borderRadius: 14, padding: '22px 20px', marginBottom: 24 },
  panelHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' },
  panelTitle: { fontFamily: "'Playfair Display', serif", fontSize: '1.25rem', color: '#0D2B3E' },
  h3: { fontSize: '1rem', color: '#0D2B3E', margin: '18px 0 8px' },
  muted: { fontSize: '0.88rem', color: '#4A3F2F' },
  error: { color: '#B71C1C', fontSize: '0.9rem', marginTop: 8 },
  ok: { color: '#1B7F4B', fontSize: '0.9rem', marginTop: 8 },
  healthList: { listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 },
  healthItem: { display: 'flex', gap: 8, fontSize: '0.9rem', color: '#1A1208' },
  tiles: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, marginBottom: 16 },
  tile: { border: '1px solid #D4C9B0', borderRadius: 10, padding: '12px', background: '#fff', display: 'flex', flexDirection: 'column', gap: 4 },
  tileN: { fontSize: '1.35rem', fontWeight: 700, color: '#0D2B3E' },
  tileL: { fontSize: '0.78rem', color: '#4A3F2F' },
  tabs: { display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  tab: { padding: '8px 14px', minHeight: 40, border: '1px solid #0D2B3E', borderRadius: 8, background: '#fff', color: '#0D2B3E', fontWeight: 600 },
  tabOn: { background: '#0D2B3E', color: '#FDFAF5' },
  tableWrap: { overflowX: 'auto' },
  table: { borderCollapse: 'collapse', width: '100%', fontSize: '0.88rem' },
  th: { textAlign: 'left', borderBottom: '2px solid #D4C9B0', padding: '6px 8px', color: '#0D2B3E' },
  td: { borderBottom: '1px solid #EDE5D0', padding: '6px 8px', textAlign: 'left', fontWeight: 400 },
  plainList: { paddingLeft: 18, fontSize: '0.88rem', color: '#1A1208', display: 'flex', flexDirection: 'column', gap: 4 },
  filterRow: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8, alignItems: 'end', marginBottom: 14 },
  queue: { display: 'flex', flexDirection: 'column', gap: 14 },
  card: { border: '1px solid #D4C9B0', borderRadius: 12, padding: '14px 14px 16px', background: '#fff', display: 'flex', flexDirection: 'column', gap: 6 },
  cardHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  ref: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '1rem', color: '#0D2B3E' },
  status: { color: '#fff', fontSize: '0.78rem', fontWeight: 700, padding: '4px 10px', borderRadius: 999 },
  route: { fontSize: '0.95rem', color: '#1A1208' },
  meta: { fontSize: '0.88rem', color: '#1A1208', lineHeight: 1.5 },
  small: { fontSize: '0.8rem', color: '#4A3F2F', lineHeight: 1.5 },
  link: { color: '#0A3D50', textDecoration: 'underline' },
  smallBtn: { alignSelf: 'flex-start', padding: '8px 14px', minHeight: 40, border: '1px solid #0D2B3E', borderRadius: 8, background: '#fff', color: '#0D2B3E', fontWeight: 600 },
  saveBtn: { alignSelf: 'flex-start', padding: '10px 18px', minHeight: 44, border: 'none', borderRadius: 8, background: '#0D2B3E', color: '#FDFAF5', fontWeight: 700 },
  editForm: { display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8, borderTop: '1px solid #EDE5D0', paddingTop: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  label: { fontSize: '0.84rem', fontWeight: 700, color: '#1A1208' },
  input: { width: '100%', minHeight: 42, padding: '8px 10px', fontSize: '0.95rem', border: '1px solid #D4C9B0', borderRadius: 8, fontFamily: 'inherit', background: '#fff' },
  history: { paddingLeft: 18, fontSize: '0.82rem', color: '#4A3F2F' },
  checks: { border: '1px solid #EDE5D0', borderRadius: 8, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 },
  checkRow: { display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.88rem', color: '#1A1208', minHeight: 32 },
  checkbox: { width: 20, height: 20, marginTop: 1, flexShrink: 0 },
  eraseBox: { borderTop: '1px solid #EDE5D0', paddingTop: 10 },
  eraseSummary: { cursor: 'pointer', fontSize: '0.85rem', fontWeight: 700, color: '#8B1A1A', minHeight: 32 },
  dangerBtn: { padding: '10px 16px', minHeight: 42, border: 'none', borderRadius: 8, background: '#8B1A1A', color: '#fff', fontWeight: 700 },
}
