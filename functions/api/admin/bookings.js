// GET  /api/admin/bookings?status=&q=&limit=&offset=   booking queue
// GET  /api/admin/bookings?reference=FB-...&events=1   one booking's history
// POST /api/admin/bookings                             update status / provider / fare / revenue / notes
import { requireAdmin } from '../../_shared.js';
import { listBookings, updateBooking, bookingEvents, errorResponse, privateJson } from '../../_booking.js';
import { deliverCeoSummaries } from '../../_notify.js';

export async function onRequestGet({ request, env, waitUntil }) {
  const unauthorized = requireAdmin(request, env);
  if (unauthorized) return privateJson({ error: 'Unauthorized' }, 401);
  // Opening the queue also retries any due CEO alerts (Pages has no cron).
  if (typeof waitUntil === 'function') waitUntil(deliverCeoSummaries(env).catch(() => {}));
  const url = new URL(request.url);
  try {
    const reference = url.searchParams.get('reference');
    if (reference && url.searchParams.get('events')) {
      return privateJson({ events: await bookingEvents(env, reference) });
    }
    return privateJson(await listBookings(env, {
      status: url.searchParams.get('status') || undefined,
      q: url.searchParams.get('q') || undefined,
      limit: url.searchParams.get('limit'),
      offset: url.searchParams.get('offset'),
    }));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPost({ request, env }) {
  const unauthorized = requireAdmin(request, env);
  if (unauthorized) return privateJson({ error: 'Unauthorized' }, 401);
  let body;
  try { body = await request.json(); } catch { return privateJson({ error: 'Invalid request' }, 400); }
  try {
    return privateJson(await updateBooking(env, body));
  } catch (e) {
    return errorResponse(e);
  }
}
