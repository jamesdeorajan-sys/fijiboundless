// Post-build static HTML for key public pages (search and AI crawlers that do
// not run JavaScript). For each route it writes dist/<route>.html — Cloudflare
// Pages serves /accessible-transport from accessible-transport.html, so URLs
// are unchanged — with its own <title>, description, canonical, Open Graph,
// JSON-LD (marked data-prerender, removed by useSEO on mount) and the same
// visible text the React page renders. React's createRoot replaces the static
// markup on load.
//
// dist/index.html is deliberately left generic: Pages also serves it as the
// fallback for every non-prerendered route (/facility/:id, /search, ...), so
// it must not carry one page's canonical URL or content.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { GUIDES } from '../src/data/guides.js'
import { PUBLIC_PROVIDERS, PROVIDER_LEADS, ACCESS_TYPES, EVIDENCE_LEVELS } from '../src/data/providers.js'
import { TRANSPORT_PAGE, TRANSPORT_FAQS, transportJsonLd, faqJsonLd } from '../src/data/transportPage.js'

const SITE = 'https://fijiboundless.com'
const DIST = process.argv[2] || 'dist'
const template = readFileSync(join(DIST, 'index.html'), 'utf8')

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// JSON inside <script>: neutralise "</script" and HTML comment openers.
const jsonForScript = o => JSON.stringify(o).replace(/</g, '\\u003c')

function breadcrumb(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` })),
  }
}

function render({ path, title, description, jsonLd = [], body }) {
  const url = `${SITE}${path}`
  let html = template
  const swap = (re, value, label) => {
    if (!re.test(html)) throw new Error(`prerender: ${label} not found in index.html`)
    html = html.replace(re, value)
  }
  swap(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, 'title')
  swap(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(description)}" />`, 'description')
  swap(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(title)}" />`, 'og:title')
  swap(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${esc(description)}" />`, 'og:description')
  swap(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${esc(url)}" />`, 'og:url')
  const head = [
    `<link rel="canonical" href="${esc(url)}" />`,
    ...jsonLd.map(o => `<script type="application/ld+json" data-prerender>${jsonForScript(o)}</script>`),
  ].join('\n  ')
  swap(/<\/head>/, `  ${head}\n</head>`, '</head>')
  swap(/<div id="root"><\/div>/, `<div id="root"><main id="main-content" class="prerender">${body}</main></div>`, 'root div')
  const file = join(DIST, `${path.replace(/^\//, '')}.html`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, html)
  return file
}

const navLinks = `<nav aria-label="Site"><a href="/">Home</a> · <a href="/accessible-transport">Accessible transport</a> · <a href="/book-transport">Request transport</a> · <a href="/guides">Guides</a> · <a href="/search">Find places</a></nav>`

const written = []

// /accessible-transport
written.push(render({
  path: TRANSPORT_PAGE.path,
  title: TRANSPORT_PAGE.title,
  description: TRANSPORT_PAGE.description,
  jsonLd: transportJsonLd(),
  body: `${navLinks}
<h1>${esc(TRANSPORT_PAGE.h1)}</h1>
<p>${esc(TRANSPORT_PAGE.intro)}</p>
<p><a href="/book-transport">Request accessible transport</a></p>
<h2>Accessible transport operators</h2>
<p>Independent operators, not FijiBoundless partners. Last reviewed ${esc(TRANSPORT_PAGE.reviewed)}.</p>
${PUBLIC_PROVIDERS.map(p => `<article>
<h3>${esc(p.name)}</h3>
<p>${esc(EVIDENCE_LEVELS[p.evidence]?.label || 'Unverified')} · ${esc(p.base)} · Accessibility: ${esc(ACCESS_TYPES[p.accessType])}</p>
<p>${esc(p.summary)}</p>
<ul>${p.features.map(f => `<li>${esc(f.text)}</li>`).join('')}</ul>
<p>Service area: ${esc(p.regions.join(', '))}</p>
${p.caveats?.length ? `<ul>${p.caveats.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
<p>Sources: ${p.sources.map(src => `<a href="${esc(src.url)}" rel="noopener">${esc(src.label)}</a>`).join(', ')}</p>
<p>${p.accessType === 'unknown' ? '<a href="/book-transport">Send a general enquiry</a>' : `<a href="/book-transport?provider=${esc(p.id)}">Request this operator</a>`}</p>
<p>Our Fiji booking team will confirm vehicle suitability, availability and pricing before your booking is confirmed.</p>
</article>`).join('\n')}
<h2>Being checked</h2>
<ul>${PROVIDER_LEADS.map(l => `<li><strong>${esc(l.name)}</strong> (not confirmed accessible): ${esc(l.claim)}</li>`).join('')}</ul>
<p>FijiBoundless is an independent booking and enquiry service. Listed transport providers are independent businesses; no affiliation or guaranteed fulfilment is implied. A preferred provider is a request only — our team confirms the operator's acceptance and vehicle suitability before any booking is confirmed.</p>
<h2>Questions</h2>
${TRANSPORT_FAQS.map(f => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('\n')}`,
}))

// /book-transport
written.push(render({
  path: '/book-transport',
  title: 'Book Accessible Transport in Fiji | FijiBoundless',
  description: 'Request a wheelchair-accessible airport or resort transfer in Fiji. Tell us your journey and mobility needs once — our Fiji team confirms a suitable vehicle and price.',
  jsonLd: [breadcrumb([['Home', '/'], ['Accessible transport', '/accessible-transport'], ['Request transport', '/book-transport']])],
  body: `${navLinks}
<h1>Request accessible transport</h1>
<p>One short form. Our Fiji team matches you with a suitable wheelchair-accessible vehicle, confirms the price with you, and books it. No online payment. Nothing is booked or charged until you agree.</p>
<noscript><p>The request form needs JavaScript. You can also reach us through the <a href="/contact">contact page</a>.</p></noscript>
<p><a href="/accessible-transport">Compare accessible transport operators</a></p>`,
}))

// /guides
written.push(render({
  path: '/guides',
  title: 'Accessible Fiji Travel Guides | FijiBoundless',
  description: 'Practical accessibility guides for Fiji: airports, transport, ferries, resorts, beaches and more, with verified facility data.',
  jsonLd: [breadcrumb([['Home', '/'], ['Guides', '/guides']])],
  body: `${navLinks}
<h1>Accessible Fiji travel guides</h1>
<ul>${GUIDES.map(g => `<li><a href="/guides/${esc(g.slug)}">${esc(g.h1)}</a> — ${esc(g.description)}</li>`).join('')}</ul>`,
}))

// /guides/:slug
for (const g of GUIDES) {
  written.push(render({
    path: `/guides/${g.slug}`,
    title: g.title,
    description: g.description,
    jsonLd: [
      breadcrumb([['Home', '/'], ['Guides', '/guides'], [g.h1, `/guides/${g.slug}`]]),
      ...(g.faqs?.length ? [faqJsonLd(g.faqs)] : []),
    ],
    body: `${navLinks}
<h1>${esc(g.h1)}</h1>
${(g.intro || []).map(p => `<p>${esc(p)}</p>`).join('\n')}
${g.transportCta
  ? `<p><strong>${esc(g.transportCta.heading)}</strong> ${esc(g.transportCta.text)} <a href="/book-transport?from=/guides/${esc(g.slug)}">${esc(g.transportCta.button)}</a></p>`
  : ''}
${g.faqs?.length ? `<h2>Frequently asked questions</h2>\n${g.faqs.map(f => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('\n')}` : ''}`,
  }))
}

console.log(`prerender: wrote ${written.length} pages`)
