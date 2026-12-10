// Regression tests for the four release blockers raised in independent
// acceptance (Issue #1, CEO corrective command 10 Dec 2026):
//   A. booking privacy and session ownership
//   B. atomic duplicate prevention across simultaneous retries
//   C. staff confirmation safeguards
//   D. trial reporting accuracy
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import * as bookingsApi from '../functions/api/bookings.js';
import * as handoverApi from '../functions/api/bookings/handover.js';
import * as adminBookings from '../functions/api/admin/bookings.js';
import * as statsApi from '../functions/api/admin/bookings/stats.js';
import { fijiToday } from '../functions/_booking.js';

const PW = 'blocker-test-pw';
const admin = { 'X-Admin-Password': PW };
let ip = 0;
const env = (extra = {}) => ({
  DB: makeD1('database/migrations/007-rate-limiting.sql', 'database/migrations/009-transport-bookings.sql', 'database/migrations/011-booking-notifications.sql'),
  ADMIN_PASSWORD: PW, ENVIRONMENT: 'production', OPS_WHATSAPP_NUMBER: '6790000000', ...extra,
});
const day = n => { const d = new Date(`${fijiToday()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const body = (o = {}) => ({
  idempotency_key: crypto.randomUUID(), pickup: 'Nadi International Airport', destination: 'Tanoa International Hotel',
  travel_date: day(9), travel_time: '07:45', trip_type: 'one_way', passengers: 2, wheelchair_type: 'manual_folding',
  boarding_assistance: 'some', customer_name: 'Ana Owner', whatsapp: '+679 999 1234', email: 'ana@example.org',
  consent: true, ...o,
});
const req = (path, b, headers = {}) => new Request(`https://fijiboundless.com${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.9.0.${++ip % 250}`, ...headers }, body: JSON.stringify(b),
});
const submit = async (e, b) => { const r = await bookingsApi.onRequestPost({ request: req('/api/bookings', b), env: e }); return { status: r.status, data: await r.json() }; };
const rows = e => e.DB.raw.prepare('SELECT * FROM transport_bookings ORDER BY id').all();
const version = (e, ref) => e.DB.raw.prepare('SELECT version FROM transport_bookings WHERE reference = ?').get(ref).version;
const update = async (e, b) => {
  const r = await adminBookings.onRequestPost({ request: req('/api/admin/bookings', { expected_version: version(e, b.reference), ...b }, admin), env: e });
  return { status: r.status, data: await r.json() };
};
const stats = async e => (await statsApi.onRequestGet({ request: new Request('https://fijiboundless.com/api/admin/bookings/stats', { headers: admin }), env: e })).json();

// ── A. Privacy and session ownership ─────────────────────────────────────────
test('A1: another session submitting the same journey learns nothing about the stored booking', async () => {
  const e = env();
  const owner = await submit(e, body());
  const other = await submit(e, body({ customer_name: 'Mallory', email: 'm@example.net' }));
  assert.equal(owner.status, 201);
  assert.equal(other.status, 200);
  assert.equal(other.data.status, 'already_received');
  const leaked = JSON.stringify(other.data);
  for (const secret of [owner.data.reference, owner.data.handover_token, 'Ana Owner', 'ana@example.org']) {
    assert.ok(!leaked.includes(secret), `must not disclose ${secret}`);
  }
  assert.equal(rows(e).length, 1);
  assert.equal(rows(e)[0].customer_name, 'Ana Owner', 'stored booking untouched');
});

test('A2: only the owning session (same idempotency key) gets its reference and handover token back', async () => {
  const e = env();
  const b = body();
  const first = await submit(e, b);
  const again = await submit(e, b);
  assert.equal(again.data.reference, first.data.reference);
  assert.equal(again.data.handover_token, first.data.handover_token);
  assert.ok(decodeURIComponent(again.data.whatsapp_url).includes(first.data.reference));
});

