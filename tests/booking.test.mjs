// Booking system tests: run with `npm test` (node:test + node:sqlite, no network).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import * as bookingsApi from '../functions/api/bookings.js';
import * as handoverApi from '../functions/api/bookings/handover.js';
import * as adminBookings from '../functions/api/admin/bookings.js';
import * as statsApi from '../functions/api/admin/bookings/stats.js';
import * as healthApi from '../functions/api/admin/bookings/health.js';
import * as evidenceApi from '../functions/api/admin/provider-evidence.js';
import { fijiToday, generateReference, normaliseWhatsApp } from '../functions/_booking.js';
import { PROVIDERS, PUBLIC_PROVIDERS, isBookableProviderId } from '../src/data/providers.js';

const MIGRATIONS = ['database/migrations/007-rate-limiting.sql', 'database/migrations/009-transport-bookings.sql'];
const PW = 'test-admin-password';
let ipCounter = 0;

function makeEnv(extra = {}) {
  return { DB: makeD1(...MIGRATIONS), ADMIN_PASSWORD: PW, ENVIRONMENT: 'production', ...extra };
}

function future(days) {
  const d = new Date(`${fijiToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function validBody(over = {}) {
  return {
    idempotency_key: crypto.randomUUID(),
    pickup: 'Nadi International Airport',
    destination: 'Sheraton Fiji, Denarau',
    travel_date: future(10),
    travel_time: '14:30',
    trip_type: 'one_way',
    passengers: 3,
    wheelchair_type: 'power',
    boarding_assistance: 'stay_in_chair',
    accessibility_needs: 'Power chair 140kg, 64cm wide',
    customer_name: 'Test Traveller',
    whatsapp: '+61 412 345 678',
    email: 'Traveller@Example.com',
    consent: true,
    source_path: '/accessible-transport',
    ...over,
  };
}

function post(path, body, { ip, headers = {} } = {}) {
  return new Request(`https://fijiboundless.com${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip || `10.0.0.${++ipCounter}`, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
function get(path, headers = {}) {
  return new Request(`https://fijiboundless.com${path}`, { headers });
}
const admin = { 'X-Admin-Password': PW };

async function submit(env, body, opts) {
  const res = await bookingsApi.onRequestPost({ request: post('/api/bookings', body, opts), env });
  return { res, data: await res.json() };
}
const count = (env, table = 'transport_bookings') => env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

// ── Persistence and reference ────────────────────────────────────────────────
test('valid request is saved before anything else and gets a unique reference', async () => {
  const env = makeEnv();
  const { res, data } = await submit(env, validBody());
  assert.equal(res.status, 201);
  assert.match(data.reference, /^FB-\d{6}-[2-9A-HJKMNP-Z]{5}$/);
  assert.equal(data.duplicate, false);
  assert.equal(data.status, 'request_received');
  const row = env.DB.raw.prepare('SELECT * FROM transport_bookings').get();
  assert.equal(row.reference, data.reference);
  assert.equal(row.status, 'new');
  assert.equal(row.whatsapp, '61412345678');
  assert.equal(row.email, 'traveller@example.com');
  assert.equal(row.approved_fare_fjd, null, 'no price is ever invented');
  assert.equal(count(env, 'transport_booking_events'), 1);
});

test('reference generator produces distinct references', () => {
  const refs = new Set(Array.from({ length: 2000 }, () => generateReference()));
  assert.equal(refs.size, 2000);
});

test('no WhatsApp link when the operations number is not configured (truthful pending state)', async () => {
  const env = makeEnv();
  const { data } = await submit(env, validBody());
  assert.equal(data.whatsapp_url, null);
  assert.equal(count(env), 1, 'request is stored regardless of WhatsApp');
});

test('WhatsApp link is offered only after save and goes to the configured operations number', async () => {
  const env = makeEnv({ OPS_WHATSAPP_NUMBER: '+679 000 0000' });
  const { data } = await submit(env, validBody());
  assert.ok(data.whatsapp_url.startsWith('https://wa.me/6790000000?text='));
  const text = decodeURIComponent(data.whatsapp_url.split('text=')[1]);
  assert.ok(text.includes(data.reference));
  assert.ok(text.includes('Power wheelchair'));
  assert.ok(!text.includes('traveller@example.com'), 'email is not pushed into WhatsApp');
});

// ── Duplicate prevention ─────────────────────────────────────────────────────
test('re-submitting the same form session returns the original booking', async () => {
  const env = makeEnv();
  const body = validBody();
  const a = await submit(env, body);
  const b = await submit(env, body);
  assert.equal(b.res.status, 200);
  assert.equal(b.data.duplicate, true);
  assert.equal(b.data.reference, a.data.reference);
  assert.equal(count(env), 1);
});

test('concurrent double submit of one session stores one row', async () => {
  const env = makeEnv();
  const body = validBody();
  const results = await Promise.all([submit(env, body), submit(env, body), submit(env, body)]);
  assert.equal(count(env), 1);
  assert.equal(new Set(results.map(r => r.data.reference)).size, 1);
});

test('same person, same journey from a new tab within 15 minutes is treated as duplicate', async () => {
  const env = makeEnv();
  const a = await submit(env, validBody());
  const b = await submit(env, validBody({ pickup: 'nadi international airport' }));
  assert.equal(b.data.duplicate, true);
  assert.equal(b.data.reference, a.data.reference);
  assert.equal(count(env), 1);
});

test('a genuinely different journey from the same person is stored separately', async () => {
  const env = makeEnv();
  await submit(env, validBody());
  const b = await submit(env, validBody({ travel_time: '18:00' }));
  assert.equal(b.res.status, 201);
  assert.equal(count(env), 2);
});

// ── Validation ───────────────────────────────────────────────────────────────
for (const [name, over, field] of [
  ['past date', { travel_date: '2020-01-01' }, 'travel_date'],
  ['impossible date', { travel_date: '2027-02-30' }, 'travel_date'],
  ['bad time', { travel_time: '25:00' }, 'travel_time'],
  ['short phone', { whatsapp: '12345' }, 'whatsapp'],
  ['bad email', { email: 'nope' }, 'email'],
  ['no consent', { consent: false }, 'consent'],
  ['honeypot filled', { company: 'Spam Ltd' }, 'company'],
  ['zero passengers', { passengers: 0 }, 'passengers'],
  ['unknown wheelchair type', { wheelchair_type: 'hovercraft' }, 'wheelchair_type'],
  ['unknown provider', { preferred_provider: 'made-up-co' }, 'preferred_provider'],
  ['non-public provider', { preferred_provider: 'care-mobility-fiji' }, 'preferred_provider'],
  ['return before outbound', { trip_type: 'return', return_date: future(5), return_time: '09:00' }, 'return_date'],
  ['return missing', { trip_type: 'return' }, 'return_date'],
  ['missing pickup', { pickup: '  ' }, 'pickup'],
  ['bad session key', { idempotency_key: 'x' }, 'idempotency_key'],
]) {
  test(`rejects ${name}`, async () => {
    const env = makeEnv();
    const { res, data } = await submit(env, validBody(over));
    assert.equal(res.status, 400);
    assert.equal(data.field, field);
    assert.equal(count(env), 0);
  });
}

test('rejects malformed JSON', async () => {
  const env = makeEnv();
  const res = await bookingsApi.onRequestPost({ request: post('/api/bookings', '{not json'), env });
  assert.equal(res.status, 400);
});

test('valid return trip and preferred provider are stored', async () => {
  const env = makeEnv();
  const { res } = await submit(env, validBody({
    trip_type: 'return', return_date: future(17), return_time: '10:00', preferred_provider: 'tourist-transport-fiji',
  }));
  assert.equal(res.status, 201);
  const row = env.DB.raw.prepare('SELECT * FROM transport_bookings').get();
  assert.equal(row.preferred_provider, 'tourist-transport-fiji');
  assert.equal(row.return_date, future(17));
});

test('Fiji local 7-digit WhatsApp numbers get country code 679', () => {
  assert.equal(normaliseWhatsApp('999 4377'), '6799994377');
  assert.equal(normaliseWhatsApp('0061 412 345 678'), '61412345678');
});

// ── Preview isolation ────────────────────────────────────────────────────────
test('preview deployment refuses to write unless an isolated database is declared', async () => {
  const env = makeEnv({ ENVIRONMENT: 'preview' });
  const { res } = await submit(env, validBody());
  assert.equal(res.status, 503);
  assert.equal(count(env), 0);
  const env2 = makeEnv({ ENVIRONMENT: 'preview', PREVIEW_DB_ISOLATED: 'true' });
  assert.equal((await submit(env2, validBody())).res.status, 201);
});

// ── Abuse protection ─────────────────────────────────────────────────────────
test('rate limit stops the 7th distinct request in an hour from one IP', async () => {
  const env = makeEnv();
  const statuses = [];
  for (let i = 0; i < 7; i++) {
    statuses.push((await submit(env, validBody({ travel_time: `1${i}:00` }), { ip: '203.0.113.9' })).res.status);
  }
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 201, 429]);
  assert.equal(count(env), 6);
});

