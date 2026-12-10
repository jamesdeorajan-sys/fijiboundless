// CEO booking-summary alerts (Issue #1, CEO 7587694301). No network: every
// send goes to a stub fetch that records the request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import * as bookingsApi from '../functions/api/bookings.js';
import * as adminBookings from '../functions/api/admin/bookings.js';
import * as retryApi from '../functions/api/admin/notifications/retry.js';
import { createBooking, bookingHealth, fijiToday } from '../functions/_booking.js';
import { deliverCeoSummaries, holdReason, summaryParams, summaryText, param, MAX_ATTEMPTS } from '../functions/_notify.js';

const PW = 'notify-test-pw';
const CEO = '61400000099';            // synthetic recipient
const GUEST_OPS = '6790000000';       // synthetic guest-facing number
let ip = 0;
let seq = 0;
const baseEnv = extra => ({
  DB: makeD1('database/migrations/007-rate-limiting.sql', 'database/migrations/009-transport-bookings.sql', 'database/migrations/011-booking-notifications.sql'),
  ADMIN_PASSWORD: PW, ENVIRONMENT: 'production', OPS_WHATSAPP_NUMBER: GUEST_OPS, ...extra,
});
const active = extra => baseEnv({
  CEO_ALERTS_ENABLED: 'true', WHATSAPP_TOKEN: 'test-token', WHATSAPP_PHONE_ID: '123456789012345', CEO_ALERT_WHATSAPP: `+${CEO}`, ...extra,
});
const day = n => { const d = new Date(`${fijiToday()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const req = (path, b, headers = {}) => new Request(`https://fijiboundless.com${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.9.0.${++ip % 250}`, ...headers }, body: JSON.stringify(b),
});
const input = over => {
  const n = ++seq;
  return {
    idempotency_key: crypto.randomUUID(), pickup: 'Nadi International Airport', destination: `Denarau hotel ${n}`,
    travel_date: day(10), travel_time: '09:15', trip_type: 'one_way', passengers: 2, wheelchair_type: 'power',
    boarding_assistance: 'stay_in_chair', accessibility_needs: 'SECRET-NEEDS-TEXT', customer_name: 'Private Name',
    whatsapp: `+679 999 ${String(5000 + n)}`, email: 'private@example.org', notes: 'PRIVATE-NOTES', consent: true, ...over,
  };
};
const save = async (env, over) => {
  const r = await createBooking(env, req('/api/bookings', {}), input(over), {});
  return r;
};
const outbox = env => env.DB.raw.prepare('SELECT * FROM booking_notifications ORDER BY id').all();
function stubFetch(responses = []) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const r = responses.length ? responses.shift() : { status: 200, body: { messages: [{ id: `wamid.TEST${calls.length}` }] } };
    if (r.throw) throw new Error('network down');
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status });
  };
  f.calls = calls;
  return f;
}

test('N1: every durable save queues exactly one CEO alert, atomically with the booking', async () => {
  const env = baseEnv();
  const r = await save(env);
  assert.equal(r.status, 201);
  const rows = outbox(env);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'ceo_summary');
  assert.equal(rows[0].status, 'pending');
  const booking = env.DB.raw.prepare('SELECT id FROM transport_bookings WHERE reference = ?').get(r.body.reference);
  assert.equal(rows[0].booking_id, booking.id);
  assert.equal(rows[0].dedupe_key, `ceo_summary:${booking.id}`);
});

test('N2: same-session retries and duplicate journeys queue no extra alert', async () => {
  const env = baseEnv();
  const first = input();
  assert.equal((await createBooking(env, req('/api/bookings', {}), first, {})).status, 201);
  assert.equal((await createBooking(env, req('/api/bookings', {}), first, {})).status, 200);              // same session
  const dup = { ...first, idempotency_key: crypto.randomUUID() };
  assert.equal((await createBooking(env, req('/api/bookings', {}), dup, {})).body.status, 'already_received'); // other session
  assert.equal(outbox(env).length, 1);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM transport_bookings').get().n, 1);
});

test('N3: if the alert cannot be queued, the booking is not saved either (one atomic batch)', async () => {
  const env = baseEnv();
  env.DB.raw.exec('DROP TABLE booking_notifications');
  await assert.rejects(() => save(env));
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM transport_bookings').get().n, 0);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM transport_booking_events').get().n, 0);
});

test('N4: alerts are HELD by default and on Preview — nothing is sent, nothing is lost', async () => {
  for (const env of [baseEnv(), active({ ENVIRONMENT: 'preview', PREVIEW_DB_ISOLATED: 'true' }),
    active({ CEO_ALERTS_ENABLED: 'false' }), active({ WHATSAPP_TOKEN: '' }), active({ CEO_ALERT_WHATSAPP: '' })]) {
    await save(env);
    const f = stubFetch();
    const r = await deliverCeoSummaries(env, { fetchImpl: f });
    assert.match(r.held, /^held: /);
    assert.equal(f.calls.length, 0);
    const [row] = outbox(env);
    assert.equal(row.status, 'pending');
    assert.equal(row.attempts, 0);
    assert.match(row.last_error, /^held: /);
  }
  assert.equal(holdReason(active({ ENVIRONMENT: 'preview' })), 'held: preview never sends alerts');
});