test('A3: a handover token works only for its own booking', async () => {
  const e = env();
  const a = await submit(e, body());
  const b = await submit(e, body({ destination: 'Sofitel Fiji', whatsapp: '+679 999 5678' }));
  const cross = await handoverApi.onRequestPost({ request: req('/api/bookings/handover', { reference: a.data.reference, handover_token: b.data.handover_token }), env: e });
  assert.equal(cross.status, 404);
  assert.equal(rows(e)[0].whatsapp_opened_at, null);
});

test('A4: public responses never echo contact details, and are not cacheable', async () => {
  const e = env();
  const r = await bookingsApi.onRequestPost({ request: req('/api/bookings', body()), env: e });
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  const data = await r.json();
  assert.deepEqual(Object.keys(data).sort(), ['duplicate', 'handover_token', 'reference', 'status', 'whatsapp_url']);
  assert.ok(!JSON.stringify(data).includes('ana@example.org'));
  assert.ok(!decodeURIComponent(data.whatsapp_url).includes('ana@example.org'));
});

// ── B. Atomic duplicate prevention ───────────────────────────────────────────
test('B1: 8 simultaneous submits of one journey from 8 sessions store exactly one request and one audit row', async () => {
  const e = env();
  const results = await Promise.all(Array.from({ length: 8 }, () => submit(e, body())));
  assert.equal(rows(e).length, 1);
  assert.equal(results.filter(r => r.status === 201).length, 1);
  assert.equal(results.filter(r => r.data.status === 'already_received').length, 7);
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM transport_booking_events').get().n, 1);
});

// Worst-case race: every request is held at the (non-authoritative) pre-check
// until all of them have passed it, so all N inserts genuinely compete and only
// the atomic INSERT ... WHERE NOT EXISTS can stop duplicates.
function withPrecheckBarrier(e, n) {
  let arrived = 0; let release;
  const gate = new Promise(r => { release = r; });
  const db = e.DB;
  const wrapped = Object.create(db);
  wrapped.prepare = sql => {
    const stmt = db.prepare(sql);
    if (!/^SELECT 1 FROM transport_bookings/.test(sql.trim())) return stmt;
    return { bind: (...p) => { const b = stmt.bind(...p); return { first: async () => {
      const result = await b.first();          // everyone sees "no existing request"
      if (++arrived === n) release();
      await gate;
      return result;
    } }; } };
  };
  wrapped.batch = stmts => db.batch(stmts);
  return { ...e, DB: wrapped };
}

test('B1b: worst-case race — 6 sessions all pass the pre-check, still exactly one request stored', async () => {
  const e = env();
  const raced = withPrecheckBarrier(e, 6);
  const results = await Promise.all(Array.from({ length: 6 }, () => submit(raced, body())));
  assert.equal(rows(e).length, 1, 'atomic insert stored one row');
  assert.equal(results.filter(r => r.status === 201).length, 1);
  const losers = results.filter(r => r.status !== 201);
  assert.equal(losers.length, 5);
  const winnerRef = results.find(r => r.status === 201).data.reference;
  for (const l of losers) {
    assert.equal(l.data.status, 'already_received');
    assert.ok(!JSON.stringify(l.data).includes(winnerRef), 'losing sessions learn nothing');
  }
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM transport_booking_events').get().n, 1, 'one audit row');
});

test('B2: simultaneous distinct journeys are all stored', async () => {
  const e = env();
  const dests = ['Hilton Fiji Beach Resort', 'Radisson Blu Denarau', 'Sheraton Fiji', 'Westin Denarau'];
  const results = await Promise.all(dests.map(d => submit(e, body({ destination: d }))));
  assert.deepEqual(results.map(r => r.status), [201, 201, 201, 201]);
  assert.equal(rows(e).length, 4);
});

