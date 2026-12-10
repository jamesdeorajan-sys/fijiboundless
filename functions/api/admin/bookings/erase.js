// POST /api/admin/bookings/erase  { reference, confirm: "ERASE", changed_by }
// Erases a customer's personal details on request (privacy). The anonymous
// journey, status and money fields remain so trial metrics stay correct.
import { requireAdmin } from '../../../_shared.js';
import { eraseBookingPersonalData, errorResponse, privateJson } from '../../../_booking.js';

export async function onRequestPost({ request, env }) {
  const unauthorized = requireAdmin(request, env);
  if (unauthorized) return privateJson({ error: 'Unauthorized' }, 401);
  let body;
  try { body = await request.json(); } catch { return privateJson({ error: 'Invalid request' }, 400); }
  try {
    return privateJson(await eraseBookingPersonalData(env, body));
  } catch (e) {
    return errorResponse(e);
  }
}
