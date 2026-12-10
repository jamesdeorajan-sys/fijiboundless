// Regression tests for the final staff-confirmation correction (CEO command
// 10 Dec 2026, Issue #1): changing the assigned operator must invalidate the
// previous operator's acceptance and vehicle-suitability checks, require
// fresh checks for the new operator before confirmation, reconfirm the fare,
// and reject stale staff edits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import * as bookingsApi from '../functions/api/bookings.js';
import * as adminBookings from '../functions/api/admin/bookings.js';
import { fijiToday } from '../functions/_booking.js';

const PW = 'reassign-test-pw';
const admin = { 'X-Admin-Password': PW };
const X = 'tourist-transport-fiji';
const Y = 'accessible-fiji-rosie';
let ip = 0;
const env = () => ({
  DB: makeD1('database/migrations/007-rate-limiting.sql', 'database/migrations/009-transport-bookings.sql', 'database/migrations/011-booking-notifications.sql'),
  ADMIN_PASSWORD: PW, ENVIRONMENT: 'production', OPS_WHATSAPP_NUMBER: '6790000000',
});
const day = n => { const d = new Date(`${fijiToday()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const req = (path, b, headers = {}) => new Request(`https://fijiboundless.com${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.7.0.${++ip % 250}`, ...headers }, body: JSON.stringify(b),
});
const row = (e, ref) => e.DB.raw.prepare('SELECT * FROM transport_bookings WHERE reference = ?').get(ref);
const events = (e, ref) => e.DB.raw.prepare(
  'SELECT detail FROM transport_booking_events WHERE booking_id = (SELECT id FROM transport_bookings WHERE reference = ?) ORDER BY id',
).all(ref).map(r => JSON.parse(r.detail));
// expected_version defaults to the current version (a fresh form); pass it
// explicitly to simulate a form loaded earlier.
const update = async (e, b) => {
  const r = await adminBookings.onRequestPost({
    request: req('/api/admin/bookings', { expected_version: row(e, b.reference).version, ...b }, admin), env: e,
  });
  return { status: r.status, data: await r.json() };
};

let seq = 0;
async function booking(e) {
  const n = ++seq;
  const r = await bookingsApi.onRequestPost({ request: req('/api/bookings', {
    idempotency_key: crypto.randomUUID(), pickup: 'Nadi International Airport', destination: `Denarau Island hotel ${n}`,
    travel_date: day(12), travel_time: '09:15', trip_type: 'one_way', passengers: 2, wheelchair_type: 'power',
    boarding_assistance: 'stay_in_chair', customer_name: 'Test Customer', whatsapp: `+679 999 ${String(4000 + n)}`,
    email: 'test@example.org', consent: true, preferred_provider: X,
  }), env: e });
  return (await r.json()).reference;
}

// Quote from operator X, with X's acceptance and suitability recorded, not yet confirmed.
async function checkedWithX(e) {
  const ref = await booking(e);
  assert.equal((await update(e, { reference: ref, status: 'quote_supplied', approved_fare_fjd: 150 })).status, 200);
  const r = await update(e, { reference: ref, assigned_provider: X, checks_for_provider: X, operator_accepted: true, suitability_checked: true });
  assert.equal(r.status, 200);
  const b = row(e, ref);
  assert.equal(b.operator_accepted, 1);
  assert.equal(b.suitability_checked, 1);
  return ref;
}

test('R1: reassigning the operator clears the previous operator\'s acceptance and suitability checks', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  const r = await update(e, { reference: ref, assigned_provider: Y, fare_reconfirmed: true });
  assert.equal(r.status, 200);
  const b = row(e, ref);
  assert.equal(b.assigned_provider, Y);
  assert.equal(b.operator_accepted, 0);
  assert.equal(b.suitability_checked, 0);
  assert.equal(events(e, ref).at(-1).checks_reset, 'operator_changed', 'reset is recorded in the audit trail');
});

test('R2: stale checks carried over in the same save cannot confirm the new operator', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  const before = row(e, ref);
  // An old form still showing X's ticks: no attestation, or one naming X.
  for (const attest of [{}, { checks_for_provider: X }]) {
    const r = await update(e, {
      reference: ref, status: 'confirmed', assigned_provider: Y, fare_reconfirmed: true,
      operator_accepted: true, suitability_checked: true, ...attest,
    });
    assert.equal(r.status, 400);
    assert.equal(r.data.field, 'operator_accepted');
    assert.match(r.data.error, /operator changed/i);
  }
  const after = row(e, ref);
  assert.equal(after.status, 'quote_supplied');
  assert.equal(after.assigned_provider, X, 'nothing applied');
  assert.equal(after.version, before.version);
});

test('R3: fresh checks for the new operator, with the fare reconfirmed, allow confirmation', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  const r = await update(e, {
    reference: ref, status: 'confirmed', assigned_provider: Y, checks_for_provider: Y,
    operator_accepted: true, suitability_checked: true, fare_reconfirmed: true,
  });
  assert.equal(r.status, 200);
  const b = row(e, ref);
  assert.equal(b.status, 'confirmed');
  assert.equal(b.assigned_provider, Y);
  assert.equal(b.operator_accepted, 1);
  assert.equal(b.suitability_checked, 1);
  assert.equal(events(e, ref).at(-1).fare_reconfirmed, true);
});

