// POST /api/bookings — public accessible-transport request form.
// Saves the request to D1 first; only then returns the booking reference and
// (if configured) the WhatsApp handover link to the central operations number.
import { checkRateLimit } from '../_shared.js';
import { createBooking, errorResponse, privateJson } from '../_booking.js';

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return privateJson({ error: 'Invalid request' }, 400); }
  try {
    const result = await createBooking(env, request, body, { rateLimit: checkRateLimit });
    return privateJson(result.body, result.status);
  } catch (e) {
    return errorResponse(e);
  }
}
