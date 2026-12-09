// GET /api/admin/bookings/health — booking health monitoring: database
// readable, unacknowledged requests, WhatsApp handover configured, preview
// isolation, provider listing freshness. Returns HTTP 503 when any check fails
// so an external monitor can alert on status code alone.
import { requireAdmin } from '../../../_shared.js';
import { bookingHealth, errorResponse, privateJson } from '../../../_booking.js';

export async function onRequestGet({ request, env }) {
  const unauthorized = requireAdmin(request, env);
  if (unauthorized) return privateJson({ error: 'Unauthorized' }, 401);
  try {
    const health = await bookingHealth(env);
    return privateJson(health, health.ok ? 200 : 503);
  } catch (e) {
    return errorResponse(e);
  }
}