test('R4: after reassignment, confirming without new checks is refused; a later fresh save succeeds', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  assert.equal((await update(e, { reference: ref, assigned_provider: Y, fare_reconfirmed: true })).status, 200);
  const refused = await update(e, { reference: ref, status: 'confirmed' });
  assert.equal(refused.status, 400);
  assert.equal(refused.data.field, 'operator_accepted');
  const ok = await update(e, { reference: ref, status: 'confirmed', operator_accepted: true, suitability_checked: true });
  assert.equal(ok.status, 200);
  assert.equal(row(e, ref).assigned_provider, Y);
});

test('R5: the fare agreed with the previous operator must be reconfirmed or re-entered', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  const refused = await update(e, { reference: ref, assigned_provider: Y });
  assert.equal(refused.status, 400);
  assert.equal(refused.data.field, 'approved_fare_fjd');
  assert.equal(row(e, ref).assigned_provider, X);
  // Re-entering the same fare is not a reconfirmation; it must be explicit.
  assert.equal((await update(e, { reference: ref, assigned_provider: Y, approved_fare_fjd: 150 })).status, 400);
  // A new fare from the new operator counts as reconfirmed.
  assert.equal((await update(e, { reference: ref, assigned_provider: Y, approved_fare_fjd: 175 })).status, 200);
  const b = row(e, ref);
  assert.equal(b.approved_fare_fjd, 175);
  assert.equal(b.operator_accepted, 0);
});

test('R6: a stale staff edit loaded before the reassignment is rejected (409) and changes nothing', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  const staleVersion = row(e, ref).version;      // staff A opens the booking (operator X, checks ticked)
  assert.equal((await update(e, { reference: ref, assigned_provider: Y, fare_reconfirmed: true })).status, 200); // staff B reassigns
  const stale = await update(e, {                 // staff A saves the old form and tries to confirm
    reference: ref, expected_version: staleVersion, status: 'confirmed', assigned_provider: X,
    checks_for_provider: X, operator_accepted: true, suitability_checked: true,
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.field, 'expected_version');
  const b = row(e, ref);
  assert.equal(b.status, 'quote_supplied');
  assert.equal(b.assigned_provider, Y);
  assert.equal(b.operator_accepted, 0);
  assert.equal(b.suitability_checked, 0);
});

test('R7: two staff editing at once — the reassignment and a stale confirmation cannot both apply', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  const v = row(e, ref).version;
  const [a, b] = await Promise.all([
    update(e, { reference: ref, expected_version: v, assigned_provider: Y, fare_reconfirmed: true }),
    update(e, { reference: ref, expected_version: v, status: 'confirmed' }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const r = row(e, ref);
  assert.equal(r.version, v + 1);
  if (r.status === 'confirmed') {
    assert.equal(r.assigned_provider, X, 'confirmed with the checked operator');
    assert.equal(r.operator_accepted, 1);
  } else {
    assert.equal(r.assigned_provider, Y);
    assert.equal(r.operator_accepted, 0, 'reassigned with checks cleared');
  }
});

test('R8: checks cannot be recorded without an operator, and removing the operator clears them', async () => {
  const e = env();
  const ref = await booking(e);
  const r = await update(e, { reference: ref, operator_accepted: true, suitability_checked: true });
  assert.equal(r.status, 400);
  assert.equal(r.data.field, 'assigned_provider');
  const ref2 = await checkedWithX(e);
  assert.equal((await update(e, { reference: ref2, assigned_provider: '' })).status, 200);
  const b = row(e, ref2);
  assert.equal(b.assigned_provider, null);
  assert.equal(b.operator_accepted, 0);
  assert.equal(b.suitability_checked, 0);
});

test('R9: unchanged operator keeps its checks; first assignment with fresh checks still confirms in one save', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  assert.equal((await update(e, { reference: ref, assigned_provider: X, ops_notes: 'called operator back' })).status, 200);
  assert.equal(row(e, ref).operator_accepted, 1);
  assert.equal(row(e, ref).suitability_checked, 1);

  const ref2 = await booking(e);
  await update(e, { reference: ref2, status: 'quote_supplied', approved_fare_fjd: 90 });
  const r = await update(e, {
    reference: ref2, status: 'confirmed', assigned_provider: X, checks_for_provider: X,
    operator_accepted: true, suitability_checked: true,
  });
  assert.equal(r.status, 200, 'no fare reconfirmation needed when no operator was assigned before');
});

test('R10: after confirmation the operator stays locked (cancel and re-request to change it)', async () => {
  const e = env();
  const ref = await checkedWithX(e);
  assert.equal((await update(e, { reference: ref, status: 'confirmed' })).status, 200);
  const r = await update(e, {
    reference: ref, assigned_provider: Y, checks_for_provider: Y, operator_accepted: true,
    suitability_checked: true, fare_reconfirmed: true,
  });
  assert.equal(r.status, 409);
  assert.equal(row(e, ref).assigned_provider, X);
});
