// SEO / AI-search readiness: prerendered HTML, canonicals, noindex rules, robots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { onRequest as middleware } from '../functions/_middleware.js';
import { GUIDES } from '../src/data/guides.js';

const BASE = process.env.REGRESSION_BASE || '9d598604db2725df9286052ade65f2e75e153eb8';

test('prerendered pages: unique titles/descriptions, production canonicals, valid JSON-LD, real content', () => {
  if (!existsSync('dist/accessible-transport.html')) execSync('npm run build', { stdio: 'ignore' });
  const pages = ['/accessible-transport', '/book-transport', '/guides', ...GUIDES.map(g => `/guides/${g.slug}`)];
  const titles = new Set(); const descs = new Set();
  for (const path of pages) {
    const html = readFileSync(`dist${path}.html`, 'utf8');
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    const desc = html.match(/<meta name="description" content="([^"]+)"/)[1];
    titles.add(title); descs.add(desc);
    assert.equal((html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1], `https://fijiboundless.com${path}`, `${path} canonical`);
    assert.match(html, new RegExp(`<meta property="og:url" content="https://fijiboundless.com${path}"`));
    const blocks = [...html.matchAll(/<script type="application\/ld\+json" data-prerender>([\s\S]*?)<\/script>/g)];
    assert.ok(blocks.length >= 1, `${path} has JSON-LD`);
    for (const b of blocks) {
      const o = JSON.parse(b[1].replace(/\\u003c/g, '<'));
      assert.equal(o['@context'], 'https://schema.org');
    }
    const main = html.match(/<main id="main-content" class="prerender">([\s\S]*?)<\/main>/)[1];
    assert.equal((main.match(/<h1>/g) || []).length, 1, `${path} exactly one h1`);
    assert.ok(main.replace(/<[^>]+>/g, '').length > 200, `${path} has readable text`);
    assert.doesNotMatch(html, /pages\.dev/, `${path} no preview host leaks`);
  }
  assert.equal(titles.size, pages.length, 'titles unique');
  assert.equal(descs.size, pages.length, 'descriptions unique');
  const transport = readFileSync('dist/accessible-transport.html', 'utf8');
  for (const name of ['Tourist Transport Fiji', 'Accessible Fiji', 'Care Mobility', 'Ability Fiji']) assert.ok(transport.includes(name), name);
  assert.match(transport, /"@type":"ItemList"/);
  assert.match(transport, /"@type":"FAQPage"/);
  assert.match(transport, /"@type":"BreadcrumbList"/);
  const index = readFileSync('dist/index.html', 'utf8');
  assert.doesNotMatch(index, /rel="canonical"/, 'SPA fallback carries no canonical');
  assert.match(index, /<div id="root"><\/div>/, 'SPA fallback stays empty');
});

async function headersFor(url) {
  const res = await middleware({ request: new Request(url), next: async () => new Response('ok', { status: 200 }) });
  return res;
}

test('noindex: previews, admin and API; production public pages indexable', async () => {
  const prod = await headersFor('https://fijiboundless.com/accessible-transport');
  assert.equal(prod.headers.get('X-Robots-Tag'), null);
  for (const url of [
    'https://feature-boundless-central-booking.fijiboundless.pages.dev/accessible-transport',
    'https://abc123.fijiboundless.pages.dev/',
    'https://fijiboundless.com/admin',
    'https://fijiboundless.com/api/bookings',
  ]) {
    assert.equal((await headersFor(url)).headers.get('X-Robots-Tag'), 'noindex, nofollow', url);
  }
  const redirect = await headersFor('https://fijiboundless.pages.dev/guides');
  assert.equal(redirect.status, 301, 'old production pages.dev host still redirects');
  assert.match(prod.headers.get('Content-Security-Policy'), /default-src 'self'/, 'CSP unchanged');
});

test('middleware: only the noindex block was added to the original', () => {
  const before = execSync(`git show ${BASE}:functions/_middleware.js`, { encoding: 'utf8' });
  const now = readFileSync('functions/_middleware.js', 'utf8');
  const stripped = now
    .replace("\nconst PRODUCTION_HOSTS = new Set(['fijiboundless.com', 'www.fijiboundless.com']);", '')
    .replace(/\n\n  \/\/ Only the production site may be indexed\.[\s\S]*?\n  }\n/, '\n');
  assert.equal(stripped, before);
});

test('robots.txt: public content open to all crawlers incl. OAI-SearchBot; admin/API disallowed; sitemap listed', () => {
  const robots = readFileSync('public/robots.txt', 'utf8');
  assert.match(robots, /User-agent: \*\nAllow: \//);
  assert.match(robots, /User-agent: OAI-SearchBot\nAllow: \//);
  assert.match(robots, /Disallow: \/admin/);
  assert.match(robots, /Disallow: \/api\//);
  assert.doesNotMatch(robots, /Disallow: \/\s*$/m, 'site not blocked');
  assert.match(robots, /Sitemap: https:\/\/fijiboundless\.com\/sitemap\.xml/);
});
