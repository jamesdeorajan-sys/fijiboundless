// GET /api/admin/bookings/stats — daily and monthly totals, conversion,
// platform revenue and unmet demand (Fiji time).
import { requireAdmin } from '../../../_shared.js';
import { bookingStats, errorResponse, privateJson } from '../../../_booking.js';

export async function onRequestGet({ request, env }) {
  const unauthorized = requireAdmin(request, env);
  if (unauthorized) return privateJson({ error: 'Unauthorized' }, 401);
  try {
    return privateJson(await bookingStats(env));
  } catch (e) {
    return errorResponse(e);
  }
}
