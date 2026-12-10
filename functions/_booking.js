// Central accessible-transport booking core.
//
// Used by:
//   functions/api/bookings.js                 public request form (POST)
//   functions/api/bookings/handover.js        records that the customer opened WhatsApp
//   functions/api/admin/bookings.js           admin queue list + update
//   functions/api/admin/bookings/stats.js     daily / monthly totals, conversion, revenue, unmet demand
//   functions/api/admin/bookings/health.js    booking health monitoring
//   functions/api/admin/provider-evidence.js  field-team evidence intake
//
// A stored row is a REQUEST. This module never sets a price, availability
// or confirmation — those are entered by the human operations team.

import { isBookableProviderId, PROVIDERS, PROVIDERS_LAST_REVIEWED } from '../src/data/providers.js';

export const STATUSES = [
  'new', 'acknowledged', 'provider_contacted', 'quote_supplied',
  'confirmed', 'completed', 'paid', 'cancelled',
];
// Allowed status moves. Staying on the same status (editing fields) is always
// allowed. 'paid' is final; a cancelled request can be reopened.
export const TRANSITIONS = {
  new: ['acknowledged', 'provider_contacted', 'quote_supplied', 'cancelled'],
  acknowledged: ['provider_contacted', 'quote_supplied', 'cancelled'],
  provider_contacted: ['quote_supplied', 'cancelled'],
  quote_supplied: ['provider_contacted', 'confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  completed: ['paid'],
  paid: [],
  cancelled: ['acknowledged'],
};

export const CANCEL_REASONS = [
  'customer_cancelled', 'no_suitable_vehicle', 'no_provider_response',
  'price_declined', 'duplicate', 'test', 'other',
];
export const WHEELCHAIR_TYPES = ['none', 'manual_folding', 'manual_rigid', 'power', 'scooter', 'other'];
export const BOARDING_ASSISTANCE = ['none', 'some', 'full_transfer', 'stay_in_chair'];
export const EVIDENCE_LEVELS = ['public_documented', 'operator_confirmed', 'physically_verified'];

const WHEELCHAIR_LABELS = {
  none: 'No wheelchair', manual_folding: 'Manual wheelchair (folding)', manual_rigid: 'Manual wheelchair (rigid)',
  power: 'Power wheelchair', scooter: 'Mobility scooter', other: 'Other mobility aid',
};
const BOARDING_LABELS = {
  none: 'No help needed', some: 'Some help getting in and out',
  full_transfer: 'Full transfer assistance', stay_in_chair: 'Must stay seated in wheelchair (lift needed)',
};

// Fiji has observed no daylight saving since 2022: UTC+12 all year.
const FIJI_OFFSET_MS = 12 * 60 * 60 * 1000;
const DEDUPE_WINDOW_MINUTES = 15;
const RATE_LIMIT = { maxRequests: 6, windowMinutes: 60 };

export class BookingError extends Error {
  constructor(message, status = 400, field = null) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

// ── Responses ────────────────────────────────────────────────────────────────
// Booking data is personal: never cacheable, never cross-origin readable.
export function privateJson(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

export function errorResponse(e) {
  if (e instanceof BookingError) return privateJson({ error: e.message, field: e.field }, e.status);
  console.error('booking error', e && e.message);
  return privateJson({ error: 'Something went wrong saving your request. Please try again.' }, 500);
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function str(v, { field, min = 0, max, required = false }) {
  const s = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : (v == null ? '' : String(v).trim());
  if (!s) {
    if (required) throw new BookingError(`${field} is required`, 400, field);
    return null;
  }
  if (s.length < min) throw new BookingError(`${field} is too short`, 400, field);
  if (max && s.length > max) throw new BookingError(`${field} is too long (max ${max} characters)`, 400, field);
  return s;
}

function longText(v, field, max) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string') throw new BookingError(`${field} must be text`, 400, field);
  const s = v.trim();
  if (!s) return null;
  if (s.length > max) throw new BookingError(`${field} is too long (max ${max} characters)`, 400, field);
  return s;
}

function oneOf(v, list, field) {
  if (!list.includes(v)) throw new BookingError(`${field} is not a valid option`, 400, field);
  return v;
}

export function fijiToday(nowMs = Date.now()) {
  return new Date(nowMs + FIJI_OFFSET_MS).toISOString().slice(0, 10);
}

function validDate(v, field) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BookingError(`${field} must be a date (YYYY-MM-DD)`, 400, field);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new BookingError(`${field} is not a real date`, 400, field);
  return v;
}

function validTime(v, field) {
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new BookingError(`${field} must be a time (HH:MM)`, 400, field);
  return v;
}

function addYears(dateStr, years) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
}

// WhatsApp numbers are stored as international digits without '+'.
// A 7-digit number is treated as a Fiji local number (country code 679).
export function normaliseWhatsApp(v) {
  if (typeof v !== 'string' && typeof v !== 'number') throw new BookingError('WhatsApp number is required', 400, 'whatsapp');
  let digits = String(v).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  digits = digits.replace(/\D/g, '');
  if (digits.length === 7) digits = `679${digits}`;
  if (digits.length < 8 || digits.length > 15) {
    throw new BookingError('Enter your WhatsApp number with country code, e.g. +61 412 345 678', 400, 'whatsapp');
  }
  return digits;
}

function validEmail(v) {
  const s = str(v, { field: 'email', max: 254, required: true }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) throw new BookingError('Enter a valid email address', 400, 'email');
  return s;
}

// Reference: FB-YYMMDD-XXXXX using an alphabet without look-alike characters.
const REF_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function generateReference(nowMs = Date.now()) {
  const day = fijiToday(nowMs).slice(2).replace(/-/g, '');
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  let suffix = '';
  for (const b of bytes) suffix += REF_ALPHABET[b % REF_ALPHABET.length];
  return `FB-${day}-${suffix}`;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

// ── Validation of the public request ─────────────────────────────────────────
export function validateBookingInput(body, nowMs = Date.now()) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BookingError('Invalid request');

  // Honeypot: real people never see or fill this field.
  if (body.company) throw new BookingError('Request rejected', 400, 'company');

  if (body.consent !== true) {
    throw new BookingError('Please agree that we can use your details to arrange this transport', 400, 'consent');
  }

  const idem = body.idempotency_key;
  if (typeof idem !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(idem)) {
    throw new BookingError('Invalid form session — please reload the page', 400, 'idempotency_key');
  }

  const today = fijiToday(nowMs);
  const latest = addYears(today, 2);

  const travel_date = validDate(body.travel_date, 'travel_date');
  if (travel_date < today) throw new BookingError('Travel date is in the past', 400, 'travel_date');
  if (travel_date > latest) throw new BookingError('Travel date is more than 2 years away', 400, 'travel_date');
  const travel_time = validTime(body.travel_time, 'travel_time');

  const trip_type = oneOf(body.trip_type, ['one_way', 'return'], 'trip_type');
  let return_date = null;
  let return_time = null;
  if (trip_type === 'return') {
    return_date = validDate(body.return_date, 'return_date');
    return_time = validTime(body.return_time, 'return_time');
    if (`${return_date}T${return_time}` <= `${travel_date}T${travel_time}`) {
      throw new BookingError('Return must be after the outbound journey', 400, 'return_date');
    }
    if (return_date > latest) throw new BookingError('Return date is more than 2 years away', 400, 'return_date');
  }

  const passengers = Number(body.passengers);
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 30) {
    throw new BookingError('Passengers must be between 1 and 30', 400, 'passengers');
  }

  let preferred_provider = null;
  if (body.preferred_provider) {
    if (!isBookableProviderId(body.preferred_provider)) throw new BookingError('Unknown provider', 400, 'preferred_provider');
    preferred_provider = body.preferred_provider;
  }

  let source_path = null;
  if (typeof body.source_path === 'string' && /^\/[\w\-/.?=&%]{0,199}$/.test(body.source_path)) {
    source_path = body.source_path;
  }

  return {
    idempotency_key: idem,
    pickup: str(body.pickup, { field: 'pickup', min: 2, max: 200, required: true }),
    destination: str(body.destination, { field: 'destination', min: 2, max: 200, required: true }),
    travel_date, travel_time, trip_type, return_date, return_time, passengers,
    wheelchair_type: oneOf(body.wheelchair_type, WHEELCHAIR_TYPES, 'wheelchair_type'),
    boarding_assistance: oneOf(body.boarding_assistance, BOARDING_ASSISTANCE, 'boarding_assistance'),
    accessibility_needs: longText(body.accessibility_needs, 'accessibility_needs', 1000),
    customer_name: str(body.customer_name, { field: 'customer_name', min: 2, max: 100, required: true }),
    whatsapp: normaliseWhatsApp(body.whatsapp),
    email: validEmail(body.email),
    notes: longText(body.notes, 'notes', 1000),
    preferred_provider,
    source_path,
  };
}

