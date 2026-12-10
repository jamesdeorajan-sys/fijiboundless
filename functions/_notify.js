// Internal CEO booking-summary alerts for FijiBoundless (Issue #1, CEO 7587694301).
//
// - Queued in the same atomic batch that saves a booking (createBooking), so
//   every durable save has exactly one alert and duplicates have none.
// - Delivered here, independently of the guest's optional WhatsApp handover.
// - Sent through the official WhatsApp Business Cloud API using the SAME
//   already-approved template and call shape the NAT/FijiDash dispatch Worker
//   uses for the CEO's booking summaries (Issue #53 there):
//   vakaviti_ops_health_alert, language 'en', two NAMED body parameters
//   alert_summary (free text, one line, <= 1000 chars) and timestamp. No new
//   Meta template is needed. Nothing in NAT/FijiDash is changed.
// - Sends only when CEO_ALERTS_ENABLED="true" AND the sender secrets and
//   recipient are present; otherwise alerts stay queued (held). Preview never sends.
// - The message carries no customer contact or disability details.

export const CEO_SUMMARY = 'ceo_summary';
export const GRAPH_VERSION = 'v19.0';
export const DEFAULT_TEMPLATE = 'vakaviti_ops_health_alert';
export const DEFAULT_LANG = 'en';
export const MAX_ATTEMPTS = 5;
export const EXPIRE_HOURS = 48;
const SEND_TIMEOUT_MS = 10000;
const LEASE = '+2 minutes';

// Statement added to createBooking's insert batch. Runs right after the audit
// event insert, which itself only applies when the booking row was inserted,
// so changes() = 1 here means "this batch saved a new booking".
export const QUEUE_CEO_SUMMARY_SQL =
  `INSERT INTO booking_notifications (booking_id, kind, dedupe_key)
   SELECT id, '${CEO_SUMMARY}', '${CEO_SUMMARY}:' || id FROM transport_bookings
    WHERE idempotency_key = ? AND changes() = 1
   ON CONFLICT(dedupe_key) DO NOTHING`;

const digitsOnly = v => String(v || '').replace(/\D/g, '');

// Why alerts are held, or null when everything needed to send is present.
export function holdReason(env) {
  if (env.ENVIRONMENT === 'preview') return 'held: preview never sends alerts';
  if (env.CEO_ALERTS_ENABLED !== 'true') return 'held: CEO_ALERTS_ENABLED is not "true"';
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) return 'held: WhatsApp Business sender (WHATSAPP_TOKEN, WHATSAPP_PHONE_ID) not configured';
  const to = digitsOnly(env.CEO_ALERT_WHATSAPP);
  if (to.length < 8 || to.length > 15) return 'held: CEO_ALERT_WHATSAPP recipient not configured';
  return null;
}

// WhatsApp template parameters may not contain newlines, tabs, other line
// terminators or long runs of spaces (Meta error 132018); same character class
// as the dispatch Worker's sanitiseWhatsAppParamText. Keep each field short.
export function param(v, max = 60) {
  const s = String(v ?? '').replace(/[\r\n\t\v\f\u0085\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  if (!s) return '-';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

const STATUS_LABEL = {
  new: 'New request', acknowledged: 'Acknowledged', provider_contacted: 'Operator contacted',
  quote_supplied: 'Quote supplied', confirmed: 'Confirmed', completed: 'Completed', paid: 'Paid', cancelled: 'Cancelled',
};

// The eight approved summary values, in order. No name, phone, email, notes
// or accessibility details.
export function summaryParams(b) {
  const fare = b.approved_fare_fjd != null ? `FJD ${Number(b.approved_fare_fjd).toFixed(2)}` : 'not set yet';
  return [
    param(b.reference, 20),
    param(b.pickup),
    param(b.destination),
    param(b.travel_date, 10),
    param(b.travel_time, 5),
    param(b.passengers, 3),
    param(STATUS_LABEL[b.status] || b.status, 30),
    param(fare, 20),
  ];
}

// One line for the approved template's free-text alert_summary parameter.
export function summaryText(b) {
  const [ref, from, to, date, time, pax, status, fare] = summaryParams(b);
  return param(`FijiBoundless accessible transport request ${ref}: ${from} -> ${to}, ${date} ${time}, `
    + `${pax} passenger(s). Status: ${status}. Fare: ${fare}. Check the admin queue.`, 1000);
}

// Same timestamp format the dispatch Worker passes (SQLite datetime, UTC).
export function sqliteNowUtc(ms = Date.now()) {
  return `${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

// Error text kept for staff: status and provider error code only, with any
// long digit run (phone numbers, ids) removed.
function safeError(prefix, detail) {
  return `${prefix}${detail ? `: ${String(detail).replace(/\d{7,}/g, '[redacted]').slice(0, 160)}` : ''}`;
}

async function sendTemplate(env, summary, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(env.WHATSAPP_PHONE_ID)}/messages`, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: digitsOnly(env.CEO_ALERT_WHATSAPP),
        type: 'template',
        template: {
          name: env.CEO_ALERT_TEMPLATE || DEFAULT_TEMPLATE,
          language: { code: env.CEO_ALERT_LANG || DEFAULT_LANG },
          components: [{
            type: 'body',
            parameters: [
              { type: 'text', parameter_name: 'alert_summary', text: summary },
              { type: 'text', parameter_name: 'timestamp', text: sqliteNowUtc() },
            ],
          }],
        },
      }),
    });
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON body */ }
    const id = data?.messages?.[0]?.id;
    if (res.ok && id) return { ok: true, id: String(id).slice(0, 200) };
    const code = data?.error?.code ? `code ${data.error.code}` : '';
    // 429 and 5xx are temporary; other 4xx (bad token, missing template, bad params) need a person.
    return { ok: false, retryable: res.status === 429 || res.status >= 500, error: safeError(`HTTP ${res.status}`, code || data?.error?.message) };
  } catch (e) {
    return { ok: false, retryable: true, error: controller.signal.aborted ? 'timed out' : 'network error' };
  } finally {
    clearTimeout(timer);
  }
}