test('N5: when activated, one official template message goes to the CEO with only the approved summary fields', async () => {
  const env = active();
  const r = await save(env);
  const f = stubFetch();
  const out = await deliverCeoSummaries(env, { fetchImpl: f });
  assert.equal(out.sent, 1);
  assert.equal(f.calls.length, 1);
  const { url, init, body } = f.calls[0];
  assert.equal(url, 'https://graph.facebook.com/v19.0/123456789012345/messages');
  assert.equal(init.headers.Authorization, 'Bearer test-token');
  assert.equal(body.messaging_product, 'whatsapp');
  assert.equal(body.to, CEO, 'CEO recipient, never the guest-facing number');
  assert.notEqual(body.to, GUEST_OPS);
  assert.equal(body.type, 'template');
  // Existing approved NAT/FijiDash template, named parameters exactly as the dispatch Worker sends them.
  assert.equal(body.template.name, 'vakaviti_ops_health_alert');
  assert.equal(body.template.language.code, 'en');
  const params = body.template.components[0].parameters;
  assert.deepEqual(params.map(p => [p.type, p.parameter_name]), [['text', 'alert_summary'], ['text', 'timestamp']]);
  const summary = params[0].text;
  assert.ok(summary.includes(r.body.reference));
  assert.ok(summary.includes(`Nadi International Airport -> Denarau hotel`));
  assert.ok(summary.includes(`${day(10)} 09:15, 2 passenger(s). Status: New request. Fare: not set yet.`));
  assert.ok(!/[\r\n\t]/.test(summary) && summary.length <= 1000);
  assert.match(params[1].text, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC$/);
  const sent = JSON.stringify(body);
  for (const secret of ['Private Name', 'private@example.org', '999 5', 'SECRET-NEEDS-TEXT', 'PRIVATE-NOTES', 'power', 'stay_in_chair']) {
    assert.ok(!sent.includes(secret), `summary must not contain ${secret}`);
  }
  const [row] = outbox(env);
  assert.equal(row.status, 'sent');
  assert.equal(row.provider_message_id, 'wamid.TEST1');
  assert.ok(row.sent_at);
});

test('N6: no duplicate notifications — repeat and concurrent deliveries send once', async () => {
  const env = active();
  await save(env);
  const f = stubFetch();
  await Promise.all([deliverCeoSummaries(env, { fetchImpl: f }), deliverCeoSummaries(env, { fetchImpl: f }), deliverCeoSummaries(env, { fetchImpl: f })]);
  await deliverCeoSummaries(env, { fetchImpl: f });
  assert.equal(f.calls.length, 1);
});

test('N7: delivered independently of the guest — no WhatsApp handover needed; triggered by the save itself', async () => {
  const env = active();
  const f = stubFetch();
  const realFetch = globalThis.fetch;
  globalThis.fetch = f;
  const pending = [];
  try {
    const res = await bookingsApi.onRequestPost({ request: req('/api/bookings', input()), env, waitUntil: p => pending.push(p) });
    assert.equal(res.status, 201);
    assert.equal(pending.length, 1, 'delivery scheduled by the save response');
    await Promise.all(pending);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(f.calls.length, 1);
  const b = env.DB.raw.prepare('SELECT whatsapp_opened_at FROM transport_bookings').get();
  assert.equal(b.whatsapp_opened_at, null, 'guest never opened WhatsApp');
  assert.equal(outbox(env)[0].status, 'sent');
});

test('N8: temporary failures retry with backoff; permanent failures stop and are visible', async () => {
  const env = active();
  await save(env);
  const f = stubFetch([{ status: 503, body: {} }, { throw: true }]);
  await deliverCeoSummaries(env, { fetchImpl: f });
  let [row] = outbox(env);
  assert.equal(row.status, 'retry');
  assert.equal(row.attempts, 1);
  assert.ok(row.next_attempt_at > row.updated_at.slice(0, 19) || row.next_attempt_at >= row.created_at);
  await deliverCeoSummaries(env, { fetchImpl: f });
  assert.equal(f.calls.length, 1, 'not retried before its backoff time');
  env.DB.raw.exec("UPDATE booking_notifications SET next_attempt_at = datetime('now','-1 minute')");
  await deliverCeoSummaries(env, { fetchImpl: f });   // network error -> retry
  env.DB.raw.exec("UPDATE booking_notifications SET next_attempt_at = datetime('now','-1 minute')");
  await deliverCeoSummaries(env, { fetchImpl: f });   // success
  [row] = outbox(env);
  assert.equal(row.status, 'sent');
  assert.equal(f.calls.length, 3);

  const env2 = active();
  await save(env2);
  const bad = stubFetch([{ status: 404, body: { error: { code: 132001, message: 'Template does not exist 61400000099' } } }]);
  await deliverCeoSummaries(env2, { fetchImpl: bad });
  [row] = outbox(env2);
  assert.equal(row.status, 'failed');
  assert.match(row.last_error, /HTTP 404: code 132001/);
  assert.ok(!/61400000099/.test(row.last_error), 'no phone numbers stored in errors');
  const health = await bookingHealth(env2);
  const check = health.checks.find(c => c.check === 'ceo_booking_alerts');
  assert.equal(check.ok, false);
  assert.match(check.detail, /1 failed/);

  const env3 = active();
  await save(env3);
  const flaky = stubFetch(Array.from({ length: MAX_ATTEMPTS }, () => ({ status: 500, body: {} })));
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    env3.DB.raw.exec("UPDATE booking_notifications SET next_attempt_at = datetime('now','-1 minute')");
    await deliverCeoSummaries(env3, { fetchImpl: flaky });
  }
  [row] = outbox(env3);
  assert.equal(row.status, 'failed', 'attempts are capped');
  assert.equal(row.attempts, MAX_ATTEMPTS);
});