// ── WhatsApp handover ────────────────────────────────────────────────────────
export function opsWhatsAppNumber(env) {
  const n = String(env.OPS_WHATSAPP_NUMBER || '').replace(/\D/g, '');
  return n.length >= 8 && n.length <= 15 ? n : null;
}

export function buildWhatsAppUrl(env, b) {
  const number = opsWhatsAppNumber(env);
  if (!number) return null;
  const lines = [
    `Bula! FijiBoundless transport request ${b.reference}`,
    `Pickup: ${b.pickup}`,
    `Destination: ${b.destination}`,
    `Date/time: ${b.travel_date} ${b.travel_time}`,
    b.trip_type === 'return' ? `Return: ${b.return_date} ${b.return_time}` : 'Trip: one way',
    `Passengers: ${b.passengers}`,
    `Mobility: ${WHEELCHAIR_LABELS[b.wheelchair_type] || b.wheelchair_type}`,
    `Boarding: ${BOARDING_LABELS[b.boarding_assistance] || b.boarding_assistance}`,
    `Name: ${b.customer_name}`,
  ];
  return `https://wa.me/${number}?text=${encodeURIComponent(lines.join('\n'))}`;
}

// Preview deployments must never write customer data into the production
// database. A preview may only accept bookings once wrangler.toml binds it to
// a separate preview D1 database and sets PREVIEW_DB_ISOLATED = "true".
export function assertWritableEnvironment(env) {
  if (env.ENVIRONMENT === 'preview' && env.PREVIEW_DB_ISOLATED !== 'true') {
    throw new BookingError('Booking is disabled on this preview until an isolated preview database is configured.', 503);
  }
}

