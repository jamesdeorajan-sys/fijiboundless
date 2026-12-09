# FijiBoundless central accessible-transport booking — release package

Branch: `feature/boundless-central-booking` · Command: VAIOS-BOUNDLESS-001 · GitHub Issue #1
Cloudflare account: Helpronline (`595101df…`) · Production D1 `fijiboundless` `2071ab8c-f315-452e-92b3-547f1f1018e8`
Development scope: **frozen** (CEO, 10 Dec 2026). Changes after `c3eb97b0` are corrections and release config only.

## Candidate commits

| Commit | What | Status |
|---|---|---|
| `c3eb97b0` | Booking system (all six requirements) | Pushed, CEO-approved |
| `85901e0` | Provider research correction (data and copy only) | Local, awaiting push approval |
| next | Preview D1 binding in `wrangler.toml` + this document | Local, awaiting push approval |

Independent acceptance (Codex) must run on the **final** SHA that will be released.

## What this release adds

| Requirement | Where |
|---|---|
| 1. Booking form (mobile-first, accessible) | `/book-transport` — `src/pages/BookTransport.jsx` |
| Durable save, unique reference, duplicate prevention | `POST /api/bookings` — `functions/_booking.js` |
| 2. Provider listings with evidence levels | `/accessible-transport`, homepage section — `src/data/providers.js`, `src/components/ProviderCards.jsx` |
| 3. WhatsApp handover after save | confirmation screen; `POST /api/bookings/handover` |
| 4. Admin queue, totals, conversion, revenue, unmet demand | `/admin` — `src/pages/admin/BookingAdmin.jsx`, `/api/admin/bookings*` |
| 5. Guide correction, CTAs, field evidence intake, health | `src/data/guides.js`, `BookingCTA`, `/api/admin/provider-evidence`, `/api/admin/bookings/health` |
| Database | `database/migrations/009-transport-bookings.sql` (3 new tables), `010-transport-research-correction.sql` (2 new verification rows) |

Not built, per the brief: provider dashboards, payments, dispatch, fleet tracking, chatbots, new domains or paid infrastructure.
Not built: automated provider *discovery* (needs an outbound crawler and AI spend — separate decision).

## Provider listings (as of 10 Dec 2026)

| Provider | Public | Status | Evidence |
|---|---|---|---|
| Tourist Transport Fiji (TTF) | Yes | Active — Nadi, airport, Denarau, Coral Coast | Public sources |
| Accessible Fiji (Rosie Travel Group) | Yes | Active — Nadi base | Public sources |
| Care Mobility | Yes | Active — **Suva–Nasinu–Nausori only**, launched Dec 2026 | Public sources (launch coverage) |
| Ability Fiji | No | Identified; one vehicle launched Nov 2026; no lift, area or booking details published | Public source; operator confirmation needed |
| Airport Shuttle Fiji | No | Appears to be a TTF trading name (same address, phone, ttf.com.fj email) | Public sources; operator confirmation needed |
| Spinal Injury Association, St John's | No | Community / medical services, not tourist transfers | Public sources |
| Epic Transfers & Tours | No | Third-party "wheelchair accessible" flag only | Too weak to list |

No listing claims a partnership. No listing shows a photo.

## Photo permissions — human team workflow

Photos never block the booking release. Each card shows "Vehicle photo pending provider permission" until this is done:

1. The field team asks the operator (template below) and keeps the written reply (email or WhatsApp screenshot).
2. In `/admin` → *Transport provider evidence*: provider, level *Confirmed by the operator* or *Physically inspected*, field `photo`,
   photo links, **Image rights** (who owns it, what use was allowed, date, who gave permission), inspector name.
3. Engineering promotes accepted photos into `src/data/providers.js` (`photo` + `imageRights`) in a reviewed commit. A test blocks
   any public photo without recorded rights.

Request template (for the human team to send; not sent by engineering):

> Bula [name], I'm [your name] from FijiBoundless (fijiboundless.com), a guide to accessible travel in Fiji. We list
> [operator] as an option for wheelchair users and send travellers' transport requests to operators like you — we are not
> claiming a partnership. May we use [these photos / photos we take of your accessible vehicle] on our listing, credited to
> [operator]? Could you also confirm: number of accessible vehicles, lift or ramp type, maximum weight (chair + person),
> maximum chair width, and the areas you serve? Vinaka.

## Preview database (provisioned 10 Dec 2026, CEO-approved)

- `fijiboundless-preview`, id `4bcada22-5fb9-40b0-991e-bd0ddbbc6011`, region OC, free, in the Helpronline account.
- Loaded: full schema plus migrations 001, 003, 004, 005, 007, 008, 009. Verified identical to a fully migrated database
  (12 tables, every column, 15 indexes). No facility seed data on preview, so facility lists there are empty. Bookings work.
