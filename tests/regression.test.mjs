// Regression: existing URLs, SEO assets and guide content are preserved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { GUIDES } from '../src/data/guides.js';
import { onRequestGet as sitemap } from '../functions/sitemap.xml.js';

// Baseline = the commit this feature branch started from.
const BASE = process.env.REGRESSION_BASE || '9d598604db2725df9286052ade65f2e75e153eb8';
const baseFile = path => execSync(`git show ${BASE}:${path}`, { encoding: 'utf8' });

test('every route that existed before still exists', () => {
  const routes = src => [...src.matchAll(/path="([^"]+)"/g)].map(m => m[1]);
  const before = routes(baseFile('src/App.jsx'));
  const after = routes(readFileSync('src/App.jsx', 'utf8'));
  for (const r of before) assert.ok(after.includes(r), `route ${r} preserved`);
  assert.ok(after.includes('/book-transport') && after.includes('/accessible-transport'));
});

test('every guide slug that existed before still exists', () => {
  const before = [...baseFile('src/data/guides.js').matchAll(/slug: '([^']+)'/g)].map(m => m[1]);
  const after = GUIDES.map(g => g.slug);
  assert.ok(before.length > 0);
  for (const slug of before) assert.ok(after.includes(slug), `guide ${slug} preserved`);
});

test('sitemap keeps every previous URL and adds the transport pages', async () => {
  const xml = await (await sitemap()).text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const baseRoutes = [...baseFile('functions/sitemap.xml.js').matchAll(/path: '([^']+)'/g)].map(m => m[1]);
  for (const r of baseRoutes) assert.ok(locs.includes(`https://fijiboundless.com${r}`), `sitemap keeps ${r}`);
  for (const g of GUIDES) assert.ok(locs.includes(`https://fijiboundless.com/guides/${g.slug}`));
  assert.ok(locs.includes('https://fijiboundless.com/accessible-transport'));
  assert.ok(locs.includes('https://fijiboundless.com/book-transport'));
  assert.ok(!locs.some(l => l.includes('/admin')), 'admin never in sitemap');
  // The five priority guides changed on 2026-12-11 (growth follow-up); others keep the honest default date.
  for (const slug of ['fiji-accessible-transport', 'fiji-airways-accessibility', 'nadi-airport-accessibility', 'accessible-hotels-denarau', 'fiji-cruise-ship-accessibility']) {
    assert.match(xml, new RegExp(`${slug}</loc>\\s*<lastmod>2026-12-11</lastmod>`), slug);
  }
  assert.match(xml, /fiji-ferry-accessibility<\/loc>\s*<lastmod>2026-07-10<\/lastmod>|<lastmod>2026-07-10<\/lastmod>/);
});

test('outdated "only one wheelchair-lift vehicle" claim is gone from site content', () => {
  const content = readFileSync('src/data/guides.js', 'utf8');
  for (const phrase of [/only wheelchair-lift vehicle/i, /single vehicle rather than a fleet/i, /single unit rather than a fleet/i]) {
    assert.doesNotMatch(content, phrase);
  }
  const transport = GUIDES.find(g => g.slug === 'fiji-accessible-transport');
  assert.ok(transport.faqs.length >= 5, 'FAQ structured data kept');
});

test('other guides are byte-for-byte unchanged', () => {
  const before = baseFile('src/data/guides.js');
  const now = readFileSync('src/data/guides.js', 'utf8');
  const strip = s => { const a = s.indexOf("slug: 'fiji-accessible-transport'"); const b = s.indexOf('searchLink', a); return s.slice(0, a) + s.slice(b); };
  // Growth follow-up (CEO SEO direction, 11 Dec): the five priority guides may
  // change ONLY their meta description and gain a transportCta. Titles, H1s,
  // slugs (URLs), intros, FAQs and every other guide stay byte-identical.
  const PRIORITY = ['fiji-airways-accessibility', 'fiji-accessible-transport', 'nadi-airport-accessibility', 'accessible-hotels-denarau', 'fiji-cruise-ship-accessibility'];
  const growthOnly = s => {
    let out = strip(s);
    for (const slug of PRIORITY) {
      const i = out.indexOf(`slug: '${slug}'`);
      if (i < 0) continue;
      const end = out.indexOf('intro:', i);
      const head = out.slice(i, end).split('\n').filter(l => !/^\s*(description|transportCta|lastUpdated):/.test(l)).join('\n');
      out = out.slice(0, i) + head + out.slice(end);
    }
    return out;
  };
  assert.equal(growthOnly(now), growthOnly(before));
});

test('shared helpers and cron worker untouched (middleware/robots: see seo.test.mjs)', () => {
  const shared = readFileSync('functions/_shared.js', 'utf8');
  assert.equal(shared.replace('ORDER BY verified_at DESC, id DESC LIMIT 1', 'ORDER BY verified_at DESC LIMIT 1'), baseFile('functions/_shared.js'),
    '_shared.js differs from base only by the deterministic verification tie-break');
  for (const f of ['cron-worker/wrangler.toml']) {
    assert.equal(readFileSync(f, 'utf8'), baseFile(f), `${f} unchanged`);
  }
});

test('migrations are additive: no DROP, DELETE or ALTER of existing tables', () => {
  for (const f of ['database/migrations/009-transport-bookings.sql', 'database/migrations/011-booking-notifications.sql', 'database/migrations/010-transport-research-correction.sql']) {
    const sql = readFileSync(f, 'utf8').replace(/--.*$/gm, '');
    assert.doesNotMatch(sql, /^\s*(DROP\s|DELETE\s+FROM|ALTER\s+TABLE|UPDATE\s+\w+\s+SET|REPLACE\s+INTO)/im, f);
  }
});

test('wrangler.toml: production binding unchanged, preview bound to the isolated database', () => {
  const now = readFileSync('wrangler.toml', 'utf8');
  const before = baseFile('wrangler.toml');
  const marker = 'ENVIRONMENT = "production"';
  const prodSection = s => s.slice(0, s.indexOf(marker) + marker.length);
  assert.ok(before.includes(marker) && now.includes(marker));
  assert.equal(prodSection(now), prodSection(before), 'production config (everything through [vars]) is byte-identical');
  const preview = now.slice(now.indexOf('[[env.preview'));
  assert.match(preview, /\[\[env\.preview\.d1_databases\]\][^[]*database_id = "4bcada22-5fb9-40b0-991e-bd0ddbbc6011"/);
  assert.doesNotMatch(preview, /2071ab8c-f315-452e-92b3-547f1f1018e8/, 'preview never points at production D1');
  assert.match(preview, /PREVIEW_DB_ISOLATED = "true"/);
  assert.match(preview, /ENVIRONMENT = "preview"/);
});

test('no vehicle emojis anywhere in the site source', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const walk = d => readdirSync(d).flatMap(f => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
  const vehicle = /[\u{1F680}-\u{1F6A4}\u{1F6B2}\u{1F6E9}-\u{1F6EC}\u{1F6F3}-\u{1F6FC}\u{26F4}\u{26F5}\u{2708}]/u;
  for (const f of [...walk('src'), 'index.html', 'scripts/prerender.mjs']) {
    if (!/\.(jsx?|mjs|html|css)$/.test(f)) continue;
    assert.doesNotMatch(readFileSync(f, 'utf8'), vehicle, f);
  }
});
