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
import { QUEUE_CEO_SUMMARY_SQL, notificationHealth } from './_notify.js';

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

  // Honeypot: a hidden field real people never see. `company` is the older
  // field name, still rejected for scripts that post it directly.
  if (body.hp_field) throw new BookingError('Request not sent — please press Send again', 400, 'hp_field');
  if (body.company) throw new BookingError('Request not sent — please press Send again', 400, 'company');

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
    ...attributionFields(body),
  };
}

// Booking attribution (growth reporting). Optional and never blocks a booking:
// anything not matching these exact shapes is dropped. Channel values mirror
// src/lib/attribution.js (categories or a sanitised host, never a full URL).
export const ENTRY_CHANNEL_RE = /^(direct|internal|google|bing|other_search|ai_assistant|social|fijidash|vakaviti|utm:[a-z0-9._-]{1,40}|referral:[a-z0-9._-]{1,50})$/;
const ENTRY_PATH_RE = /^\/[A-Za-z0-9\-/._]{0,119}$/;
const CTA_RE = /^[a-z_]{1,20}$/;
export function attributionFields(body) {
  return {
    entry_channel: typeof body.entry_channel === 'string' && ENTRY_CHANNEL_RE.test(body.entry_channel) ? body.entry_channel : null,
    entry_path: typeof body.entry_path === 'string' && ENTRY_PATH_RE.test(body.entry_path) ? body.entry_path : null,
    cta: typeof body.cta === 'string' && CTA_RE.test(body.cta) ? body.cta : null,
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

// Owner response: only the browser session that created the booking (it holds
// the idempotency key) ever receives the reference, handover token or a
// WhatsApp link built from the stored booking.
function ownerResult(env, row, duplicate) {
  return {
    reference: row.reference,
    handover_token: row.handover_token,
    whatsapp_url: buildWhatsAppUrl(env, row),
    duplicate,
    status: 'request_received',
  };
}

// Non-owner response: the same journey was already received from this WhatsApp
// number in another session. Nothing stored is disclosed — no reference, token
// or stored name; the WhatsApp link uses only what this submitter typed.
function alreadyReceivedResult(env, input) {
  return {
    reference: null,
    handover_token: null,
    whatsapp_url: buildWhatsAppUrl(env, { ...input, reference: '(already received)' }),
    duplicate: true,
    status: 'already_received',
  };
}

// Stable fingerprint of one journey from one person. Two requests with the same
// fingerprint inside the dedupe window are the same request.
export async function journeyFingerprint(input) {
  const norm = v => (v == null ? '' : String(v).trim().toLowerCase().replace(/\s+/g, ' '));
  const parts = [input.whatsapp, input.pickup, input.destination, input.travel_date, input.travel_time,
    input.trip_type, input.return_date, input.return_time, input.passengers, input.wheelchair_type].map(norm);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\u001f')));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

const RECENT_SAME_JOURNEY = `SELECT 1 FROM transport_bookings
   WHERE journey_fingerprint = ? AND status != 'cancelled' AND created_at > datetime('now', ?)`;

// ── Create ───────────────────────────────────────────────────────────────────
// Durable save first; the WhatsApp link is only returned after the row exists.
export async function createBooking(env, request, body, { nowMs = Date.now(), rateLimit } = {}) {
  assertWritableEnvironment(env);
  const input = validateBookingInput(body, nowMs);
  const fingerprint = await journeyFingerprint(input);
  const dedupeWindow = `-${DEDUPE_WINDOW_MINUTES} minutes`;

  // 1. Same form session submitted again (double click, retry, back button).
  const sameSession = await findByIdempotencyKey(env, input.idempotency_key);
  if (sameSession) return { status: 200, body: ownerResult(env, sameSession, true) };

  // 2. Cheap pre-check so honest re-submits from a new tab don't use up the
  //    rate limit. Not authoritative — the insert below is.
  if (await env.DB.prepare(RECENT_SAME_JOURNEY).bind(fingerprint, dedupeWindow).first()) {
    return { status: 200, body: alreadyReceivedResult(env, input) };
  }

  // 3. Abuse protection.
  if (rateLimit) {
    const { allowed } = await rateLimit(env, request, 'bookings', RATE_LIMIT);
    if (!allowed) throw new BookingError('Too many requests from this connection. Please message us on WhatsApp instead.', 429);
  }

  // 4. Atomic insert. One statement both refuses a second row for this session
  //    (idempotency key UNIQUE) and for this journey (NOT EXISTS on the
  //    fingerprint), so simultaneous retries can never create two requests.
  //    The audit row is written in the same batch, only if the insert applied.
  const handover_token = randomToken();
  for (let attempt = 0; attempt < 4; attempt++) {
    const reference = generateReference(nowMs);
    let results;
    try {
      results = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO transport_bookings (
             reference, idempotency_key, handover_token, journey_fingerprint,
             pickup, destination, travel_date, travel_time, trip_type, return_date, return_time, passengers,
             wheelchair_type, boarding_assistance, accessibility_needs,
             customer_name, whatsapp, email, notes, preferred_provider, source_path
           )
           SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
            WHERE NOT EXISTS (${RECENT_SAME_JOURNEY})
           ON CONFLICT(idempotency_key) DO NOTHING`
        ).bind(
          reference, input.idempotency_key, handover_token, fingerprint,
          input.pickup, input.destination, input.travel_date, input.travel_time, input.trip_type,
          input.return_date, input.return_time, input.passengers,
          input.wheelchair_type, input.boarding_assistance, input.accessibility_needs,
          input.customer_name, input.whatsapp, input.email, input.notes, input.preferred_provider, input.source_path,
          fingerprint, dedupeWindow,
        ),
        env.DB.prepare(
          `INSERT INTO transport_booking_events (booking_id, from_status, to_status, changed_by, detail)
           SELECT id, NULL, 'new', 'customer', ? FROM transport_bookings
            WHERE idempotency_key = ? AND changes() = 1`
        ).bind(JSON.stringify({
          source_path: input.source_path, preferred_provider: input.preferred_provider,
          entry_channel: input.entry_channel, entry_path: input.entry_path, cta: input.cta,
        }), input.idempotency_key),
        // Internal CEO summary alert, queued atomically with the save (applies
        // only when the audit row above did, i.e. a new booking was saved).
        env.DB.prepare(QUEUE_CEO_SUMMARY_SQL).bind(input.idempotency_key),
      ]);
    } catch (e) {
      // Reference collision (astronomically rare): try a new reference.
      if (/UNIQUE constraint failed: transport_bookings\.reference/.test(String(e && e.message))) continue;
      throw e;
    }
    const inserted = results[0].meta && results[0].meta.changes === 1;
    const own = await findByIdempotencyKey(env, input.idempotency_key);
    if (inserted && own) return { status: 201, body: ownerResult(env, own, false) };
    if (own) return { status: 200, body: ownerResult(env, own, true) }; // same session won a race
    return { status: 200, body: alreadyReceivedResult(env, input) };     // another session holds this journey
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
  ops_notes, operator_accepted, suitability_checked, paid_at, whatsapp_opened_at, version, erased_at, created_at, updated_at`;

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
  if (body.operator_accepted !== undefined) set('operator_accepted', body.operator_accepted === true ? 1 : 0);
  if (body.suitability_checked !== undefined) set('suitability_checked', body.suitability_checked === true ? 1 : 0);

  const needFare = ['quote_supplied', 'confirmed', 'completed', 'paid'];
  const needProvider = ['confirmed', 'completed', 'paid'];
  // Once confirmed, the operator and the agreed fare are locked: cancel and
  // re-request instead of silently swapping them under the customer.
  if (needProvider.includes(row.status)) {
    for (const f of ['assigned_provider', 'approved_fare_fjd', 'operator_accepted', 'suitability_checked']) {
      if (f in changed) throw new BookingError(`${f.replace(/_/g, ' ')} is locked after confirmation — cancel the booking to change it`, 409, f);
    }
  }

  // Acceptance and vehicle suitability belong to one operator. When the
  // operator changes, the previous operator's checks no longer apply: they
  // are cleared unless this same request records them afresh for the new
  // operator (checks_for_provider names the operator they were made for).
  const providerChanged = 'assigned_provider' in changed;
  let checksReset = false;
  if (providerChanged) {
    const attested = Boolean(next.assigned_provider) && body.checks_for_provider === next.assigned_provider;
    for (const f of ['operator_accepted', 'suitability_checked']) {
      const v = attested && body[f] === true ? 1 : 0;
      if (!v && (row[f] || body[f] === true)) checksReset = true;
      next[f] = v;
      if (v !== (row[f] ? 1 : 0)) changed[f] = v; else delete changed[f];
    }
    if (checksReset) changed.checks_reset = 'operator_changed';
  }
  if ((next.operator_accepted || next.suitability_checked) && !next.assigned_provider) {
    throw new BookingError('Assign the operator before recording their acceptance or the vehicle suitability check', 400, 'assigned_provider');
  }
  // A fare agreed with the previous operator must be reconfirmed with the new
  // one: re-enter it, or record that it was reconfirmed.
  if (providerChanged && row.assigned_provider && next.assigned_provider && next.approved_fare_fjd != null
      && !('approved_fare_fjd' in changed)) {
    if (body.fare_reconfirmed !== true) {
      throw new BookingError('The operator changed — reconfirm the fare with the new operator (re-enter it or tick "Fare reconfirmed") before saving', 400, 'approved_fare_fjd');
    }
    changed.fare_reconfirmed = true;
  }

  // A cancel reason only makes sense on a cancelled booking.
  if (next.status !== 'cancelled' && next.cancel_reason) {
    next.cancel_reason = null;
    if (row.cancel_reason) changed.cancel_reason = null; else delete changed.cancel_reason;
  }

  if (needFare.includes(next.status) && next.approved_fare_fjd == null) {
    throw new BookingError(`Enter the approved fare before marking "${next.status.replace('_', ' ')}"`, 400, 'approved_fare_fjd');
  }
  if (needProvider.includes(next.status) && !next.assigned_provider) {
    throw new BookingError(`Assign a provider before marking "${next.status}"`, 400, 'assigned_provider');
  }
  // A preferred provider is only a request. Confirming needs the operator's
  // acceptance and a vehicle-suitability check recorded by staff.
  if (needProvider.includes(next.status) && !(next.operator_accepted && next.suitability_checked)) {
    if (checksReset) {
      throw new BookingError('The operator changed, so the previous acceptance and suitability checks no longer apply — record them again for the new operator before confirming', 400, 'operator_accepted');
    }
    throw new BookingError('Before confirming, record that the operator accepted this booking and that vehicle suitability (chair weight and width vs lift) was checked', 400, 'operator_accepted');
  }
  if (next.status === 'completed' && row.status !== 'completed' && next.travel_date > fijiToday()) {
    throw new BookingError('A trip cannot be completed before its travel date', 409, 'status');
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
              platform_revenue_fjd = ?, ops_notes = ?, operator_accepted = ?, suitability_checked = ?,
              paid_at = CASE WHEN ? = 'paid' AND status != 'paid' THEN datetime('now') ELSE paid_at END,
              version = version + 1, updated_at = datetime('now')
        WHERE id = ? AND version = ?`
    ).bind(next.status, next.cancel_reason, next.assigned_provider, next.approved_fare_fjd,
      next.platform_revenue_fjd, next.ops_notes, next.operator_accepted ? 1 : 0, next.suitability_checked ? 1 : 0,
      next.status, row.id, expected),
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
  // One definition of "real" demand, applied to every metric: test and
  // duplicate cancellations never count.
  const real = `NOT (status = 'cancelled' AND IFNULL(cancel_reason, '') IN ('test','duplicate'))`;
  const won = `status IN ('confirmed','completed','paid')`;
  const unmet = `status = 'cancelled' AND cancel_reason IN ('no_suitable_vehicle','no_provider_response')`;
  // Fiji local dates (UTC+12). Requests count on the day received; revenue on the day paid.
  const reqDay = `date(created_at, '+12 hours')`;
  const reqMonth = `strftime('%Y-%m', created_at, '+12 hours')`;
  const paidDay = `date(paid_at, '+12 hours')`;
  const paidMonth = `strftime('%Y-%m', paid_at, '+12 hours')`;
  const dayFrom = `date('now', '+12 hours', '-30 days')`;                                // 31 whole Fiji days incl. today
  const monthFrom = `strftime('%Y-%m', 'now', '+12 hours', 'start of month', '-11 months')`; // 12 whole months incl. this one

  const [totals, response, dailyReq, dailyRev, monthlyReq, monthlyRev, byStatus, byMobility, bySource, byPlacement, topRoutes] = await Promise.all([
    env.DB.prepare(`SELECT
        COUNT(*) AS requests,
        SUM(CASE WHEN ${won} THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN ${unmet} THEN 1 ELSE 0 END) AS unmet_demand,
        SUM(CASE WHEN status = 'new' AND created_at < datetime('now','-48 hours') THEN 1 ELSE 0 END) AS stale_new,
        SUM(CASE WHEN whatsapp_opened_at IS NOT NULL THEN 1 ELSE 0 END) AS whatsapp_opened,
        ROUND(SUM(CASE WHEN status = 'paid' THEN IFNULL(platform_revenue_fjd, 0) ELSE 0 END), 2) AS revenue_fjd,
        ROUND(SUM(CASE WHEN ${won} THEN IFNULL(approved_fare_fjd, 0) ELSE 0 END), 2) AS confirmed_fares_fjd
      FROM transport_bookings WHERE ${real}`).first(),
    env.DB.prepare(`SELECT ROUND(AVG((julianday(e.first_move) - julianday(b.created_at)) * 24), 1) AS avg_hours, COUNT(*) AS n
      FROM transport_bookings b
      JOIN (SELECT booking_id, MIN(created_at) AS first_move FROM transport_booking_events
             WHERE from_status = 'new' AND to_status != 'new' GROUP BY booking_id) e ON e.booking_id = b.id
      WHERE NOT (b.status = 'cancelled' AND IFNULL(b.cancel_reason, '') IN ('test','duplicate'))`).first(),
    env.DB.prepare(`SELECT ${reqDay} AS period, COUNT(*) AS requests,
        SUM(CASE WHEN ${won} THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN ${unmet} THEN 1 ELSE 0 END) AS unmet_demand
      FROM transport_bookings WHERE ${real} AND ${reqDay} >= ${dayFrom}
      GROUP BY period`).all(),
    env.DB.prepare(`SELECT ${paidDay} AS period, ROUND(SUM(IFNULL(platform_revenue_fjd, 0)), 2) AS revenue_fjd
      FROM transport_bookings WHERE status = 'paid' AND paid_at IS NOT NULL AND ${paidDay} >= ${dayFrom}
      GROUP BY period`).all(),
    env.DB.prepare(`SELECT ${reqMonth} AS period, COUNT(*) AS requests,
        SUM(CASE WHEN ${won} THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN ${unmet} THEN 1 ELSE 0 END) AS unmet_demand
      FROM transport_bookings WHERE ${real} AND ${reqMonth} >= ${monthFrom}
      GROUP BY period`).all(),
    env.DB.prepare(`SELECT ${paidMonth} AS period, ROUND(SUM(IFNULL(platform_revenue_fjd, 0)), 2) AS revenue_fjd
      FROM transport_bookings WHERE status = 'paid' AND paid_at IS NOT NULL AND ${paidMonth} >= ${monthFrom}
      GROUP BY period`).all(),
    env.DB.prepare(`SELECT status, COUNT(*) AS n FROM transport_bookings WHERE ${real} GROUP BY status`).all(),
    env.DB.prepare(`SELECT wheelchair_type, COUNT(*) AS n FROM transport_bookings WHERE ${real} GROUP BY wheelchair_type ORDER BY n DESC`).all(),
    env.DB.prepare(`SELECT COALESCE(t.source_path, '(unknown)') AS page,
        COALESCE(json_extract(e.detail, '$.entry_channel'), '(not recorded)') AS channel,
        COUNT(*) AS requests,
        SUM(CASE WHEN ${won} THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid,
        ROUND(SUM(CASE WHEN status = 'paid' THEN IFNULL(platform_revenue_fjd, 0) ELSE 0 END), 2) AS revenue_fjd
      FROM transport_bookings t
      LEFT JOIN transport_booking_events e ON e.booking_id = t.id AND e.from_status IS NULL AND e.to_status = 'new'
      WHERE ${real}
      GROUP BY page, channel ORDER BY requests DESC, page LIMIT 30`).all(),
    env.DB.prepare(`SELECT COALESCE(json_extract(e.detail, '$.cta'), '(not recorded)') AS placement, COUNT(*) AS requests,
        SUM(CASE WHEN ${won} THEN 1 ELSE 0 END) AS confirmed
      FROM transport_bookings t
      LEFT JOIN transport_booking_events e ON e.booking_id = t.id AND e.from_status IS NULL AND e.to_status = 'new'
      WHERE ${real}
      GROUP BY placement ORDER BY requests DESC`).all(),
    env.DB.prepare(`SELECT MIN(pickup) AS pickup, MIN(destination) AS destination, COUNT(*) AS n,
        SUM(CASE WHEN ${unmet} THEN 1 ELSE 0 END) AS unmet
      FROM transport_bookings WHERE ${real}
      GROUP BY lower(pickup), lower(destination) ORDER BY n DESC LIMIT 10`).all(),
  ]);

  // Merge request counts (by request date) with revenue (by paid date).
  const merge = (req, rev) => {
    const map = new Map();
    for (const r of req.results || []) map.set(r.period, { period: r.period, requests: r.requests, confirmed: r.confirmed, unmet_demand: r.unmet_demand, revenue_fjd: 0 });
    for (const r of rev.results || []) {
      const row = map.get(r.period) || { period: r.period, requests: 0, confirmed: 0, unmet_demand: 0, revenue_fjd: 0 };
      row.revenue_fjd = r.revenue_fjd; map.set(r.period, row);
    }
    return [...map.values()].sort((x, y) => (x.period < y.period ? 1 : -1)).map(r => ({
      ...r, conversion: r.requests ? Math.round((r.confirmed / r.requests) * 1000) / 10 : 0,
    }));
  };

  const requests = totals?.requests || 0;
  const confirmed = totals?.confirmed || 0;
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
    daily: merge(dailyReq, dailyRev),
    monthly: merge(monthlyReq, monthlyRev),
    by_status: byStatus.results || [],
    by_mobility: byMobility.results || [],
    // Growth reporting: which pages and entry channels produce genuine bookings.
    by_source: (bySource.results || []).map(r => ({ ...r, conversion: r.requests ? Math.round((r.confirmed / r.requests) * 1000) / 10 : 0 })),
    by_placement: byPlacement.results || [],
    top_routes: topRoutes.results || [],
    timezone: 'Fiji (UTC+12)',
    notes: 'Requests and conversion by date received; revenue by date paid. Test and duplicate cancellations excluded everywhere. Source = the page whose booking button was used; channel = how the visitor first arrived that browsing session (search engine, referral site, utm tag or direct).',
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
  checks.push(await notificationHealth(env));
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