async function findByIdempotencyKey(env, key) {
  return env.DB.prepare('SELECT * FROM transport_bookings WHERE idempotency_key = ?').bind(key).first();
}

function publicResult(env, row, duplicate) {
  return {
    reference: row.reference,
    handover_token: row.handover_token,
    whatsapp_url: buildWhatsAppUrl(env, row),
    duplicate,
    status: 'request_received',
  };
}

// ── Create ───────────────────────────────────────────────────────────────────
// Durable save first; the WhatsApp link is only returned after the row exists.
export async function createBooking(env, request, body, { nowMs = Date.now(), rateLimit } = {}) {
  assertWritableEnvironment(env);
  const input = validateBookingInput(body, nowMs);

  // 1. Same form session submitted again (double click, retry, back button).
  const sameSession = await findByIdempotencyKey(env, input.idempotency_key);
  if (sameSession) return { status: 200, body: publicResult(env, sameSession, true) };

  // 2. Exact retry of the same journey from a new tab or refreshed form. Every
  //    journey field must match, so distinct destinations, return legs or
  //    party sizes are always stored as separate requests.
  const recent = await env.DB.prepare(
    `SELECT * FROM transport_bookings
      WHERE whatsapp = ? AND travel_date = ? AND travel_time = ?
        AND lower(pickup) = lower(?) AND lower(destination) = lower(?)
        AND trip_type = ? AND IFNULL(return_date, '') = ? AND IFNULL(return_time, '') = ?
        AND passengers = ? AND wheelchair_type = ?
        AND status != 'cancelled'
        AND created_at > datetime('now', ?)
      ORDER BY id DESC LIMIT 1`
  ).bind(input.whatsapp, input.travel_date, input.travel_time, input.pickup, input.destination,
    input.trip_type, input.return_date || '', input.return_time || '', input.passengers, input.wheelchair_type,
    `-${DEDUPE_WINDOW_MINUTES} minutes`).first();
  if (recent) return { status: 200, body: publicResult(env, recent, true) };

  // 3. Abuse protection (after de-duplication, so honest retries don't count).
  if (rateLimit) {
    const { allowed } = await rateLimit(env, request, 'bookings', RATE_LIMIT);
    if (!allowed) throw new BookingError('Too many requests from this connection. Please message us on WhatsApp instead.', 429);
  }

  const handover_token = randomToken();
  for (let attempt = 0; attempt < 4; attempt++) {
    const reference = generateReference(nowMs);
    try {
      const res = await env.DB.prepare(
        `INSERT INTO transport_bookings (
           reference, idempotency_key, handover_token,
           pickup, destination, travel_date, travel_time, trip_type, return_date, return_time, passengers,
           wheelchair_type, boarding_assistance, accessibility_needs,
           customer_name, whatsapp, email, notes, preferred_provider, source_path
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(idempotency_key) DO NOTHING`
      ).bind(
        reference, input.idempotency_key, handover_token,
        input.pickup, input.destination, input.travel_date, input.travel_time, input.trip_type,
        input.return_date, input.return_time, input.passengers,
        input.wheelchair_type, input.boarding_assistance, input.accessibility_needs,
        input.customer_name, input.whatsapp, input.email, input.notes, input.preferred_provider, input.source_path,
      ).run();

      const row = await findByIdempotencyKey(env, input.idempotency_key);
      if (!row) throw new Error('booking row missing after insert');
      // changes === 0 means a concurrent submit of the same session won the race.
      const duplicate = !(res.meta && res.meta.changes > 0) || row.reference !== reference;
      if (!duplicate) {
        await env.DB.prepare(
          `INSERT INTO transport_booking_events (booking_id, from_status, to_status, changed_by, detail)
           VALUES (?, NULL, 'new', 'customer', ?)`
        ).bind(row.id, JSON.stringify({ source_path: input.source_path, preferred_provider: input.preferred_provider })).run();
      }
      return { status: duplicate ? 200 : 201, body: publicResult(env, row, duplicate) };
    } catch (e) {
      // Reference collision (astronomically rare): try a new reference.
      if (/UNIQUE constraint failed: transport_bookings\.reference/.test(String(e && e.message))) continue;
      throw e;
    }
  }
  throw new Error('could not allocate a unique booking reference');
}

