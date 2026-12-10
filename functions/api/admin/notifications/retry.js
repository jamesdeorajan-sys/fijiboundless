// POST /api/admin/notifications/retry — deliver any due CEO alerts now.
// Failed alerts are made due again only when { "include_failed": true } is sent.
import { requireAdmin } from '../../../_shared.js';
import { privateJson } from '../../../_booking.js';
import { deliverCeoSummaries } from '../../../_notify.js';

export async function onRequestPost({ request, env }) {
  const unauthorized = requireAdmin(request, env);
  if (unauthorized) return privateJson({ error: 'Unauthorized' }, 401);
  let body = {};
  try { body = await request.json(); } catch { /* empty body is fine */ }
  if (body && body.include_failed === true) {
    await env.DB.prepare(
      `UPDATE booking_notifications SET status = 'retry', attempts = 0, next_attempt_at = datetime('now'), updated_at = datetime('now')
        WHERE kind = 'ceo_summary' AND status = 'failed' AND created_at >= datetime('now', '-48 hours')`
    ).run();
  }
  return privateJson(await deliverCeoSummaries(env, { limit: 20 }));
}
