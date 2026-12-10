// POST /api/bookings — public accessible-transport request form.
// Saves the request to D1 first; only then returns the booking reference and
// (if configured) the WhatsApp handover link to the central operations number.
import { checkRateLimit } from '../_shared.js';
import { createBooking, errorResponse, privateJson } from '../_booking.js';
import { deliverCeoSummaries } from '../_notify.js';

export async function onRequestPost({ request, env, waitUntil }) {
  let body;
  try { body = await request.json(); } catch { return privateJson({ error: 'Invalid request' }, 400); }
  try {
    const result = await createBooking(env, request, body, { rateLimit: checkRateLimit });
    // The booking is already durably saved with its CEO alert queued. Deliver
    // after the response, so the guest is never delayed and the alert never
    // depends on the guest opening WhatsApp.
    if (result.status === 201 && typeof waitUntil === 'function') {
      waitUntil(deliverCeoSummaries(env).catch(() => {}));
    }
    return privateJson(result.body, result.status);
  } catch (e) {
    return errorResponse(e);
  }
}