export async function recordHandover(env, body) {
  const reference = typeof body?.reference === 'string' ? body.reference : '';
  const token = typeof body?.handover_token === 'string' ? body.handover_token : '';
  if (!/^FB-\d{6}-[2-9A-HJKMNP-Z]{5}$/.test(reference) || !/^[0-9a-f]{36}$/.test(token)) {
    throw new BookingError('Invalid handover', 400);
  }
  const res = await env.DB.prepare(
    `UPDATE transport_bookings
        SET whatsapp_opened_at = COALESCE(whatsapp_opened_at, datetime('now'))
      WHERE reference = ? AND handover_token = ?`
  ).bind(reference, token).run();
  if (!res.meta || res.meta.changes === 0) throw new BookingError('Booking not found', 404);
  return { ok: true };
}

// ── Admin: queue ─────────────────────────────────────────────────────────────
const ADMIN_COLUMNS = `id, reference, pickup, destination, travel_date, travel_time, trip_type, return_date, return_time,
  passengers, wheelchair_type, boarding_assistance, accessibility_needs, customer_name, whatsapp, email, notes,
  preferred_provider, source_path, status, cancel_reason, assigned_provider, approved_fare_fjd, platform_revenue_fjd,
  ops_notes, whatsapp_opened_at, version, erased_at, created_at, updated_at`;

export async function listBookings(env, { status, limit = 50, offset = 0, q } = {}) {
  const where = [];
  const binds = [];
  if (status === 'all') status = undefined;
  if (status === 'open') {
    where.push(`status IN ('new','acknowledged','provider_contacted','quote_supplied','confirmed')`);
  } else if (status) {
    oneOf(status, STATUSES, 'status');
    where.push('status = ?'); binds.push(status);
  }
  if (q) {
    const term = `%${String(q).slice(0, 60)}%`;
    where.push('(reference LIKE ? OR customer_name LIKE ? OR whatsapp LIKE ? OR email LIKE ?)');
    binds.push(term, term, term, term);
  }
  const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
  const off = Math.max(parseInt(offset, 10) || 0, 0);
  const sql = `SELECT ${ADMIN_COLUMNS} FROM transport_bookings
               ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY CASE status WHEN 'new' THEN 0 ELSE 1 END, created_at DESC
               LIMIT ? OFFSET ?`;
  const { results } = await env.DB.prepare(sql).bind(...binds, lim, off).all();
  return { bookings: results || [], limit: lim, offset: off };
}

function money(v, field) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw new BookingError(`${field} must be a number between 0 and 100000`, 400, field);
  return Math.round(n * 100) / 100;
}