const DUE = `kind = '${CEO_SUMMARY}' AND (
    (status IN ('pending','retry') AND next_attempt_at <= datetime('now'))
    OR (status = 'sending' AND lease_until < datetime('now')))`;

// Deliver due CEO summaries. Safe to call from any request (booking save,
// admin queue load, manual retry): each row is claimed with a conditional
// UPDATE, so concurrent runs can never send the same alert twice.
export async function deliverCeoSummaries(env, { limit = 5, fetchImpl = fetch } = {}) {
  const out = { held: null, sent: 0, retried: 0, failed: 0, skipped: 0, expired: 0 };
  let due;
  try {
    due = (await env.DB.prepare(`SELECT id FROM booking_notifications WHERE ${DUE} ORDER BY id LIMIT ?`).bind(limit).all()).results || [];
  } catch (e) {
    return { ...out, error: 'booking_notifications not readable' };
  }
  if (!due.length) return out;

  const hold = holdReason(env);
  if (hold) {
    // Leave them queued (no attempt used) and record why, for the health panel.
    await env.DB.prepare(
      `UPDATE booking_notifications SET last_error = ?, updated_at = datetime('now')
        WHERE kind = '${CEO_SUMMARY}' AND status = 'pending' AND IFNULL(last_error, '') <> ?`
    ).bind(hold, hold).run();
    return { ...out, held: hold };
  }

  for (const { id } of due) {
    const claim = await env.DB.prepare(
      `UPDATE booking_notifications
          SET status = 'sending', attempts = attempts + 1, lease_until = datetime('now', '${LEASE}'), updated_at = datetime('now')
        WHERE id = ? AND ${DUE}`
    ).bind(id).run();
    if (claim.meta?.changes !== 1) continue; // another run owns it

    const b = await env.DB.prepare(
      `SELECT n.attempts, n.created_at AS queued_at, t.reference, t.pickup, t.destination, t.travel_date, t.travel_time,
              t.passengers, t.status, t.approved_fare_fjd, t.cancel_reason, t.erased_at
         FROM booking_notifications n JOIN transport_bookings t ON t.id = n.booking_id WHERE n.id = ?`
    ).bind(id).first();

    const finish = (status, extra = {}) => env.DB.prepare(
      `UPDATE booking_notifications
          SET status = ?, last_error = ?, provider_message_id = COALESCE(?, provider_message_id),
              sent_at = CASE WHEN ? = 'sent' THEN datetime('now') ELSE sent_at END,
              next_attempt_at = COALESCE(?, next_attempt_at), lease_until = NULL, updated_at = datetime('now')
        WHERE id = ? AND status = 'sending'`
    ).bind(status, extra.error ?? null, extra.messageId ?? null, status, extra.nextAt ?? null, id).run();

    if (!b || b.erased_at || (b.status === 'cancelled' && ['test', 'duplicate'].includes(b.cancel_reason))) {
      await finish('skipped', { error: 'booking is a test/duplicate or was erased' });
      out.skipped++;
      continue;
    }
    if (Date.parse(`${b.queued_at.replace(' ', 'T')}Z`) < Date.now() - EXPIRE_HOURS * 3600000) {
      await finish('expired', { error: `not sent within ${EXPIRE_HOURS} hours` });
      out.expired++;
      continue;
    }

    const r = await sendTemplate(env, summaryText(b), fetchImpl);
    if (r.ok) {
      await finish('sent', { messageId: r.id });
      out.sent++;
    } else if (r.retryable && b.attempts < MAX_ATTEMPTS) {
      const minutes = 2 ** b.attempts; // 2, 4, 8, 16 minutes
      const nextAt = (await env.DB.prepare(`SELECT datetime('now', ?) AS t`).bind(`+${minutes} minutes`).first()).t;
      await finish('retry', { error: r.error, nextAt });
      out.retried++;
    } else {
      await finish('failed', { error: r.error });
      out.failed++;
    }
  }
  return out;
}

// Counts for the admin health panel.
export async function notificationHealth(env) {
  try {
    const row = await env.DB.prepare(`SELECT
        SUM(status IN ('pending','retry','sending')) AS queued,
        SUM(status = 'sent') AS sent,
        SUM(status = 'failed') AS failed,
        SUM(status = 'expired') AS expired,
        MAX(sent_at) AS last_sent_at
      FROM booking_notifications WHERE kind = '${CEO_SUMMARY}'`).first();
    const hold = holdReason(env);
    const failed = row.failed || 0;
    const expired = row.expired || 0;
    return {
      check: 'ceo_booking_alerts',
      ok: failed === 0 && expired === 0,
      detail: `${hold ? `${hold.replace(/^held: /, 'HELD — ')}. ` : 'Active. '}`
        + `${row.queued || 0} queued, ${row.sent || 0} sent, ${failed} failed, ${expired} expired`
        + `${row.last_sent_at ? `; last sent ${row.last_sent_at} UTC` : ''}`,
    };
  } catch (e) {
    return { check: 'ceo_booking_alerts', ok: false, detail: 'booking_notifications not readable — has migration 011 been applied?' };
  }
}