// ── Privacy ──────────────────────────────────────────────────────────────────
test('booking responses are not cacheable and do not echo personal details', async () => {
  const env = makeEnv();
  const { res, data } = await submit(env, validBody());
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  const s = JSON.stringify(data);
  assert.ok(!s.includes('example.com') && !s.includes('412345678') && !s.includes('Test Traveller'));
});

test('handover is recorded only with the matching token', async () => {
  const env = makeEnv();
  const { data } = await submit(env, validBody());
  const bad = await handoverApi.onRequestPost({ request: post('/api/bookings/handover', { reference: data.reference, handover_token: 'a'.repeat(36) }), env });
  assert.equal(bad.status, 404);
  const ok = await handoverApi.onRequestPost({ request: post('/api/bookings/handover', { reference: data.reference, handover_token: data.handover_token }), env });
  assert.equal(ok.status, 200);
  assert.ok(env.DB.raw.prepare('SELECT whatsapp_opened_at FROM transport_bookings').get().whatsapp_opened_at);
});

// ── Admin authentication ─────────────────────────────────────────────────────
test('every admin booking endpoint requires the admin password', async () => {
  const env = makeEnv();
  const calls = [
    () => adminBookings.onRequestGet({ request: get('/api/admin/bookings'), env }),
    () => adminBookings.onRequestPost({ request: post('/api/admin/bookings', {}), env }),
    () => statsApi.onRequestGet({ request: get('/api/admin/bookings/stats'), env }),
    () => healthApi.onRequestGet({ request: get('/api/admin/bookings/health'), env }),
    () => evidenceApi.onRequestGet({ request: get('/api/admin/provider-evidence'), env }),
    () => evidenceApi.onRequestPost({ request: post('/api/admin/provider-evidence', {}), env }),
    () => adminBookings.onRequestGet({ request: get('/api/admin/bookings', { 'X-Admin-Password': 'wrong' }), env }),
  ];
  for (const call of calls) {
    const res = await call();
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
  }
});