test('N9: a crashed run is reclaimed once its lease expires — never while it is still live', async () => {
  const env = active();
  await save(env);
  env.DB.raw.exec("UPDATE booking_notifications SET status = 'sending', attempts = 1, lease_until = datetime('now','+1 minute')");
  const f = stubFetch();
  await deliverCeoSummaries(env, { fetchImpl: f });
  assert.equal(f.calls.length, 0, 'live lease respected');
  env.DB.raw.exec("UPDATE booking_notifications SET lease_until = datetime('now','-1 minute')");
  await deliverCeoSummaries(env, { fetchImpl: f });
  assert.equal(f.calls.length, 1);
  assert.equal(outbox(env)[0].status, 'sent');
});

test('N10: test/duplicate cancellations are skipped; alerts unsent after 48 hours expire instead of flooding', async () => {
  const env = active();
  const r = await save(env);
  env.DB.raw.prepare("UPDATE transport_bookings SET status = 'cancelled', cancel_reason = 'test' WHERE reference = ?").run(r.body.reference);
  const f = stubFetch();
  await deliverCeoSummaries(env, { fetchImpl: f });
  assert.equal(outbox(env)[0].status, 'skipped');
  await save(env);
  env.DB.raw.exec("UPDATE booking_notifications SET created_at = datetime('now','-49 hours') WHERE status = 'pending'");
  await deliverCeoSummaries(env, { fetchImpl: f });
  assert.equal(outbox(env)[1].status, 'expired');
  assert.equal(f.calls.length, 0);
});

test('N11: summary values are made safe for WhatsApp template parameters', () => {
  assert.equal(param('Line one\nline\ttwo    spaced'), 'Line one line two spaced');
  assert.equal(param(''), '-');
  assert.equal(param('x'.repeat(100)).length, 60);
  const p = summaryParams({ reference: 'FB-261211-ABCDE', pickup: 'A', destination: 'B', travel_date: '2027-01-01', travel_time: '10:00', passengers: 3, status: 'quote_supplied', approved_fare_fjd: 120 });
  assert.deepEqual(p, ['FB-261211-ABCDE', 'A', 'B', '2027-01-01', '10:00', '3', 'Quote supplied', 'FJD 120.00']);
  assert.equal(summaryText({ reference: 'FB-261211-ABCDE', pickup: 'A\u2028x', destination: 'B', travel_date: '2027-01-01', travel_time: '10:00', passengers: 3, status: 'quote_supplied', approved_fare_fjd: 120 }),
    'FijiBoundless accessible transport request FB-261211-ABCDE: A x -> B, 2027-01-01 10:00, 3 passenger(s). Status: Quote supplied. Fare: FJD 120.00. Check the admin queue.');
});

test('N12: admin retry endpoint requires the password and delivers due alerts; failed ones only on request', async () => {
  const env = active();
  await save(env);
  env.DB.raw.exec("UPDATE booking_notifications SET status = 'failed', attempts = 5");
  const unauth = await retryApi.onRequestPost({ request: req('/api/admin/notifications/retry', {}), env });
  assert.equal(unauth.status, 401);
  const realFetch = globalThis.fetch;
  const f = stubFetch();
  globalThis.fetch = f;
  try {
    let r = await retryApi.onRequestPost({ request: req('/api/admin/notifications/retry', {}, { 'X-Admin-Password': PW }), env });
    assert.equal((await r.json()).sent, 0);
    r = await retryApi.onRequestPost({ request: req('/api/admin/notifications/retry', { include_failed: true }, { 'X-Admin-Password': PW }), env });
    assert.equal((await r.json()).sent, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(f.calls.length, 1);
});

test('N13: guest WhatsApp handover still goes to the guest-facing number only', async () => {
  const env = active();
  const r = await save(env);
  assert.match(r.body.whatsapp_url, new RegExp(`^https://wa\\.me/${GUEST_OPS}\\?`));
  assert.ok(!r.body.whatsapp_url.includes(CEO));
});