test('B3: dedupe window — a cancelled request or one older than 15 minutes no longer blocks', async () => {
  const e = env();
  await submit(e, body());
  e.DB.raw.prepare("UPDATE transport_bookings SET created_at = datetime('now', '-16 minutes')").run();
  assert.equal((await submit(e, body())).status, 201, 'outside the window');
  const e2 = env();
  const first = await submit(e2, body());
  e2.DB.raw.prepare("UPDATE transport_bookings SET status = 'cancelled', cancel_reason = 'customer_cancelled' WHERE reference = ?").run(first.data.reference);
  assert.equal((await submit(e2, body())).status, 201, 'cancelled original does not block');
});

test('B4: the fingerprint ignores case and spacing but not real differences', async () => {
  const e = env();
  await submit(e, body());
  assert.equal((await submit(e, body({ pickup: '  nadi   INTERNATIONAL airport ' }))).data.status, 'already_received');
  assert.equal((await submit(e, body({ passengers: 3 }))).status, 201);
  assert.equal((await submit(e, body({ whatsapp: '+679 999 0000' }))).status, 201);
});

// ── C. Staff confirmation safeguards ─────────────────────────────────────────
async function quoted(e) {
  const { data } = await submit(e, body({ preferred_provider: 'tourist-transport-fiji' }));
  await update(e, { reference: data.reference, status: 'quote_supplied', approved_fare_fjd: 120 });
  return data.reference;
}

test('C1: a preferred provider is a request only — never auto-assigned or auto-confirmed', async () => {
  const e = env();
  const { data } = await submit(e, body({ preferred_provider: 'tourist-transport-fiji' }));
  const row = rows(e)[0];
  assert.equal(row.assigned_provider, null);
  assert.equal(row.operator_accepted, 0);
  assert.equal(row.status, 'new');
  assert.equal(data.status, 'request_received');
});

test('C2: confirming needs operator acceptance AND a suitability check', async () => {
  const e = env();
  const ref = await quoted(e);
  const base = { reference: ref, status: 'confirmed', assigned_provider: 'tourist-transport-fiji', checks_for_provider: 'tourist-transport-fiji' };
  assert.equal((await update(e, base)).status, 400);
  assert.equal((await update(e, { ...base, operator_accepted: true })).status, 400);
  assert.equal((await update(e, { ...base, suitability_checked: true })).status, 400);
  assert.equal((await update(e, { ...base, operator_accepted: true, suitability_checked: true })).status, 200);
});

test('C3: after confirmation the operator, fare and checks are locked', async () => {
  const e = env();
  const ref = await quoted(e);
  await update(e, { reference: ref, status: 'confirmed', assigned_provider: 'tourist-transport-fiji', checks_for_provider: 'tourist-transport-fiji', operator_accepted: true, suitability_checked: true });
  assert.equal((await update(e, { reference: ref, assigned_provider: 'accessible-fiji-rosie' })).status, 409);
  assert.equal((await update(e, { reference: ref, approved_fare_fjd: 90 })).status, 409);
  assert.equal((await update(e, { reference: ref, operator_accepted: false })).status, 409);
  const row = rows(e)[0];
  assert.equal(row.assigned_provider, 'tourist-transport-fiji');
  assert.equal(row.approved_fare_fjd, 120);
  assert.equal((await update(e, { reference: ref, ops_notes: 'driver name noted' })).status, 200, 'notes still editable');
});

test('C4: a trip cannot be completed before its travel date; paid records paid_at once', async () => {
  const e = env();
  const ref = await quoted(e);
  await update(e, { reference: ref, status: 'confirmed', assigned_provider: 'tourist-transport-fiji', checks_for_provider: 'tourist-transport-fiji', operator_accepted: true, suitability_checked: true });
  assert.equal((await update(e, { reference: ref, status: 'completed' })).status, 409);
  e.DB.raw.prepare("UPDATE transport_bookings SET travel_date = date('now', '+12 hours', '-1 day')").run();
  assert.equal((await update(e, { reference: ref, status: 'completed' })).status, 200);
  assert.equal((await update(e, { reference: ref, status: 'paid', platform_revenue_fjd: 18 })).status, 200);
  const paidAt = rows(e)[0].paid_at;
  assert.ok(paidAt);
  assert.equal((await update(e, { reference: ref, ops_notes: 'receipt filed' })).status, 200);
  assert.equal(rows(e)[0].paid_at, paidAt, 'paid_at does not move on later edits');
});