// Status changes carry guardrails so the queue can never show a confirmed or
// paid booking without the human-entered facts behind it.
export async function updateBooking(env, body) {
  const reference = typeof body?.reference === 'string' ? body.reference : '';
  const row = await env.DB.prepare('SELECT * FROM transport_bookings WHERE reference = ?').bind(reference).first();
  if (!row) throw new BookingError('Booking not found', 404);
  if (row.erased_at) throw new BookingError('Personal details were erased; this booking can no longer be edited', 409);

  // Optimistic concurrency: the editor must have seen the current version.
  const expected = Number(body.expected_version);
  if (!Number.isInteger(expected) || expected < 0) {
    throw new BookingError('expected_version is required — reload the queue and try again', 400, 'expected_version');
  }
  if (expected !== row.version) {
    throw new BookingError('Someone else updated this booking. Reload it to see their change, then try again.', 409, 'expected_version');
  }

  const next = { ...row };
  const changed = {};
  const set = (k, v) => { if (v !== undefined && v !== row[k]) { next[k] = v; changed[k] = v; } };

  if (body.status !== undefined) {
    const to = oneOf(body.status, STATUSES, 'status');
    if (to !== row.status && !TRANSITIONS[row.status].includes(to)) {
      throw new BookingError(`Cannot move from "${row.status.replace(/_/g, ' ')}" to "${to.replace(/_/g, ' ')}"`, 409, 'status');
    }
    set('status', to);
  }
  if (body.cancel_reason !== undefined) set('cancel_reason', body.cancel_reason ? oneOf(body.cancel_reason, CANCEL_REASONS, 'cancel_reason') : null);
  if (body.assigned_provider !== undefined) set('assigned_provider', longText(body.assigned_provider, 'assigned_provider', 100));
  set('approved_fare_fjd', money(body.approved_fare_fjd, 'approved_fare_fjd'));
  set('platform_revenue_fjd', money(body.platform_revenue_fjd, 'platform_revenue_fjd'));
  if (body.ops_notes !== undefined) set('ops_notes', longText(body.ops_notes, 'ops_notes', 4000));

  // A cancel reason only makes sense on a cancelled booking.
  if (next.status !== 'cancelled' && next.cancel_reason) {
    next.cancel_reason = null;
    if (row.cancel_reason) changed.cancel_reason = null; else delete changed.cancel_reason;
  }

  const needFare = ['quote_supplied', 'confirmed', 'completed', 'paid'];
  const needProvider = ['confirmed', 'completed', 'paid'];
  if (needFare.includes(next.status) && next.approved_fare_fjd == null) {
    throw new BookingError(`Enter the approved fare before marking "${next.status.replace('_', ' ')}"`, 400, 'approved_fare_fjd');
  }
  if (needProvider.includes(next.status) && !next.assigned_provider) {
    throw new BookingError(`Assign a provider before marking "${next.status}"`, 400, 'assigned_provider');
  }
  if (next.status === 'paid' && next.platform_revenue_fjd == null) {
    throw new BookingError('Enter the actual platform revenue before marking paid', 400, 'platform_revenue_fjd');
  }
  if (next.status === 'cancelled' && !next.cancel_reason) {
    throw new BookingError('Choose a cancellation reason', 400, 'cancel_reason');
  }

  if (Object.keys(changed).length === 0) return { booking: row, changed: false };

  const changedBy = longText(body.changed_by, 'changed_by', 60) || 'admin';
  // One transaction: the update only applies if the version is unchanged, and
  // the audit row is only written if that update applied (changes() = 1).
  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE transport_bookings
          SET status = ?, cancel_reason = ?, assigned_provider = ?, approved_fare_fjd = ?,
              platform_revenue_fjd = ?, ops_notes = ?, version = version + 1, updated_at = datetime('now')
        WHERE id = ? AND version = ?`
    ).bind(next.status, next.cancel_reason, next.assigned_provider, next.approved_fare_fjd,
      next.platform_revenue_fjd, next.ops_notes, row.id, expected),
    env.DB.prepare(
      `INSERT INTO transport_booking_events (booking_id, from_status, to_status, changed_by, detail)
       SELECT ?, ?, ?, ?, ? WHERE changes() = 1`
    ).bind(row.id, row.status, next.status, changedBy, JSON.stringify(changed)),
  ]);
  if (!results[0].meta || results[0].meta.changes !== 1) {
    throw new BookingError('Someone else updated this booking. Reload it to see their change, then try again.', 409, 'expected_version');
  }

  const updated = await env.DB.prepare(`SELECT ${ADMIN_COLUMNS} FROM transport_bookings WHERE id = ?`).bind(row.id).first();
  return { booking: updated, changed: true };
}

// Privacy: erase a customer's personal details on request. The anonymous
// journey, status and money fields stay so trial metrics remain correct.
export async function eraseBookingPersonalData(env, body) {
  const reference = typeof body?.reference === 'string' ? body.reference : '';
  if (body?.confirm !== 'ERASE') throw new BookingError('Type ERASE to confirm', 400, 'confirm');
  const changedBy = longText(body?.changed_by, 'changed_by', 60) || 'admin';
  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE transport_bookings
          SET customer_name = '[erased]', whatsapp = '[erased]', email = '[erased]',
              notes = NULL, accessibility_needs = NULL, ops_notes = NULL, source_path = NULL,
              handover_token = 'erased', erased_at = datetime('now'),
              version = version + 1, updated_at = datetime('now')
        WHERE reference = ? AND erased_at IS NULL`
    ).bind(reference),
    env.DB.prepare(
      `INSERT INTO transport_booking_events (booking_id, from_status, to_status, changed_by, detail)
       SELECT id, status, status, ?, '{"erased":true}' FROM transport_bookings WHERE reference = ? AND changes() = 1`
    ).bind(changedBy, reference),
    // Event details can contain ops notes typed by staff; clear them too.
    env.DB.prepare(
      `UPDATE transport_booking_events SET detail = '{"redacted":true}'
        WHERE booking_id = (SELECT id FROM transport_bookings WHERE reference = ?) AND detail NOT LIKE '{"erased"%'`
    ).bind(reference),
  ]);
  if (!results[0].meta || results[0].meta.changes !== 1) throw new BookingError('Booking not found or already erased', 404);
  return { erased: true, reference };
}