test('admin endpoints fail closed when ADMIN_PASSWORD is not configured', async () => {
  const env = makeEnv({ ADMIN_PASSWORD: undefined });
  const res = await adminBookings.onRequestGet({ request: get('/api/admin/bookings', { 'X-Admin-Password': '' }), env });
  assert.equal(res.status, 401);
});

// ── Admin queue and guardrails ───────────────────────────────────────────────
async function update(env, body) {
  const res = await adminBookings.onRequestPost({ request: post('/api/admin/bookings', body, { headers: admin }), env });
  return { res, data: await res.json() };
}

test('admin queue lists requests with new ones first and filters by status', async () => {
  const env = makeEnv();
  const a = await submit(env, validBody());
  await submit(env, validBody({ travel_time: '08:00' }));
  await update(env, { reference: a.data.reference, status: 'acknowledged' });
  const res = await adminBookings.onRequestGet({ request: get('/api/admin/bookings', admin), env });
  const list = await res.json();
  assert.equal(list.bookings.length, 2);
  assert.equal(list.bookings[0].status, 'new');
  assert.ok(!('handover_token' in list.bookings[0]) && !('idempotency_key' in list.bookings[0]));
  const open = await (await adminBookings.onRequestGet({ request: get('/api/admin/bookings?status=acknowledged', admin), env })).json();
  assert.equal(open.bookings.length, 1);
});

