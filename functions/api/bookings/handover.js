// POST /api/bookings/handover — records that the customer opened the WhatsApp
// handover. The booking already exists whether or not this is ever called.
import { recordHandover, errorResponse, privateJson } from '../../_booking.js';

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return privateJson({ error: 'Invalid request' }, 400); }
  try {
    return privateJson(await recordHandover(env, body));
  } catch (e) {
    return errorResponse(e);
  }
}