export async function bookingEvents(env, reference) {
  const { results } = await env.DB.prepare(
    `SELECT e.from_status, e.to_status, e.changed_by, e.detail, e.created_at
       FROM transport_booking_events e JOIN transport_bookings b ON b.id = e.booking_id
      WHERE b.reference = ? ORDER BY e.id DESC LIMIT 100`
  ).bind(reference).all();
  return results || [];
}

// ── Admin: totals ────────────────────────────────────────────────────────────
// Dates are grouped in Fiji time (UTC+12). Conversion excludes test and
// duplicate cancellations so they don't distort demand.
export async function bookingStats(env) {
  const won = `status IN ('confirmed','completed','paid')`;
  const real = `NOT (status = 'cancelled' AND cancel_reason IN ('test','duplicate'))`;
  const unmet = `status = 'cancelled' AND cancel_reason IN ('no_suitable_vehicle','no_provider_response')`;
  const day = `date(created_at, '+12 hours')`;
  const month = `strftime('%Y-%m', created_at, '+12 hours')`;

  const [totals, response, daily, monthly, byStatus, byMobility, topRoutes] = await Promise.all([
    env.DB.prepare(`SELECT
        SUM(CASE WHEN ${real} THEN 1 ELSE 0 END) AS requests,
        SUM(CASE WHEN ${won} THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN ${unmet} THEN 1 ELSE 0 END) AS unmet_demand,
        SUM(CASE WHEN status = 'new' AND created_at < datetime('now','-48 hours') THEN 1 ELSE 0 END) AS stale_new,
        SUM(CASE WHEN whatsapp_opened_at IS NOT NULL THEN 1 ELSE 0 END) AS whatsapp_opened,
        ROUND(SUM(CASE WHEN status = 'paid' THEN COALESCE(platform_revenue_fjd,0) ELSE 0 END), 2) AS revenue_fjd,
        ROUND(SUM(CASE WHEN ${won} THEN COALESCE(approved_fare_fjd,0) ELSE 0 END), 2) AS confirmed_fares_fjd
      FROM transport_bookings`).first(),
    env.DB.prepare(`SELECT ROUND(AVG((julianday(first_move) - julianday(b.created_at)) * 24), 1) AS avg_hours, COUNT(*) AS n
      FROM transport_bookings b
      JOIN (SELECT booking_id, MIN(created_at) AS first_move FROM transport_booking_events
             WHERE from_status = 'new' AND to_status != 'new' GROUP BY booking_id) e ON e.booking_id = b.id
      WHERE ${real.replace(/status/g, 'b.status').replace(/cancel_reason/g, 'b.cancel_reason')}`).first(),
    env.DB.prepare(`SELECT ${day} AS period, COUNT(*) AS requests,
        SUM(CASE WHEN ${won} THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN ${unmet} THEN 1 ELSE 0 END) AS unmet_demand,
        ROUND(SUM(CASE WHEN status = 'paid' THEN COALESCE(platform_revenue_fjd,0) ELSE 0 END), 2) AS revenue_fjd
      FROM transport_bookings WHERE ${real} AND created_at >= datetime('now','-31 days')
      GROUP BY period ORDER BY period DESC`).all(),
    env.DB.prepare(`SELECT ${month} AS period, COUNT(*) AS requests,
        SUM(CASE WHEN ${won} THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN ${unmet} THEN 1 ELSE 0 END) AS unmet_demand,
        ROUND(SUM(CASE WHEN status = 'paid' THEN COALESCE(platform_revenue_fjd,0) ELSE 0 END), 2) AS revenue_fjd
      FROM transport_bookings WHERE ${real} AND created_at >= datetime('now','-366 days')
      GROUP BY period ORDER BY period DESC`).all(),
    env.DB.prepare(`SELECT status, COUNT(*) AS n FROM transport_bookings GROUP BY status`).all(),
    env.DB.prepare(`SELECT wheelchair_type, COUNT(*) AS n FROM transport_bookings WHERE ${real} GROUP BY wheelchair_type ORDER BY n DESC`).all(),
    env.DB.prepare(`SELECT pickup, destination, COUNT(*) AS n,
        SUM(CASE WHEN ${unmet} THEN 1 ELSE 0 END) AS unmet
      FROM transport_bookings WHERE ${real}
      GROUP BY lower(pickup), lower(destination) ORDER BY n DESC LIMIT 10`).all(),
  ]);

  const requests = totals?.requests || 0;
  const confirmed = totals?.confirmed || 0;
  const withRate = rows => (rows.results || []).map(r => ({
    ...r, conversion: r.requests ? Math.round((r.confirmed / r.requests) * 1000) / 10 : 0,
  }));

  return {
    totals: {
      requests,
      confirmed,
      conversion_percent: requests ? Math.round((confirmed / requests) * 1000) / 10 : 0,
      revenue_fjd: totals?.revenue_fjd || 0,
      confirmed_fares_fjd: totals?.confirmed_fares_fjd || 0,
      unmet_demand: totals?.unmet_demand || 0,
      stale_new: totals?.stale_new || 0,
      whatsapp_opened: totals?.whatsapp_opened || 0,
      avg_hours_to_first_action: response?.avg_hours ?? null,
      actioned_requests: response?.n || 0,
    },
    daily: withRate(daily),
    monthly: withRate(monthly),
    by_status: byStatus.results || [],
    by_mobility: byMobility.results || [],
    top_routes: topRoutes.results || [],
    timezone: 'Fiji (UTC+12)',
  };
}

