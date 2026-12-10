// Browser acceptance suite (desktop + mobile). Not part of npm test: needs a running
// local server and two dev tools. See docs/BOOKING-RELEASE.md, section 'Re-run the tests'.
import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync } from 'node:fs';
const BASE = 'http://localhost:8788';
const AXE = readFileSync(process.env.AXE_PATH || 'node_modules/axe-core/axe.min.js', 'utf8');
const PW = 'local-e2e-admin';
const SHOTS = process.env.SHOTS_DIR || 'shots';
mkdirSync(SHOTS, { recursive: true });
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };

async function adminGet(path) {
  const r = await fetch(BASE + path, { headers: { 'X-Admin-Password': PW } });
  return r.json();
}
function future(days) { const d = new Date(Date.now() + 12 * 3600e3 + days * 864e5); return d.toISOString().slice(0, 10); }

// Strict check on what this release adds (scope); site-wide findings are
// reported separately so pre-existing issues stay visible without blocking.
async function axe(page, label, scope = '#main-content') {
  await page.evaluate(AXE + ';0');
  const run = ctx => page.evaluate(async c => (await window.axe.run(c === 'document' ? document : c, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations
    .map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes[0]?.target?.join(' ') })), ctx);
  const scoped = (await run({ include: [scope] })).filter(v => ['serious', 'critical'].includes(v.impact));
  ok(`axe WCAG 2.1 AA ${label} [new content]: no serious/critical`, scoped.length === 0, scoped.map(v => `${v.id}×${v.n} (${v.sample})`).join('; '));
  const site = (await run('document')).filter(v => ['serious', 'critical'].includes(v.impact));
  siteWide.push(...site.map(v => `${label}: ${v.id}×${v.n} (${v.sample})`));
}
const siteWide = [];

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const viewports = [
  { label: 'desktop', opts: { viewport: { width: 1366, height: 900 } } },
  { label: 'phone320', opts: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: iphone } },
  { label: 'tablet768', opts: { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: iphone } },
  { label: 'mobile', opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' } },
];