test('status guardrails: fare before quote/confirm, provider before confirm, revenue before paid, reason before cancel', async () => {
  const env = makeEnv();
  const { data } = await submit(env, validBody());
  const ref = data.reference;

  assert.equal((await update(env, { reference: ref, status: 'quote_supplied' })).data.field, 'approved_fare_fjd');
  assert.equal((await update(env, { reference: ref, status: 'quote_supplied', approved_fare_fjd: 185 })).res.status, 200);
  assert.equal((await update(env, { reference: ref, status: 'confirmed' })).data.field, 'assigned_provider');
  assert.equal((await update(env, { reference: ref, status: 'confirmed', assigned_provider: 'tourist-transport-fiji' })).res.status, 200);
  assert.equal((await update(env, { reference: ref, status: 'paid' })).data.field, 'platform_revenue_fjd');
  assert.equal((await update(env, { reference: ref, status: 'paid', platform_revenue_fjd: 25 })).res.status, 200);
  assert.equal((await update(env, { reference: ref, approved_fare_fjd: -1 })).data.field, 'approved_fare_fjd');

  const events = await (await adminBookings.onRequestGet({ request: get(`/api/admin/bookings?reference=${ref}&events=1`, admin), env })).json();
  assert.equal(events.events.length, 4, 'created + 3 successful changes');
  assert.equal(events.events[0].to_status, 'paid');

  const { data: d2 } = await submit(env, validBody({ travel_time: '06:00' }));
  assert.equal((await update(env, { reference: d2.reference, status: 'cancelled' })).data.field, 'cancel_reason');
  assert.equal((await update(env, { reference: d2.reference, status: 'cancelled', cancel_reason: 'no_suitable_vehicle' })).res.status, 200);
  const reopened = await update(env, { reference: d2.reference, status: 'acknowledged' });
  assert.equal(reopened.data.booking.cancel_reason, null, 'cancel reason cleared when reopened');
});

test('unknown booking update returns 404', async () => {
  const env = makeEnv();
  assert.equal((await update(env, { reference: 'FB-000000-AAAAA', status: 'acknowledged' })).res.status, 404);
});

// ── Totals ───────────────────────────────────────────────────────────────────
test('stats: conversion, revenue (paid only), unmet demand, test/duplicate excluded', async () => {
  const env = makeEnv();
  const refs = [];
  for (let i = 0; i < 6; i++) refs.push((await submit(env, validBody({ travel_time: `0${i}:15` }))).data.reference);
  await update(env, { reference: refs[0], status: 'paid', approved_fare_fjd: 200, assigned_provider: 'tourist-transport-fiji', platform_revenue_fjd: 30 });
  await update(env, { reference: refs[1], status: 'confirmed', approved_fare_fjd: 150, assigned_provider: 'accessible-fiji-rosie' });
  await update(env, { reference: refs[2], status: 'cancelled', cancel_reason: 'no_suitable_vehicle' });
  await update(env, { reference: refs[3], status: 'cancelled', cancel_reason: 'test' });
  await update(env, { reference: refs[4], status: 'cancelled', cancel_reason: 'duplicate' });

  const s = await (await statsApi.onRequestGet({ request: get('/api/admin/bookings/stats', admin), env })).json();
  assert.equal(s.totals.requests, 4, 'test + duplicate excluded');
  assert.equal(s.totals.confirmed, 2);
  assert.equal(s.totals.conversion_percent, 50);
  assert.equal(s.totals.revenue_fjd, 30);
  assert.equal(s.totals.confirmed_fares_fjd, 350);
  assert.equal(s.totals.unmet_demand, 1);
  assert.equal(s.daily.length, 1);
  assert.equal(s.daily[0].requests, 4);
  assert.equal(s.monthly[0].revenue_fjd, 30);
  assert.equal(s.top_routes[0].n, 4);
});

