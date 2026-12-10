// GET /api/admin/notifications — CEO alert outbox (no customer details). Retry: notifications/retry.js
import { requireAdmin } from '../../_shared.js';
import { privateJson } from '../../_booking.js';
import { holdReason } from '../../_notify.js';

export async function onRequestGet({ request, env }) {
  const unauthorized = requireAdmin(request, env);
  if (unauthorized) return privateJson({ error: 'Unauthorized' }, 401);
  const { results } = await env.DB.prepare(
    `SELECT t.reference, n.status, n.attempts, n.last_error, n.created_at, n.sent_at, n.next_attempt_at
       FROM booking_notifications n JOIN transport_bookings t ON t.id = n.booking_id
      ORDER BY n.id DESC LIMIT 50`
  ).all();
  return privateJson({ held: holdReason(env), notifications: results || [] });
}
