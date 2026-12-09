// GET  /api/admin/provider-evidence?provider_id=   evidence received so far
// POST /api/admin/provider-evidence                field team / operator evidence intake
// Evidence is stored as 'pending' and promoted into src/data/providers.js after review.
import { requireAdmin } from '../../_shared.js';
import { addProviderEvidence, listProviderEvidence, errorResponse, privateJson } from '../../_booking.js';

export async function onRequestGet({ request, env }) {
  const unauthorized = requireAdmin(request, env);
  if (unauthorized) return privateJson({ error: 'Unauthorized' }, 401);
  try {
    const providerId = new URL(request.url).searchParams.get('provider_id') || undefined;
    return privateJson({ evidence: await listProviderEvidence(env, providerId) });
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
    return privateJson(await addProviderEvidence(env, body), 201);
  } catch (e) {
    return errorResponse(e);
  }
}