// ── Admin: health ────────────────────────────────────────────────────────────
export async function bookingHealth(env, nowMs = Date.now()) {
  const checks = [];
  let dbOk = false;
  let row = null;
  try {
    row = await env.DB.prepare(`SELECT
        MAX(created_at) AS last_request_at,
        SUM(CASE WHEN status = 'new' AND created_at < datetime('now','-2 hours') THEN 1 ELSE 0 END) AS unacknowledged_2h,
        SUM(CASE WHEN status IN ('new','acknowledged','provider_contacted','quote_supplied') THEN 1 ELSE 0 END) AS open_requests,
        SUM(CASE WHEN status = 'confirmed' AND travel_date < date('now','+12 hours') THEN 1 ELSE 0 END) AS past_trips_not_closed
      FROM transport_bookings`).first();
    dbOk = true;
  } catch (e) {
    checks.push({ check: 'database', ok: false, detail: 'transport_bookings not readable — has migration 009 been applied?' });
  }
  if (dbOk) {
    checks.push({ check: 'database', ok: true, detail: 'transport_bookings readable' });
    checks.push({ check: 'unacknowledged_over_2h', ok: (row.unacknowledged_2h || 0) === 0, detail: `${row.unacknowledged_2h || 0} new requests waiting more than 2 hours` });
    checks.push({ check: 'past_trips_not_closed', ok: (row.past_trips_not_closed || 0) === 0, detail: `${row.past_trips_not_closed || 0} confirmed trips with a past date still not completed` });
  }

  checks.push({
    check: 'whatsapp_handover',
    ok: Boolean(opsWhatsAppNumber(env)),
    detail: opsWhatsAppNumber(env) ? 'Operations WhatsApp number configured' : 'OPS_WHATSAPP_NUMBER not set — customers get the reference but no WhatsApp button',
  });
  checks.push({
    check: 'preview_isolation',
    ok: env.ENVIRONMENT !== 'preview' || env.PREVIEW_DB_ISOLATED === 'true',
    detail: env.ENVIRONMENT === 'preview' && env.PREVIEW_DB_ISOLATED !== 'true'
      ? 'Preview has no isolated database; booking writes are blocked here' : 'OK',
  });

  const staleProviders = PROVIDERS
    .filter(p => p.listing === 'directory' || p.listing === 'lead')
    .filter(p => (nowMs - new Date(`${p.lastReviewed}T00:00:00Z`).getTime()) / 86400000 > 90)
    .map(p => p.id);
  checks.push({
    check: 'provider_freshness',
    ok: staleProviders.length === 0,
    detail: staleProviders.length ? `Provider listings older than 90 days: ${staleProviders.join(', ')}` : `Provider registry reviewed ${PROVIDERS_LAST_REVIEWED}`,
  });

  return {
    ok: checks.every(c => c.ok),
    environment: env.ENVIRONMENT || 'unknown',
    last_request_at: row?.last_request_at || null,
    open_requests: row?.open_requests || 0,
    checks,
  };
}