// ── D. Trial reporting accuracy ──────────────────────────────────────────────
test('D1: revenue counts on the day it was paid, requests on the day received', async () => {
  const e = env();
  const ref = await quoted(e);
  e.DB.raw.prepare("UPDATE transport_bookings SET created_at = datetime('now', '-45 days'), travel_date = date('now', '+12 hours', '-40 days')").run();
  await update(e, { reference: ref, status: 'confirmed', assigned_provider: 'tourist-transport-fiji', checks_for_provider: 'tourist-transport-fiji', operator_accepted: true, suitability_checked: true });
  await update(e, { reference: ref, status: 'completed' });
  await update(e, { reference: ref, status: 'paid', platform_revenue_fjd: 25.5 });
  const s = await stats(e);
  const today = s.daily.find(r => r.period === fijiToday());
  assert.ok(today, 'today has a row because revenue was paid today');
  assert.equal(today.revenue_fjd, 25.5);
  assert.equal(today.requests, 0, 'the request itself was 45 days ago');
  assert.equal(s.totals.revenue_fjd, 25.5);
});

test('D2: test and duplicate cancellations are excluded from every metric', async () => {
  const e = env();
  const real = await submit(e, body());
  const t = await submit(e, body({ destination: 'Test Hotel', whatsapp: '+679 999 4444' }));
  const d = await submit(e, body({ destination: 'Dup Hotel', whatsapp: '+679 999 5555' }));
  for (const x of [real, t, d]) e.DB.raw.prepare("UPDATE transport_bookings SET whatsapp_opened_at = datetime('now') WHERE reference = ?").run(x.data.reference);
  await update(e, { reference: t.data.reference, status: 'cancelled', cancel_reason: 'test' });
  await update(e, { reference: d.data.reference, status: 'cancelled', cancel_reason: 'duplicate' });
  const s = await stats(e);
  assert.equal(s.totals.requests, 1);
  assert.equal(s.totals.whatsapp_opened, 1);
  assert.equal(s.by_status.reduce((n, r) => n + r.n, 0), 1);
  assert.equal(s.by_mobility.reduce((n, r) => n + r.n, 0), 1);
  assert.equal(s.top_routes.reduce((n, r) => n + r.n, 0), 1);
  assert.equal(s.daily.reduce((n, r) => n + r.requests, 0), 1);
});

test('D3: daily = 31 whole Fiji days, monthly = 12 whole months', async () => {
  const e = env();
  const mk = async (dest, sql) => { const r = await submit(e, body({ destination: dest })); e.DB.raw.prepare(`UPDATE transport_bookings SET created_at = ${sql} WHERE reference = ?`).run(r.data.reference); };
  // 30 Fiji days ago at local 00:30 (inside) and 31 days ago at local 23:30 (outside).
  await mk('Inside', "datetime(date('now', '+12 hours', '-30 days'), '+30 minutes', '-12 hours')");
  await mk('Outside', "datetime(date('now', '+12 hours', '-31 days'), '+23 hours', '+30 minutes', '-12 hours')");
  await mk('Old month', "datetime('now', '+12 hours', 'start of month', '-12 months', '-12 hours', '+1 hour')");
  const s = await stats(e);
  const dailyTotal = s.daily.reduce((n, r) => n + r.requests, 0);
  assert.equal(dailyTotal, 1, 'only the request 30 Fiji days ago is in the daily window');
  assert.ok(s.daily.length <= 31);
  assert.ok(s.monthly.length <= 12);
  assert.equal(s.monthly.reduce((n, r) => n + r.requests, 0), 2, '13-months-ago request excluded');
  assert.equal(s.totals.requests, 3, 'all-time totals still count everything real');
});