// ── Health ───────────────────────────────────────────────────────────────────
test('health returns 503 until WhatsApp is configured, 200 when all checks pass', async () => {
  const env = makeEnv();
  const bad = await healthApi.onRequestGet({ request: get('/api/admin/bookings/health', admin), env });
  assert.equal(bad.status, 503);
  const body = await bad.json();
  assert.equal(body.checks.find(c => c.check === 'whatsapp_handover').ok, false);
  const good = await healthApi.onRequestGet({ request: get('/api/admin/bookings/health', admin), env: { ...env, OPS_WHATSAPP_NUMBER: '6790000000' } });
  assert.equal(good.status, 200);
});

test('health reports a missing bookings table instead of crashing', async () => {
  const env = { DB: makeD1(), ADMIN_PASSWORD: PW, OPS_WHATSAPP_NUMBER: '6790000000' };
  const res = await healthApi.onRequestGet({ request: get('/api/admin/bookings/health', admin), env });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).checks[0].ok, false);
});

// ── Provider evidence intake ─────────────────────────────────────────────────
test('provider evidence: physical verification needs an inspector; photos need image rights', async () => {
  const env = makeEnv();
  const send = body => evidenceApi.onRequestPost({ request: post('/api/admin/provider-evidence', body, { headers: admin }), env });
  const base = { provider_id: 'tourist-transport-fiji', field: 'lift_capacity_kg', value: '330' };
  assert.equal((await send({ ...base, evidence_level: 'physically_verified' })).status, 400);
  assert.equal((await send({ ...base, evidence_level: 'operator_confirmed', photo_urls: 'https://example.com/a.jpg' })).status, 400);
  const ok = await send({ ...base, evidence_level: 'physically_verified', inspector_name: 'Field Team A', inspected_at: fijiToday(),
    photo_urls: 'https://example.com/a.jpg', image_rights: 'Photo taken by FijiBoundless field team with operator permission' });
  assert.equal(ok.status, 201);
  const list = await (await evidenceApi.onRequestGet({ request: get('/api/admin/provider-evidence?provider_id=tourist-transport-fiji', admin), env })).json();
  assert.equal(list.evidence.length, 1);
  assert.equal(list.evidence[0].review_status, 'pending');
});

// ── Provider registry integrity ──────────────────────────────────────────────
test('public providers are sourced, carry no partnership claim and no unlicensed photo', () => {
  assert.ok(PUBLIC_PROVIDERS.length >= 2);
  for (const p of PUBLIC_PROVIDERS) {
    assert.ok(p.sources.length > 0, `${p.id} has sources`);
    assert.equal(p.partnership, 'none', `${p.id} claims no partnership`);
    assert.ok(p.photo === null || (p.imageRights && !/not requested/i.test(p.imageRights)), `${p.id} photo has rights`);
    for (const f of p.features) assert.ok(['public_documented', 'operator_confirmed', 'physically_verified'].includes(f.evidence));
  }
  for (const p of PROVIDERS.filter(x => !x.publicListing)) assert.equal(isBookableProviderId(p.id), false);
  assert.equal(new Set(PROVIDERS.map(p => p.id)).size, PROVIDERS.length);
});