// ── Admin: provider evidence from the field team ─────────────────────────────
export async function addProviderEvidence(env, body) {
  const provider_id = str(body?.provider_id, { field: 'provider_id', min: 2, max: 80, required: true });
  const evidence_level = oneOf(body?.evidence_level, EVIDENCE_LEVELS, 'evidence_level');
  const field = str(body?.field, { field: 'field', min: 2, max: 80, required: true });
  const value = longText(body?.value, 'value', 2000);
  if (!value) throw new BookingError('value is required', 400, 'value');
  let photo_urls = null;
  if (body?.photo_urls != null && body.photo_urls !== '') {
    const list = Array.isArray(body.photo_urls) ? body.photo_urls : String(body.photo_urls).split(/\s*[\n,]\s*/);
    const clean = list.map(u => String(u).trim()).filter(Boolean);
    if (clean.length > 20 || clean.some(u => !/^https:\/\/\S{4,500}$/.test(u))) {
      throw new BookingError('photo_urls must be up to 20 https links', 400, 'photo_urls');
    }
    photo_urls = clean.length ? JSON.stringify(clean) : null;
  }
  if (photo_urls && !longText(body?.image_rights, 'image_rights', 500)) {
    throw new BookingError('Record who owns the photos and what use was permitted', 400, 'image_rights');
  }
  if (evidence_level === 'physically_verified' && !longText(body?.inspector_name, 'inspector_name', 100)) {
    throw new BookingError('Physical verification needs the inspector name', 400, 'inspector_name');
  }
  const source_url = longText(body?.source_url, 'source_url', 500);
  if (source_url && !/^https?:\/\/\S+$/.test(source_url)) throw new BookingError('source_url must be a link', 400, 'source_url');
  const inspected_at = body?.inspected_at ? validDate(body.inspected_at, 'inspected_at') : null;

  const res = await env.DB.prepare(
    `INSERT INTO provider_evidence (provider_id, evidence_level, field, value, source_url, photo_urls, image_rights, inspector_name, inspected_at, notes)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).bind(provider_id, evidence_level, field, value, source_url, photo_urls,
    longText(body?.image_rights, 'image_rights', 500), longText(body?.inspector_name, 'inspector_name', 100),
    inspected_at, longText(body?.notes, 'notes', 2000)).run();
  return { evidence_id: res.meta.last_row_id };
}

export async function listProviderEvidence(env, providerId) {
  const sql = providerId
    ? 'SELECT * FROM provider_evidence WHERE provider_id = ? ORDER BY id DESC LIMIT 200'
    : 'SELECT * FROM provider_evidence ORDER BY id DESC LIMIT 200';
  const stmt = providerId ? env.DB.prepare(sql).bind(providerId) : env.DB.prepare(sql);
  const { results } = await stmt.all();
  return results || [];
}
