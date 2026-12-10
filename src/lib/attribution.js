// First-touch attribution for booking conversion reporting.
//
// On the first page view of a browser session we record WHERE the visitor came
// from (a channel, never the full referrer URL) and WHICH page they landed on.
// It is kept in sessionStorage only (no cookies, nothing across sessions) and
// sent with a booking request, so the admin report can show which search
// engines, referral sites and pages produce genuine bookings.

const KEY = 'fb_entry_v1'

const SEARCH = [
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)(duckduckgo\.com|search\.yahoo\.com|yahoo\.com|ecosia\.org|baidu\.com|yandex\.[a-z]+|search\.brave\.com|qwant\.com)$/, 'other_search'],
]
const AI = /(^|\.)(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|copilot\.microsoft\.com|gemini\.google\.com|you\.com)$/
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|instagram\.com|t\.co|x\.com|twitter\.com|linkedin\.com|lnkd\.in|youtube\.com|tiktok\.com|pinterest\.[a-z.]+|reddit\.com|whatsapp\.com)$/

const clean = (v, max) => String(v || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max)

// Pure, so it can be tested and mirrored by the server's validation.
export function classifyEntry({ referrer = '', selfHost = '', utmSource = '' } = {}) {
  const utm = clean(utmSource, 40)
  if (utm) return `utm:${utm}`
  let host = ''
  try { host = referrer ? new URL(referrer).hostname.toLowerCase().replace(/^www\./, '') : '' } catch { host = '' }
  const self = String(selfHost || '').toLowerCase().replace(/^www\./, '')
  if (!host) return 'direct'
  if (self && host === self) return 'internal'
  if (host === 'gemini.google.com') return 'ai_assistant' // before the google search rule
  for (const [re, name] of SEARCH) if (re.test(host)) return name
  if (AI.test(host)) return 'ai_assistant'
  if (SOCIAL.test(host)) return 'social'
  if (/(^|\.)fijidash\.com$/.test(host)) return 'fijidash'
  if (/(^|\.)vakaviti\.ai$/.test(host)) return 'vakaviti'
  return `referral:${clean(host, 50)}`
}

export function cleanPath(p) {
  const path = String(p || '/').split(/[?#]/)[0]
  return /^\/[A-Za-z0-9\-/._]{0,119}$/.test(path) ? path : '/'
}

// Called once at app start. Keeps the FIRST entry of the session.
export function captureEntry(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return null
  try {
    const existing = win.sessionStorage.getItem(KEY)
    if (existing) return JSON.parse(existing)
    const params = new URLSearchParams(win.location.search)
    const entry = {
      channel: classifyEntry({ referrer: win.document.referrer, selfHost: win.location.hostname, utmSource: params.get('utm_source') }),
      path: cleanPath(win.location.pathname),
    }
    win.sessionStorage.setItem(KEY, JSON.stringify(entry))
    return entry
  } catch {
    return null // storage blocked: booking still works, just without attribution
  }
}

export function readEntry(win = typeof window !== 'undefined' ? window : null) {
  try { return JSON.parse(win.sessionStorage.getItem(KEY)) || null } catch { return null }
}