- Bound to preview deployments by the `[[env.preview.d1_databases]]` block in `wrangler.toml`, with `PREVIEW_DB_ISOLATED="true"`.
  A regression test fails if preview ever points at the production id, or if any production setting changes.
- Until that commit is deployed, the code still refuses booking writes on any preview (`ENVIRONMENT=preview`).

## Production backup — run immediately before migrations

Baseline (read-only, 2026-12-09 22:04 UTC): facilities 114 (113 active) · accessibility_features 114 · verifications 122
(max id 122; facilities 110/111 have 2) · live_alerts 6 · villages 0 · suggestions 5 · searches_log 813 · audit_log 0 ·
booking tables 0. Counts may grow before release (for example from search logging); re-take them in step 2.

1. **Point-in-time bookmark** (D1 Time Travel is always on: 30 days on Workers Paid, 7 on Free; no cost):
   `npx wrangler d1 time-travel info fijiboundless --json` → record the bookmark in the private release log.
2. **Re-take the baseline counts** (the query in `docs/release/baseline.sql`) and record them.
3. **File export**: `npx wrangler d1 export fijiboundless --remote --output=fijiboundless-pre-booking-YYYYMMDD.sql`
   This file contains personal data (suggestion submitter emails). Keep it **off GitHub and out of chat**: store it in the
   CEO's private encrypted storage. Never commit it (`*.sql` exports are outside `database/`, and that folder holds only migrations).

## Production release — each gate needs CEO approval

Gate 0 — independent acceptance by Codex passes on the exact final SHA.
Gate 1 — merge to `main` / deploy that SHA (Pages builds from Git).
Gate 2 — backup (above), then migrations:
```
npx wrangler d1 execute fijiboundless --remote --file=database/migrations/009-transport-bookings.sql
npx wrangler d1 execute fijiboundless --remote --file=database/migrations/010-transport-research-correction.sql
```
Both are additive and safe to re-run. Run them **before** or immediately after the deploy: until 009 runs, the new booking
form returns a "try again" error and stores nothing (health check reports it).
Gate 3 — set `OPS_WHATSAPP_NUMBER` (authorised central number, digits with country code; CEO supplies) in Pages → Settings →
Variables (Production). Without it, customers get a saved request and reference but no WhatsApp button.
Gate 4 — smoke test on production (no customer messages):
1. `/api/admin/bookings/health` → 200, all checks OK.
2. Submit one request with your own details; confirm the reference appears in `/admin`, status *New*.
3. Cancel it with reason **Test** (excluded from all totals).
4. Confirm `/`, `/search`, `/guides/fiji-accessible-transport`, `/facility/110` load, and baseline counts are unchanged
   except for the new tables and the two new verification rows.

## Rollback

- **Code**: Cloudflare Pages → fijiboundless → Deployments → previous production deployment → *Rollback*. No URL or page was
  removed, so the old site works unchanged against the migrated database (it ignores the new tables).
- **Data, targeted (preferred)**: keep the new tables (they hold any real customer requests). To undo only the guide-note
  correction: `DELETE FROM verifications WHERE verifier_name = 'FijiBoundless research update 2026-12-10';` (2 rows; originals
  were never changed).
- **Data, full**: `npx wrangler d1 time-travel restore fijiboundless --bookmark=<bookmark from backup step 1>`.
  This overwrites the whole database and **loses any booking requests received after the bookmark**. Export
  `transport_bookings` first (`npx wrangler d1 export fijiboundless --remote --table=transport_bookings --output=...`).
  The command prints an undo bookmark; record it.

## Re-run the tests

```
npm ci && npm test                                   # 48 unit/regression tests, no network
npm run build
for f in database/schema.sql database/seed.sql database/locations.sql database/northern-expansion.sql database/migrations/0*.sql; do
  npx wrangler d1 execute fijiboundless --local --file="$f"; done
printf 'ADMIN_PASSWORD=local-e2e-admin\nOPS_WHATSAPP_NUMBER=6790000000\n' > .dev.vars
npx wrangler pages dev dist --port 8788              # without --d1, so it uses the migrated local DB
npm i --no-save playwright-core axe-core && node tests/e2e/booking-e2e.mjs   # 84 desktop + mobile checks
```
The suite allows 6 bookings per hour from one address (the real rate limit). Between repeated runs, clear it locally:
`npx wrangler d1 execute fijiboundless --local --command "DELETE FROM rate_limit_log"`.

## Known gaps (for acceptance to rate; not fixed — scope frozen)

1. Concurrent staff edits: last save wins (no version check). Identical repeat confirmations are no-ops.
2. Response time is recorded (event timestamps) but not shown as a metric.
3. Pre-existing site issues outside scope: low-contrast hero/footer/admin buttons, Google Fonts blocked by the existing CSP,
   footer link `fjitourismguide.com` may be a typo.