for (const { label, opts } of viewports) {
  const ctx = await browser.newContext(opts);
  // Never actually leave for WhatsApp during tests.
  await ctx.route('https://wa.me/**', r => r.fulfill({ status: 200, body: 'wa stub' }));
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push(String(e)));
  const badResponses = [];
  page.on('response', r => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });

  // Home → provider section → provider-specific booking
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  const navRows = await page.evaluate(() => { const n = document.querySelector('header'); return n ? Math.round(n.getBoundingClientRect().height) : 0 });
  ok(`${label}: header stays one row (64px)`, navRows <= 66, `${navRows}px`);
  const provHeading = page.getByRole('heading', { name: 'Wheelchair-accessible transport' });
  ok(`${label}: homepage shows transport provider section`, await provHeading.isVisible());
  await page.screenshot({ path: `${SHOTS}/${label}-home.png`, fullPage: false });
  await axe(page, `${label} / transport section`, 'section[aria-labelledby="home-transport-title"]');
  const overflowHome = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(`${label}: homepage has no horizontal scroll`, overflowHome <= 0, `overflow ${overflowHome}px`);

  await page.goto(BASE + '/accessible-transport', { waitUntil: 'networkidle' });
  const choice = async () => page.evaluate(() => {
    const p = document.querySelector('[data-testid="transfer-choice"]');
    const a = p && p.querySelector('a');
    return { shown: !!p && p.getClientRects().length > 0, text: p ? p.textContent : '', href: a ? a.href : '' };
  });
  for (const [path, c] of [['/accessible-transport', await choice()], ['/book-transport', (await page.goto(BASE + '/book-transport', { waitUntil: 'networkidle' }), await choice())]]) {
    ok(`${label}: ${path} distinguishes accessible transport (here) from standard transfers (Fiji Dash)`,
      c.shown && /wheelchair-accessible/.test(c.text) && /standard private transfer with Fiji Dash/.test(c.text)
      && c.href.startsWith('https://book.fijidash.com/') && /utm_source=fijiboundless\.com/.test(c.href), c.href);
  }
  await page.goto(BASE + '/accessible-transport', { waitUntil: 'networkidle' });
  ok(`${label}: transport page lists 4 operators incl. Care Mobility + Ability Fiji`, (await page.locator('article').count()) === 4 && await page.getByRole('heading', { name: 'Care Mobility' }).isVisible() && await page.getByRole('heading', { name: 'Ability Fiji' }).isVisible());
  ok(`${label}: unconfirmed leads listed separately`, (await page.getByText('Not confirmed accessible').count()) >= 3);
  await page.getByRole('button', { name: 'Suva & Central' }).click();
  ok(`${label}: area filter narrows to Suva operators`, (await page.locator('article').count()) === 1 && await page.getByRole('heading', { name: 'Care Mobility' }).isVisible());
  await page.getByRole('button', { name: 'All areas' }).click();
  const cols = await page.evaluate(() => new Set([...document.querySelectorAll('.prov-card')].map(a => Math.round(a.getBoundingClientRect().left))).size);
  const wantCols = { desktop: 3, tablet768: 2, phone320: 1, mobile: 1 }[label];
  ok(`${label}: operator cards in ${wantCols} column(s)`, cols === wantCols, `${cols} column(s)`);
  const firstBtn = page.locator('.prov-card').first().getByRole('link', { name: /Request transport, preferring/ });
  ok(`${label}: booking button visible without expanding details`, await firstBtn.isVisible());
  const emoji = await page.evaluate(() => /[\u{1F680}-\u{1F6A4}\u{1F6F3}-\u{1F6FC}\u{26F4}\u{26F5}]/u.test(document.body.innerText));
  ok(`${label}: no vehicle emoji on the page`, !emoji);
  const noPhotoPlaceholder = await page.evaluate(() => !document.body.innerText.includes('photo pending'));
  ok(`${label}: text-only cards, no fake photo placeholder`, noPhotoPlaceholder);
  const sticky = page.locator('.bk-sticky-cta');
  ok(`${label}: sticky request button only on phones/tablets`, (await sticky.isVisible()) === (label !== 'desktop'));
  const overflowTransport = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(`${label}: transport page has no horizontal scroll`, overflowTransport <= 0, `overflow ${overflowTransport}px`);
  ok(`${label}: every operator card says the booking team confirms suitability, availability and price`, (await page.locator('.prov-card', { hasText: 'will confirm vehicle suitability, availability and pricing' }).count()) === 4);
  ok(`${label}: site-level independence disclosure present`, await page.locator('#independence-disclosure').isVisible());
  ok(`${label}: unconfirmed operator offers a general enquiry, not a preferred booking`, await page.locator('.prov-card', { hasText: 'Ability Fiji' }).getByRole('link', { name: /general transport enquiry/ }).isVisible());
  await page.screenshot({ path: `${SHOTS}/${label}-transport.png`, fullPage: true });
  await axe(page, `${label} /accessible-transport`);
  await page.getByRole('link', { name: 'Request transport, preferring Tourist Transport Fiji (TTF)' }).click();
  await page.waitForURL(/\/book-transport\?provider=tourist-transport-fiji/);
  ok(`${label}: provider button pre-selects provider`, (await page.locator('#bk-prov').inputValue()) === 'tourist-transport-fiji');

  // Empty submit is blocked by the browser before any request
  let posted = 0;
  page.on('request', r => { if (r.url().endsWith('/api/bookings') && r.method() === 'POST') posted++; });
  await page.getByRole('button', { name: 'Send request' }).click();
  ok(`${label}: empty form is not sent`, posted === 0);
  await axe(page, `${label} /book-transport`);
  const overflowForm = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(`${label}: booking form has no horizontal scroll`, overflowForm <= 0, `overflow ${overflowForm}px`);

  // Fill in the form like a person
  const tag = `${label}-${Date.now()}`;
  await page.getByLabel('Pickup *').fill('Nadi International Airport');
  await page.getByLabel('Destination *').fill(`Sheraton Fiji Denarau (${tag})`);
  await page.getByLabel('Date *', { exact: true }).fill(future(14));
  await page.getByLabel('Pickup time (Fiji time) *').fill('15:20');
  await page.getByLabel('Return', { exact: true }).check();
  await page.getByLabel('Return date *').fill(future(21));
  await page.getByLabel('Return pickup time *').fill('09:30');
  await page.getByLabel('Passengers (including wheelchair users) *').selectOption('3');
  await page.getByLabel('Power wheelchair').check();
  await page.getByLabel('Must stay in wheelchair (lift or ramp vehicle)').check();
  await page.getByLabel('Other accessibility needs').fill('Power chair approx 140 kg, 64 cm wide');
  await page.getByLabel('Full name *').fill('E2E Test Traveller');
  const waNumber = `+61 4${String(Date.now()).slice(-8)}`;
  await page.getByLabel('WhatsApp number *').fill(waNumber);
  await page.getByLabel('Email *').fill(`e2e+${tag}@example.com`);
  await page.getByRole('checkbox').check();
  await page.screenshot({ path: `${SHOTS}/${label}-form-filled.png`, fullPage: true });

  // Spam trap must be invisible to autofill: not rendered, not focusable, no autofill-recognised names.
  const trap = await page.evaluate(() => {
    const i = document.querySelector('#bk-hpx');
    const label = document.querySelector('label[for="bk-hpx"]')?.textContent || '';
    return {
      rendered: i ? i.getClientRects().length > 0 : null,
      names: `${i?.id} ${i?.name} ${i?.getAttribute('autocomplete')} ${label}`.toLowerCase(),
      legacy: Boolean(document.querySelector('#bk-company')),
    };
  });
  ok(`${label}: spam trap is not rendered (autofill skips it)`, trap.rendered === false, JSON.stringify(trap));
  ok(`${label}: spam trap has no autofill-recognised name`,
    !/company|organi[sz]ation|name|email|phone|tel|address|street|city|postal|country/.test(trap.names) && !trap.legacy, trap.names);
  // Simulate an extension/autofill writing into the hidden field the way the CEO's browser did.
  await page.evaluate(() => {
    const i = document.querySelector('#bk-hpx');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Acme Pty Ltd');
    i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByText(/changed a hidden field/).waitFor();
  ok(`${label}: autofilled trap gives clear recovery steps, form kept`,
    (await page.getByText(/please press Send again/).isVisible()) && (await page.getByLabel('Full name *').inputValue()) === 'E2E Test Traveller');
  ok(`${label}: recovery clears the hidden field`, (await page.locator('#bk-hpx').inputValue()) === '');
  ok(`${label}: nothing saved for the rejected attempt`,
    (await adminGet(`/api/admin/bookings?q=${encodeURIComponent(`e2e+${tag}`)}`)).bookings.length === 0);

  // Double-click the submit button: must still produce exactly one booking
  const btn = page.getByRole('button', { name: 'Send request' });
  await btn.dblclick();
  await page.getByRole('heading', { name: 'Request received' }).waitFor();
  const ref = (await page.locator('text=/FB-\\d{6}-[2-9A-HJKMNP-Z]{5}/').first().textContent()).trim();
  ok(`${label}: confirmation shows booking reference`, /^FB-\d{6}-[2-9A-HJKMNP-Z]{5}$/.test(ref), ref);
  ok(`${label}: confirmation says nothing booked or charged`, await page.getByText('Nothing is booked or charged yet').isVisible());
  const focused = await page.evaluate(() => document.activeElement?.textContent);
  ok(`${label}: focus moves to confirmation heading`, focused === 'Request received');
  const top = await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().top);
  ok(`${label}: confirmation heading is on screen`, top >= 0 && top < 400, `h1 top ${Math.round(top)}px`);
  await page.screenshot({ path: `${SHOTS}/${label}-confirmation.png`, fullPage: false });
  await axe(page, `${label} confirmation`);

  const list = await adminGet(`/api/admin/bookings?q=${encodeURIComponent(`e2e+${tag}`)}`);
  ok(`${label}: double-click stored exactly one booking`, list.bookings.length === 1, `${list.bookings.length} row(s)`);
  const row = list.bookings[0];
  ok(`${label}: saved before WhatsApp, status new, no price`, row && row.status === 'new' && row.approved_fare_fjd === null && row.whatsapp_opened_at === null);
  ok(`${label}: preferred provider + source recorded`, row?.preferred_provider === 'tourist-transport-fiji' && row?.source_path === '/accessible-transport');

  // Same journey from a second, separate browser session: no second row, and
  // nothing of the first booking is shown.
  {
    const other = await browser.newContext(opts);
    const op = await other.newPage();
    await op.goto(BASE + '/book-transport', { waitUntil: 'networkidle' });
    await op.getByLabel('Pickup *').fill('Nadi International Airport');
    await op.getByLabel('Destination *').fill(`Sheraton Fiji Denarau (${tag})`);
    await op.getByLabel('Date *', { exact: true }).fill(future(14));
    await op.getByLabel('Pickup time (Fiji time) *').fill('15:20');
    await op.getByLabel('Return', { exact: true }).check();
    await op.getByLabel('Return date *').fill(future(21));
    await op.getByLabel('Return pickup time *').fill('09:30');
    await op.getByLabel('Passengers (including wheelchair users) *').selectOption('3');
    await op.getByLabel('Power wheelchair').check();
    await op.getByLabel('Must stay in wheelchair (lift or ramp vehicle)').check();
    await op.getByLabel('Full name *').fill('Different Person');
    await op.getByLabel('WhatsApp number *').fill(waNumber);
    await op.getByLabel('Email *').fill(`other+${tag}@example.com`);
    await op.getByRole('checkbox').check();
    await op.getByRole('button', { name: 'Send request' }).click();
    await op.getByRole('heading', { name: 'Request received' }).waitFor();
    const text = await op.locator('main').textContent();
    ok(`${label}: second session sees "already have this request" and no reference`, /already have this request/i.test(text) && !text.includes(ref) && !/FB-\d{6}-/.test(text));
    await other.close();
    const after2 = await adminGet(`/api/admin/bookings?q=${encodeURIComponent(waNumber.replace(/\D/g, ''))}`);
    ok(`${label}: still exactly one stored request for that journey`, after2.bookings.length === 1, `${after2.bookings.length}`);
  }

  // WhatsApp handover
  const wa = page.getByRole('link', { name: 'Continue on WhatsApp' });
  const href = await wa.getAttribute('href');
  ok(`${label}: WhatsApp link goes to ops number with reference`, href.startsWith('https://wa.me/6790000000?text=') && decodeURIComponent(href).includes(ref));
  const [popup] = await Promise.all([ctx.waitForEvent('page'), wa.click()]);
  await popup.close();
  await page.waitForTimeout(800);
  const after = await adminGet(`/api/admin/bookings?q=${ref}`);
  ok(`${label}: WhatsApp handover recorded`, Boolean(after.bookings[0]?.whatsapp_opened_at));

  // Admin queue
  await page.goto(BASE + '/admin', { waitUntil: 'networkidle' });
  await page.getByLabel('Admin password').fill(PW);
  await page.getByRole('button', { name: 'Enter' }).click();
  await page.getByRole('heading', { name: 'Booking queue' }).waitFor();
  await page.getByLabel('Search').fill(ref);
  const card = page.locator('article', { hasText: ref });
  await card.waitFor();
  ok(`${label}: admin queue shows the request`, await card.isVisible());
  await card.getByRole('button', { name: 'Update' }).click();
  await card.getByLabel('Status').selectOption('confirmed');
  await card.getByRole('button', { name: 'Save changes' }).click();
  const guard = card.getByRole('status');
  await guard.waitFor();
  ok(`${label}: admin cannot jump new → confirmed`, /cannot move/i.test(await guard.textContent()), await guard.textContent());
  await card.getByLabel('Status').selectOption('quote_supplied');
  await card.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(500);
  ok(`${label}: admin cannot quote without a fare`, /approved fare/i.test(await card.getByRole('status').textContent()));
  await card.getByLabel('Approved fare (FJ$)').fill('210');
  await card.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(900);
  const c2 = page.locator('article', { hasText: ref });
  if (!(await c2.getByLabel('Status').isVisible().catch(() => false))) await c2.getByRole('button', { name: 'Update' }).click();
  await c2.getByLabel('Status').selectOption('confirmed');
  await c2.getByLabel('Assigned provider').fill('tourist-transport-fiji');
  await c2.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(700);
  ok(`${label}: admin cannot confirm before operator acceptance + suitability check`, /operator accepted/i.test(await c2.getByRole('status').textContent()));
  // Record operator X's acceptance and suitability without confirming yet.
  await c2.getByLabel('Status').selectOption('quote_supplied');
  await c2.getByLabel(/Operator accepted this booking/).check();
  await c2.getByLabel(/Vehicle suitability checked/).check();
  await c2.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(900);
  const c3 = page.locator('article', { hasText: ref });
  if (!(await c3.getByLabel('Status').isVisible().catch(() => false))) await c3.getByRole('button', { name: 'Update' }).click();
  ok(`${label}: operator X's checks saved`, await c3.getByLabel(/Operator accepted this booking/).isChecked());
  // Reassign to operator Y: X's checks must clear and the fare must be reconfirmed.
  await c3.getByLabel('Assigned provider').fill('accessible-fiji-rosie');
  ok(`${label}: changing operator clears acceptance + suitability ticks`,
    !(await c3.getByLabel(/Operator accepted this booking/).isChecked()) && !(await c3.getByLabel(/Vehicle suitability checked/).isChecked()));
  ok(`${label}: changing operator explains the checks no longer apply`, await c3.getByText(/previous operator's acceptance and suitability checks no longer apply/).isVisible());
  await c3.getByLabel('Status').selectOption('confirmed');
  await c3.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(700);
  ok(`${label}: reassignment requires the fare to be reconfirmed`, /reconfirm the fare/i.test(await c3.getByRole('status').textContent()));
  await c3.getByLabel(/Fare reconfirmed with the new operator/).check();
  await c3.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(700);
  ok(`${label}: new operator cannot be confirmed on the old operator's checks`, /operator changed/i.test(await c3.getByRole('status').textContent()));
  await c3.getByLabel(/Operator accepted this booking/).check();
  await c3.getByLabel(/Vehicle suitability checked/).check();
  await c3.getByLabel(/Fare reconfirmed with the new operator/).check();
  await c3.getByLabel('Operational notes').fill('E2E: lift capacity confirmed by phone');
  await c3.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(900);
  const confirmed = await adminGet(`/api/admin/bookings?q=${ref}`);
  ok(`${label}: admin confirms with provider + fare`, confirmed.bookings[0]?.status === 'confirmed' && confirmed.bookings[0]?.approved_fare_fjd === 210
    && confirmed.bookings[0]?.assigned_provider === 'accessible-fiji-rosie' && confirmed.bookings[0]?.operator_accepted === 1);
  await page.getByRole('heading', { name: /totals, conversion/ }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/${label}-admin.png`, fullPage: false });
  await page.evaluate(() => document.querySelectorAll('section').forEach(sec => { if (/Booking|Bookings|provider evidence/i.test(sec.querySelector('h2')?.textContent || '')) sec.setAttribute('data-new', '1') }));
  await axe(page, `${label} /admin booking panels`, '[data-new]');

  // Regression: existing pages still render
  for (const path of ['/search', '/guides', '/guides/fiji-accessible-transport', '/guides/nadi-airport-accessibility', '/facility/110', '/concierge', '/tools/doorway-check', '/about', '/partner', '/contact', '/suggest']) {
    const res = await page.goto(BASE + path, { waitUntil: 'networkidle' });
    const h1 = await page.locator('h1').first().textContent().catch(() => '');
    ok(`${label}: ${path} renders`, res.status() === 200 && h1.length > 0, h1.slice(0, 60));
  }
  const guideText = await (await page.goto(BASE + '/guides/fiji-accessible-transport', { waitUntil: 'networkidle' }), page.locator('main').textContent());
  ok(`${label}: transport guide no longer claims one vehicle`, !/only wheelchair-lift vehicle/i.test(guideText) && /BraunAbility/.test(guideText));
  ok(`${label}: guide carries booking CTA`, await page.getByRole('link', { name: /Request accessible transport/ }).first().isVisible()
    && (await page.locator('[data-cta]').count()) >= 3);
  const fac = await (await fetch(BASE + '/api/facilities/110')).json();
  const f110 = fac.facility || fac;
  ok(`${label}: facility 110 API serves corrected research note`, /no longer the only wheelchair-lift vehicle/i.test(f110.verification_notes || '') && f110.verification_status === 'needs_update');
  const csp = consoleErrors.filter(e => /Content Security Policy|Refused to/i.test(e));
  const fontCsp = csp.filter(e => /fonts\.googleapis\.com/.test(e));
  ok(`${label}: no CSP violations from this release (Google Fonts preconnect is pre-existing)`, csp.length === fontCsp.length, csp.filter(e => !fontCsp.includes(e)).slice(0, 2).join(' | '));
  const jsErrors = consoleErrors.filter(e => !/Content Security Policy|Refused to|Failed to load resource/i.test(e));
  ok(`${label}: no JavaScript errors`, jsErrors.length === 0, jsErrors.slice(0, 3).join(' | '));
  const unexpected = badResponses.filter(r => r !== '400 POST /api/admin/bookings' && r !== '409 POST /api/admin/bookings' && r !== '400 POST /api/bookings');
  ok(`${label}: no unexpected failed requests (only deliberate guardrail 400/409)`, unexpected.length === 0, [...new Set(badResponses)].join(', '));
  // Growth follow-up: priority guide → contextual hero button → booking carries page, placement and entry channel.
  {
    const gctx = await browser.newContext(opts); // fresh session = fresh first-touch
    const gp = await gctx.newPage();
    let posted = null;
    await gp.route('**/api/bookings', async r => {
      if (r.request().method() === 'POST') { posted = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'e2e stub: not saved' }) }); }
      return r.continue();
    });
    await gp.goto(BASE + '/guides/fiji-airways-accessibility?utm_source=e2e_growth', { waitUntil: 'networkidle' });
    const hero = gp.locator('[data-cta="hero"]');
    const box = await hero.boundingBox();
    const vh = gp.viewportSize().height;
    ok(`${label}: airways guide shows its contextual booking button above the fold`, !!box && box.y + box.height <= vh && /Request an airport transfer/.test(await hero.textContent()), JSON.stringify(box));
    ok(`${label}: airways guide has contextual intro and end prompts`,
      (await gp.locator('[data-cta="intro"]').getByText('Landing at Nadi with a wheelchair?').count()) === 1 && (await gp.locator('[data-cta="end"]').count()) === 1);
    await hero.click();
    await gp.waitForURL(/\/book-transport\?/);
    const u = new URL(gp.url());
    ok(`${label}: guide button carries page + placement`, u.searchParams.get('from') === '/guides/fiji-airways-accessibility' && u.searchParams.get('cta') === 'hero', gp.url());
    await gp.getByLabel('Pickup *').fill('Nadi International Airport');
    await gp.getByLabel('Destination *').fill('Growth check hotel');
    await gp.getByLabel('Date *', { exact: true }).fill(future(30));
    await gp.getByLabel('Pickup time (Fiji time) *').fill('11:00');
    await gp.getByLabel('Power wheelchair').check();
    await gp.getByLabel('Some help getting in and out').check();
    await gp.getByLabel('Full name *').fill('E2E Growth Check');
    await gp.getByLabel('WhatsApp number *').fill('+679 000 0099');
    await gp.getByLabel('Email *').fill('growth@example.invalid');
    await gp.getByRole('checkbox').check();
    await gp.getByRole('button', { name: 'Send request' }).click();
    await gp.waitForTimeout(600);
    ok(`${label}: booking request carries source page, placement and first-touch channel`,
      posted?.source_path === '/guides/fiji-airways-accessibility' && posted?.cta === 'hero'
      && posted?.entry_channel === 'utm:e2e_growth' && posted?.entry_path === '/guides/fiji-airways-accessibility', JSON.stringify({ s: posted?.source_path, c: posted?.cta, ch: posted?.entry_channel, p: posted?.entry_path }));
    // Every priority guide: buttons present, no sideways scroll, and an accessibility scan of THAT page once its
    // facility cards have loaded (reduced motion so the scan sees the settled page, not a fade-in frame).
    await gp.emulateMedia({ reducedMotion: 'reduce' });
    for (const slug of ['fiji-airways-accessibility', 'fiji-accessible-transport', 'nadi-airport-accessibility', 'accessible-hotels-denarau', 'fiji-cruise-ship-accessibility']) {
      await gp.goto(BASE + `/guides/${slug}`, { waitUntil: 'networkidle' });
      await gp.locator('.skeleton').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      const ov = await gp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(`${label}: /guides/${slug} has hero + end booking buttons, no horizontal scroll`,
        (await gp.locator('[data-cta="hero"]').count()) === 1 && (await gp.locator('[data-cta="end"]').count()) === 1 && ov <= 0, `overflow ${ov}`);
      await axe(gp, `${label} /guides/${slug}`);
    }
    await gctx.close();
  }

  await ctx.close();
}
await browser.close();
const failed = results.filter(r => !r.pass);
console.log('\nPre-existing site-wide accessibility findings (outside this release):');
[...new Set(siteWide)].forEach(x => console.log('  - ' + x));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
