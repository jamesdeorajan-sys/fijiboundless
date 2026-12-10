// Growth follow-up (CEO SEO direction, 11 Dec 2026): contextual booking buttons
// on the five priority guides, first-touch attribution and conversion-by-source
// reporting. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeD1 } from './d1-shim.mjs';
import { createBooking, updateBooking, bookingStats, attributionFields, ENTRY_CHANNEL_RE, fijiToday } from '../functions/_booking.js';
import { classifyEntry, cleanPath, captureEntry, readEntry } from '../src/lib/attribution.js';
import { GUIDES, getGuide } from '../src/data/guides.js';

const PRIORITY = ['fiji-airways-accessibility', 'fiji-accessible-transport', 'nadi-airport-accessibility', 'accessible-hotels-denarau', 'fiji-cruise-ship-accessibility'];
const env = () => ({
  DB: makeD1('database/migrations/007-rate-limiting.sql', 'database/migrations/009-transport-bookings.sql', 'database/migrations/011-booking-notifications.sql'),
  ADMIN_PASSWORD: 'pw', ENVIRONMENT: 'production', OPS_WHATSAPP_NUMBER: '6790000000',
});
const day = n => { const d = new Date(`${fijiToday()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let seq = 0;
const save = (e, over) => {
  const n = ++seq;
  return createBooking(e, new Request('https://fijiboundless.com/api/bookings', { method: 'POST' }), {
    idempotency_key: crypto.randomUUID(), pickup: 'Nadi International Airport', destination: `Hotel ${n}`, travel_date: day(9),
    travel_time: '10:00', trip_type: 'one_way', passengers: 2, wheelchair_type: 'power', boarding_assistance: 'some',
    customer_name: 'Test Guest', whatsapp: `+679 999 ${String(6000 + n)}`, email: 't@example.org', consent: true, ...over,
  }, {});
};
const detail = (e, ref) => JSON.parse(e.DB.raw.prepare(
  `SELECT detail FROM transport_booking_events WHERE from_status IS NULL AND booking_id = (SELECT id FROM transport_bookings WHERE reference = ?)`
).get(ref).detail);

test('G1: entry channel classification (categories or a sanitised host, never a full URL)', () => {
  const c = (referrer, utmSource = '') => classifyEntry({ referrer, selfHost: 'fijiboundless.com', utmSource });
  assert.equal(c(''), 'direct');
  assert.equal(c('https://www.google.com/'), 'google');
  assert.equal(c('https://www.google.com.au/search?q=x'), 'google');
  assert.equal(c('https://www.bing.com/search?q=wheelchair'), 'bing');
  assert.equal(c('https://duckduckgo.com/'), 'other_search');
  assert.equal(c('https://chatgpt.com/'), 'ai_assistant');
  assert.equal(c('https://gemini.google.com/app'), 'ai_assistant');
  assert.equal(c('https://www.perplexity.ai/search'), 'ai_assistant');
  assert.equal(c('https://l.facebook.com/l.php?u=x'), 'social');
  assert.equal(c('https://book.fijidash.com/'), 'fijidash');
  assert.equal(c('https://lagi.vakaviti.ai/'), 'vakaviti');
  assert.equal(c('https://fijiboundless.com/guides'), 'internal');
  assert.equal(c('https://www.tripadvisor.com.au/ShowTopic?x=1&email=a@b.c'), 'referral:tripadvisor.com.au');
  assert.equal(c('https://www.google.com/', 'Newsletter Dec!'), 'utm:newsletter-dec');
  assert.equal(c('not a url'), 'direct');
  for (const v of ['direct', 'google', 'bing', 'ai_assistant', 'referral:tripadvisor.com.au', 'utm:newsletter-dec']) assert.match(v, ENTRY_CHANNEL_RE);
  assert.equal(cleanPath('/guides/fiji-airways-accessibility?utm_source=x#top'), '/guides/fiji-airways-accessibility');
  assert.equal(cleanPath('/<script>'), '/');
});

test('G2: capture keeps the FIRST page of the session and survives blocked storage', () => {
  const store = new Map();
  const win = (path, referrer, search = '') => ({
    location: { pathname: path, hostname: 'fijiboundless.com', search },
    document: { referrer },
    sessionStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  });
  assert.deepEqual(captureEntry(win('/guides/fiji-airways-accessibility', 'https://www.google.com/')), { channel: 'google', path: '/guides/fiji-airways-accessibility' });
  assert.deepEqual(captureEntry(win('/book-transport', 'https://fijiboundless.com/guides/fiji-airways-accessibility')), { channel: 'google', path: '/guides/fiji-airways-accessibility' });
  assert.deepEqual(readEntry(win('/x', '')), { channel: 'google', path: '/guides/fiji-airways-accessibility' });
  const blocked = { location: { pathname: '/', hostname: 'x', search: '' }, document: { referrer: '' }, get sessionStorage() { throw new Error('SecurityError'); } };
  assert.equal(captureEntry(blocked), null);
  assert.equal(readEntry(blocked), null);
});

test('G3: server accepts only exact attribution shapes and never blocks a booking over them', async () => {
  assert.deepEqual(attributionFields({ entry_channel: 'google', entry_path: '/guides/nadi-airport-accessibility', cta: 'hero' }),
    { entry_channel: 'google', entry_path: '/guides/nadi-airport-accessibility', cta: 'hero' });
  assert.deepEqual(attributionFields({ entry_channel: 'https://evil.example/?email=a@b.c', entry_path: '/x?email=a@b.c', cta: 'HERO<script>' }),
    { entry_channel: null, entry_path: null, cta: null });
  const e = env();
  const r = await save(e, { entry_channel: 'javascript:alert(1)', cta: 12 });
  assert.equal(r.status, 201, 'bad attribution is dropped, booking still saved');
  const d = detail(e, r.body.reference);
  assert.equal(d.entry_channel, null);
  assert.equal(d.cta, null);
});

test('G4: attribution is stored with the booking\'s first audit event', async () => {
  const e = env();
  const r = await save(e, { source_path: '/guides/fiji-airways-accessibility', cta: 'hero', entry_channel: 'google', entry_path: '/guides/fiji-airways-accessibility' });
  assert.deepEqual(detail(e, r.body.reference), {
    source_path: '/guides/fiji-airways-accessibility', preferred_provider: null,
    entry_channel: 'google', entry_path: '/guides/fiji-airways-accessibility', cta: 'hero',
  });
});

test('G5: conversion by source — requests, confirmed, paid and revenue; test bookings excluded', async () => {
  const e = env();
  const from = (page, channel, cta) => ({ source_path: page, entry_channel: channel, cta, entry_path: page });
  const a1 = (await save(e, from('/guides/fiji-airways-accessibility', 'google', 'hero'))).body.reference;
  await save(e, from('/guides/fiji-airways-accessibility', 'google', 'intro'));
  await save(e, from('/guides/accessible-hotels-denarau', 'bing', 'end'));
  const t = (await save(e, from('/guides/accessible-hotels-denarau', 'bing', 'end'))).body.reference;
  await save(e, {}); // no attribution (older client)
  const upd = async (reference, b) => {
    const v = e.DB.raw.prepare('SELECT version FROM transport_bookings WHERE reference = ?').get(reference).version;
    return updateBooking(e, { reference, expected_version: v, ...b });
  };
  await upd(a1, { status: 'quote_supplied', approved_fare_fjd: 150 });
  await upd(a1, { status: 'confirmed', assigned_provider: 'tourist-transport-fiji', checks_for_provider: 'tourist-transport-fiji', operator_accepted: true, suitability_checked: true });
  e.DB.raw.prepare("UPDATE transport_bookings SET status = 'paid', paid_at = datetime('now'), platform_revenue_fjd = 22.5 WHERE reference = ?").run(a1);
  await upd(t, { status: 'cancelled', cancel_reason: 'test' });

  const s = await bookingStats(e);
  const row = (page, channel) => s.by_source.find(r => r.page === page && r.channel === channel);
  assert.deepEqual(row('/guides/fiji-airways-accessibility', 'google'),
    { page: '/guides/fiji-airways-accessibility', channel: 'google', requests: 2, confirmed: 1, paid: 1, revenue_fjd: 22.5, conversion: 50 });
  assert.equal(row('/guides/accessible-hotels-denarau', 'bing').requests, 1, 'test cancellation excluded');
  assert.equal(row('/book-transport', '(not recorded)')?.requests ?? row('(unknown)', '(not recorded)')?.requests, 1);
  const placement = Object.fromEntries(s.by_placement.map(p => [p.placement, p.requests]));
  assert.equal(placement.hero, 1);
  assert.equal(placement.intro, 1);
  assert.equal(placement.end, 1);
});

test('G6: the five priority guides keep their URLs and titles and gain an accurate contextual booking prompt', () => {
  for (const slug of PRIORITY) {
    const g = getGuide(slug);
    assert.ok(g, slug);
    assert.ok(g.transportCta?.heading && g.transportCta?.text && g.transportCta?.button, `${slug} has a contextual prompt`);
    assert.match(g.transportCta.text, /No online payment\./, 'states the real booking model');
    assert.match(g.transportCta.text, /confirms/, 'team confirms before booking');
    assert.ok(g.description.length <= 160, `${slug} description fits search snippets`);
  }
  assert.ok(!/verified accessible hotels/.test(getGuide('accessible-hotels-denarau').description), 'no unverifiable "verified" claim');
  assert.equal(GUIDES.filter(g => g.transportCta).length, PRIORITY.length, 'no other guide changed (no thin or repeated prompts)');
});

test('G7: guide pages wire hero/intro/end buttons with page + placement attribution; prerender has a crawlable link', () => {
  const guide = readFileSync('src/pages/Guide.jsx', 'utf8');
  for (const cta of ['hero', 'intro', 'end']) assert.match(guide, new RegExp(`cta="${cta}"`));
  const cta = readFileSync('src/components/BookingCTA.jsx', 'utf8');
  assert.match(cta, /params\.set\('from', pathname\)/);
  assert.match(cta, /params\.set\('cta', cta\)/);
  const pre = readFileSync('scripts/prerender.mjs', 'utf8');
  assert.match(pre, /\/book-transport\?from=\/guides\/\$\{esc\(g\.slug\)\}/);
});
