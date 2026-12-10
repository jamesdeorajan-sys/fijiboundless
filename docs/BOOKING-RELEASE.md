# FijiBoundless central accessible-transport booking — release package

Branch: `feature/boundless-central-booking` · Command: VAIOS-BOUNDLESS-001 · GitHub Issue #1
Cloudflare account: Helpronline (`595101df…`) · Production D1 `fijiboundless` `2071ab8c-f315-452e-92b3-547f1f1018e8`
Development scope: **frozen** (CEO, 10 Dec 2026). Changes after `c3eb97b0` are corrections and release config only.

## Candidate commits (all on GitHub, `feature/boundless-central-booking`)

| Commit | What |
|---|---|
| `c3eb97b0` | Booking system (all six requirements) |
| `85901e0` | Provider research correction |
| `bacaaff5` | Preview D1 binding + release docs |
| `aead55c` | Codex acceptance blockers: exact-retry dedupe, optimistic concurrency + transitions, deterministic verification, privacy erase, response-time metric |
| `197a744` | Provider directory, mobile conversion, SEO / AI-search readiness |
| `15dad24` | Release package update (docs only) |
| `f3ce186` | Visual polish (independently accepted visual candidate) |
| `7a2c70f` | Final corrective release: the four remaining blockers + CEO copy clarification (7573536319) |
| `554e0cb` | Staff confirmation correction: operator reassignment invalidates the previous operator's checks |
| `3302bcf` | Guest booking rejection fix: spam trap could be autofilled (CEO browser test 7583682976) |
| `6c9bd35` | Routing delta (CEO 7587694301): dedicated Fiji guest number (config only) + held CEO booking alerts with atomic outbox |
| this commit | Go-live (CEO 7588481269): alerts via the existing approved NAT/FijiDash template; FijiDash vs FijiBoundless distinction; runbook |

Independent acceptance (Codex) must run on the **final SHA** recorded on Issue #1.

## Hosted preview (read-only evidence, 10 Dec 2026)

- Branch preview: https://feature-boundless-central-bo.fijiboundless.pages.dev · commit preview for `197a744`:
  https://9d380b35.fijiboundless.pages.dev (Pages deployment `9d380b35-6ae8-478b-b337-fdae8616fb1c`). Each later push
  gets its own commit URL on the GitHub check.
- Isolation, proven read-only: on the preview, `/api/facilities/110` → 404 and the transport list is empty. Production
  has facility 110, and the preview database (`fijiboundless-preview`) holds no facility data, so the preview reads the
  isolated database.
- Every preview response carries `X-Robots-Tag: noindex, nofollow`; admin endpoints return 401 with `no-store`.
- Bookings on the preview work, but the WhatsApp button only appears once the secret below is set for Preview.

## Production and rollback deployments (from Cloudflare's GitHub checks)

- Current production: `main` @ `9d598604` → Pages deployment `bb64eb7f-7f00-4aa3-8e43-ef50fa2eb84a`
  (https://bb64eb7f.fijiboundless.pages.dev). This is the **rollback target** for this release.
- Previous: `2d70d4d8` → `3c2603a8-ca04-4b6f-8629-fd56a94474b8`.
- Confirm in Pages → Deployments that `bb64eb7f` is still marked Production before release (a direct upload would not
  show on GitHub).

## Guest-facing WhatsApp — dedicated Fiji team (CEO 7587694301, supersedes the shared number below)

- The guest handover now goes to the **dedicated 24/7 Fiji human operations number +679 7•• ••11**. It was verified
  privately and exactly against FIT's authorised contact configuration (`config/contact.json` → `guest_support` and
  `official`, status OFFICIAL, CEO-confirmed official guest contact 2026-12-03). Read only; nothing in FIT changed.
- **Preview: configured 11 Dec 2026.** `OPS_WHATSAPP_NUMBER` (encrypted secret, Preview environment) was replaced with it.
- **Production: at release (Gate 3).** Set the same encrypted secret value for Production. The code is unchanged: the
  number only ever comes from this secret, and no number is in the repository.

## Superseded for FijiBoundless guests: shared operations WhatsApp (CEO-approved reuse, historical)

- Verified read-only against the live NAT/FijiDash dispatch configuration (`CONCIERGE_WHATSAPP_NUMBER` in
  `nadi-dispatch-api`, the same number on nadiairporttransfers.com's WhatsApp buttons): **+61 4•• ••• •145**. Nothing
  in NAT or FijiDash was changed.
- Not committed (public repo). Set it as an **encrypted secret** named `OPS_WHATSAPP_NUMBER` (digits only, country code
  first, no `+`) in Pages → fijiboundless → Settings → Variables and Secrets, for **Preview** now and **Production** at
  release. Or: `npx wrangler pages secret put OPS_WHATSAPP_NUMBER --project-name fijiboundless` (then choose the
  environment). The health check turns green once it is present.

## What this release adds

| Requirement | Where |
|---|---|
| 1. Booking form (mobile-first, accessible) | `/book-transport` — `src/pages/BookTransport.jsx` |
| Durable save, unique reference, duplicate prevention | `POST /api/bookings` — `functions/_booking.js` |
| 2. Provider listings with evidence levels | `/accessible-transport`, homepage section — `src/data/providers.js`, `src/components/ProviderCards.jsx` |
| 3. WhatsApp handover after save | confirmation screen; `POST /api/bookings/handover` |
| 4. Admin queue, totals, conversion, revenue, unmet demand | `/admin` — `src/pages/admin/BookingAdmin.jsx`, `/api/admin/bookings*` |
| 5. Guide correction, CTAs, field evidence intake, health | `src/data/guides.js`, `BookingCTA`, `/api/admin/provider-evidence`, `/api/admin/bookings/health` |
| Database | `database/migrations/009-transport-bookings.sql` (3 new tables), `010-transport-research-correction.sql` (2 new verification rows), `011-booking-notifications.sql` (CEO alert outbox) |

Not built, per the brief: provider dashboards, payments, dispatch, fleet tracking, chatbots, new domains or paid infrastructure.
Not built: automated provider *discovery* (needs an outbound crawler and AI spend — separate decision).

## Provider directory (as of 10 Dec 2026)

| Operator | Shown as | Accessibility type | Evidence |
|---|---|---|---|
| Tourist Transport Fiji (TTF) | Directory | Stays seated (lift) | Public. Lift weight **not published**: TTF page and listings differ (250 vs 330 kg). Reconcile privately with TTF. Airport Shuttle Fiji shown as its trading name. |
| Accessible Fiji (Rosie Travel Group) | Directory | Stays seated (lift) | Official site: 300 kg lift, 820 × 1240 mm platform, 7 + 1 wheelchair |
| Care Mobility | Directory | Stays seated | Launch coverage; Suva–Nausori only |
| Ability Fiji | Directory | Unknown | One vehicle reported Nov 2026; equipment and area unknown |
| Supreme, Pehicle, Epic, Fiji Golf Tours | "Being checked" list, no operator button | Not confirmed | Third-party listing flags or prospect only |
| Spinal Injury Assoc., St John's | Hidden | — | Community / medical, not tourist transfers |

No listing claims a partnership or availability. **No photos yet**: human-team photos and verification were not found in
Gmail, Issue #1 or the repo on 10 Dec. Add them through the admin evidence form (below) and engineering will publish
them as optimised WebP with descriptive alt text and dimensions.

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
Gate 2 — backup (above), then migrations, **before Gate 1's deploy goes live**:
```
npx wrangler d1 execute fijiboundless --remote --file=database/migrations/009-transport-bookings.sql
npx wrangler d1 execute fijiboundless --remote --file=database/migrations/010-transport-research-correction.sql
npx wrangler d1 execute fijiboundless --remote --file=database/migrations/011-booking-notifications.sql
```
All three are additive and safe to re-run, and the current live site ignores the new tables. Run them **before** the
deploy. The booking save and its CEO alert are one atomic write, so until 011 exists a save fails safely ("try again",
nothing stored; the health check reports it).
Gate 3 — set the Production encrypted secret `OPS_WHATSAPP_NUMBER` to the dedicated Fiji team number (digits only, country
code first; the same value as Preview). Without it, customers still get a saved request and reference, but no WhatsApp button.
Gate 3b — CEO booking alerts use the existing approved NAT/FijiDash template. They stay held (queued) until the three
Production secrets listed in "CEO booking-summary alerts" below are added; the core launch does not wait for that.
Alerts older than 48 hours expire rather than flooding the CEO at activation.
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
- **CEO alerts**: set `CEO_ALERTS_ENABLED = "false"` (or remove the Production secret `CEO_ALERT_WHATSAPP`) and redeploy.
  Queued alerts stay in `booking_notifications` and nothing is lost. To remove the feature entirely: roll back the code
  first, then `DROP TABLE booking_notifications;`.
- **Data, full**: `npx wrangler d1 time-travel restore fijiboundless --bookmark=<bookmark from backup step 1>`.
  This overwrites the whole database and **loses any booking requests received after the bookmark**. Export
  `transport_bookings` first (`npx wrangler d1 export fijiboundless --remote --table=transport_bookings --output=...`).
  The command prints an undo bookmark; record it.

## Re-run the tests

```
npm ci && npm test                                   # 101 unit/regression/SEO/blocker/reassignment/notification tests, no network
npm run build
for f in database/schema.sql database/seed.sql database/locations.sql database/northern-expansion.sql database/migrations/0*.sql; do
  npx wrangler d1 execute fijiboundless --local --file="$f"; done
printf 'ADMIN_PASSWORD=local-e2e-admin\nOPS_WHATSAPP_NUMBER=6790000000\n' > .dev.vars
npx wrangler d1 execute fijiboundless --local --file database/migrations/011-booking-notifications.sql
npx wrangler pages dev dist --port 8788              # without --d1, so it uses the migrated local DB
npm i --no-save playwright-core axe-core && node tests/e2e/booking-e2e.mjs   # 264 checks at 320/390/768/1366 px
```
The suite allows 6 bookings per hour from one address (the real rate limit). Between repeated runs, clear it locally:
`npx wrangler d1 execute fijiboundless --local --command "DELETE FROM rate_limit_log"`.

## Codex HOLD items (report 7568412372): resolution

| Item | Resolution | Test |
|---|---|---|
| Distinct destinations merged | Only exact retries of the whole journey are merged | `distinct journeys are never merged` |
| Conflicting staff reassignments both accepted | Version check inside one transaction; loser gets 409; one audit row | `concurrent conflicting staff edits` (mutation-checked) |
| Invalid status moves | Transition map; `paid` final, `cancelled` can reopen | `invalid status transitions are refused` |
| Old facility note served on same-second init | Facility API tie-breaks by id; 010 writes a later timestamp | `clean one-pass init` |
| Booking privacy | Codex's private finding not received. Own review: added an admin erase of personal details (anonymous totals kept), redacted event details, privacy notice on the form. **Codex to confirm its finding is covered.** | `privacy: erasing personal details` |
| Trial metrics | Totals verified; added average hours to first staff action | `trial metric` |
| WhatsApp | Verified privately (above); set as secret | Health check |

## Final corrective release (CEO command 10 Dec 2026, Codex handoff 7582118187)

| Blocker | What changed | Independent tests (`tests/release-blockers.test.mjs`) |
|---|---|---|
| 1. Privacy and session ownership | Only the browser session that created a booking (holds its idempotency key) gets its reference, handover token or a WhatsApp link built from it. A matching journey from any other session gets `already_received` with nothing stored disclosed. Previously the duplicate path returned the original booking's reference, token and the customer's name to whoever matched the journey. | A1–A4 |
| 2. Atomic duplicate prevention | Stored `journey_fingerprint` (SHA-256 of the normalised journey); one `INSERT … SELECT … WHERE NOT EXISTS (same journey in 15 min) ON CONFLICT(idempotency_key) DO NOTHING`, with the audit row in the same D1 batch (`changes() = 1`). | B1, B1b (worst-case race: all 6 sessions pass the pre-check, still 1 row), B2–B4 |
| 3. Staff confirmation safeguards | Confirming needs "operator accepted" and "vehicle suitability checked" recorded; operator, fare and checks lock after confirmation; no "completed" before the travel date; `paid_at` recorded once; the preferred provider is never auto-assigned. | C1–C4 |
| 4. Trial reporting accuracy | Test/duplicate cancellations excluded from every metric (WhatsApp-opened, status, mobility, routes included); revenue counted by date paid; daily = 31 whole Fiji days, monthly = 12 whole months. | D1–D3 |

The original private finding was never shared with engineering. Codex to confirm privately that blocker 1 matches it.
Mutation checks: each new guard removed in turn (atomic NOT EXISTS, owner-only response, pre-check leak, audit `changes()`,
operator/suitability check, lock, travel-date check, paid-date revenue, tests-in-totals, window off-by-one) → all caught.
Also fixed: a flaky test that expected zero reference collisions in 2,000 draws (birthday bound ~7%); a forced
collision is now proven to retry.

Copy (CEO clarification 7573536319): guest-friendly card line; site-level independence disclosure on the transport page,
booking form and prerendered HTML; unconfirmed-equipment operators (Ability Fiji) get a general enquiry, not a
preferred-operator request; "only verified" / "real-time / verified on the ground" claims replaced with evidence and
freshness wording (home hero, meta description, footer, Organization schema).

Preview database: the three booking tables were empty and were dropped and recreated from the final migration 009
(10 Dec 2026). Live schema compared to a fresh build of the repo migrations: 12 tables, every column, type,
nullability and default, and 16 indexes identical.

WhatsApp: CloudOps to install encrypted `OPS_WHATSAPP_NUMBER` in Preview only (Codex 7582118187); engineering did not
write Cloudflare configuration.

## Staff confirmation correction (CEO command 10 Dec 2026)

Defect: changing the assigned operator kept the previous operator's "operator accepted" and "vehicle suitability
checked" ticks, so a booking could be confirmed with a new operator on the old operator's checks.

- **Server (`updateBooking`).** Any change of operator clears both checks. They are kept only if the same save records
  them again for the new operator: `checks_for_provider` must equal the new operator. The audit row records
  `checks_reset: "operator_changed"`. Confirming then needs fresh checks; the error says the operator changed. Checks
  cannot be recorded with no operator assigned, and removing the operator clears them.
- **Fare.** When one operator is replaced by another and a fare exists, the save must re-enter a new fare or set
  `fare_reconfirmed: true`, which is recorded in the audit row. Re-sending the same fare does not count. A first
  assignment needs no reconfirmation.
- **Stale edits.** These are rejected by the existing version check (409). A form loaded before a reassignment can
  neither confirm nor restore the old operator.
- **Unchanged.** Confirmed bookings stay locked; the lock is now checked before the new rules, so it still answers 409.
- **Admin screen.** Editing the operator unticks both checks; they come back only if the original operator is put
  back. A note explains why. A "Fare reconfirmed with the new operator" tick appears when needed, and the checks are
  disabled while no operator is assigned. Every save sends which operator the checks were made for.
- **No schema change.** The preview and production databases are untouched.

| Test | What it proves |
|---|---|
| `tests/operator-reassignment.test.mjs` R1–R10 | Reassignment clears checks (and is audited); stale ticks or ticks attested for the old operator cannot confirm; fresh checks + reconfirmed fare can; fare must be reconfirmed or re-entered; a stale form is rejected with 409 and changes nothing; concurrent reassign vs confirm cannot both apply; no checks without an operator; unchanged operator keeps its checks; one-save first assignment still works; lock after confirmation still holds |
| e2e (all four widths) | Ticking X then switching to Y unticks both; explanatory note shown; saving demands fare reconfirmation, then fresh checks; confirmed booking ends with operator Y and acceptance recorded |

Mutation checks: no reset on reassignment → 8 tests fail; stale attestation accepted → 1; fare reconfirmation
removed → 1. Results: `npm test` 87/87; browser suite 244/244 (pre-existing site-wide contrast findings unchanged).

## Guest booking rejection fix (CEO browser test, Issue #1 7583682976)

**Cause.** The visible error "Request rejected" came only from the anti-spam trap field.
- The trap was hidden by moving it off-screen, and it had the id and label "Company".
- Browser autofill and password managers fill off-screen fields they recognise, and "company" is an organisation field
  they fill; `autocomplete="off"` does not stop address autofill.
- A guest with a saved profile was rejected on every send, because the filled value stayed in the form.

**Fix.**
- The trap is now not rendered (`display:none` / `hidden`), so autofill skips it; naive bots still fill it.
- It has a neutral name and label (`fb_hpx`, "Leave this empty"), with password-manager ignore hints.
- The server still rejects it, under both `hp_field` and the legacy `company` name.
- If it ever trips, nothing is saved; the form clears the field, keeps the guest's details and says "please press Send
  again".
- Rate limiting, validation, consent, atomic de-duplication and session ownership are unchanged.

**Tests.** Unit tests cover both trap names. The browser suite checks at each width that:
- the trap is not rendered
- its name, id and label contain no autofill keywords
- a simulated autofill write gives the recovery message with the form kept and nothing saved
- pressing Send again succeeds.

`npm test` 88/88; browser suite 264/264.

## CEO booking-summary alerts (CEO 7587694301, recipient confirmed 7588481269)

**What happens.** Every durably saved booking writes one `ceo_summary` row to `booking_notifications` in the **same
atomic batch** as the booking and its audit row (unique `dedupe_key` per booking). A duplicate or same-session
re-submit writes nothing; if the alert cannot be queued, the booking is not saved either. After the save response,
delivery runs in the background (`waitUntil`). It does not depend on the guest opening WhatsApp. Opening the admin
queue and `POST /api/admin/notifications/retry` also deliver anything due.

**Delivery reuses the existing approved NAT/FijiDash route, read-only.** This is the exact call the dispatch Worker has
used for the CEO's booking summaries since Issue #53 (Sept 2026):
- template `vakaviti_ops_health_alert`, language `en`, already Meta-approved
- two **named** parameters: `alert_summary` (one line of free text) and `timestamp`
- `POST https://graph.facebook.com/v19.0/{WHATSAPP_PHONE_ID}/messages`
- no new Meta template is needed.

Reliability rules:
- **Claim.** Each row is claimed with a conditional UPDATE and a 2-minute lease, so there are no duplicate sends.
- **Retries.** 429, 5xx and timeouts retry at 2/4/8/16 minutes, up to 5 attempts.
- **Permanent failures.** Other 4xx errors fail and show in the admin health panel. Stored errors are redacted.
- **Skips and expiry.** Test/duplicate cancellations and erased bookings are skipped; alerts unsent after 48 hours
  expire.

**Content (one line):**
> FijiBoundless accessible transport request FB-…: {pickup} -> {destination}, {date} {time}, {n} passenger(s).
> Status: {status}. Fare: {fare or "not set yet"}. Check the admin queue.

No name, phone, email, notes, wheelchair type or accessibility details are included.

**Recipient.** The CEO's Australian mobile ending •••145, confirmed in 7588481269. Verified read-only: it is identical
to the recipient the live NAT/FijiDash stream already uses (`platform_settings.admin_alert_phone` in
`nadi-marketplace-db`). The full number is never written to this public repository.
**Sender.** The existing WABA phone number behind `WHATSAPP_PHONE_ID`; the CEO says it ends •••4099. Engineering cannot
read that ID or token, so the sender is confirmed by the first live summary.

**Configuration.**
- Production: `CEO_ALERTS_ENABLED = "true"` in `wrangler.toml`. Delivery still **holds** until three encrypted
  Production secrets exist, so nothing sends before they are added.
- Preview: `"false"`, and Preview never sends (enforced in code).

**Activation: one step after go-live.** In Pages → fijiboundless → Settings → Variables and secrets, select
**Production** and add three encrypted secrets:
- `WHATSAPP_TOKEN`: the same permanent token NAT/FijiDash use. The CEO enters it; engineering never handles tokens.
- `WHATSAPP_PHONE_ID`: the same phone-number ID NAT/FijiDash use. The CEO enters it.
- `CEO_ALERT_WHATSAPP`: the confirmed recipient, digits only. It can be entered by engineering from the private
  verified value.

Then use Deployments → production → *Retry deployment*. The next genuine booking (or opening `/admin`) sends the queued
summaries from the last 48 hours. The admin health line `ceo_booking_alerts` shows "Active" with sent/failed counts.
The core booking launch does **not** wait for this.

**Evidence.** `tests/ceo-notifications.test.mjs` N1–N13 cover:
- the exact named-parameter Graph request, and no private fields in it
- one-line summary of at most 1,000 characters, and parameter safety
- atomic queueing; no alert for duplicates; no booking without an alert
- held when not configured, and on Preview
- no duplicates under concurrency
- independence from the guest's WhatsApp
- retry/backoff, permanent failure, attempt cap, lease reclaim
- skip and expiry
- the admin retry auth; guest link to the guest number only

## FijiDash referrals (preserved)

- **Banner and block.** The FijiDash top bar ("Arriving at Nadi? Book your private transfer with Fiji Dash") and the
  "See transfer fares" block are added at the edge by the `vakaviti-edge` Worker (v10, route on fijiboundless.com),
  not by this site's build. They therefore stay on every page after this deploy. Verified: production `bb64eb7f` and
  the candidate are identical here, because neither build contains the banner and the edge adds it to both.
- **Pre-rendered pages.** They have no `<footer>` in their static HTML, so the edge block still lands at the end of the
  page, outside the app, where it survives app start-up. The site CSP (`script-src 'self'`, inline styles allowed)
  still allows the bar's same-origin script.
- **Distinction.** `/accessible-transport` and `/book-transport` now say which service is which: wheelchair-accessible
  vehicles and boarding help are requested here, and a standard private transfer is booked with Fiji Dash
  (`book.fijidash.com`, tracked `utm_source=fijiboundless.com`). This is checked in the browser suite at all widths.
- **Unchanged.** Indexed URLs, the pre-rendered SEO pages, `robots.txt` and the sitemap. Nothing in FijiDash or
  `vakaviti-edge` was changed.

## Go-live runbook (after independent acceptance of the final SHA and the CEO release go-ahead)

1. **Backup.** `npx wrangler d1 time-travel info fijiboundless --json` → record the bookmark privately. Re-run
   `docs/release/baseline.sql`; the 2026-12-10 14:07 UTC baseline is facilities 114 (113 active), features 114,
   verifications 122 (max id 122), live_alerts 6, suggestions 5, searches_log 817, booking tables 0.
2. **Migrations 009 → 010 → 011 on production, before the deploy** (commands under Gate 2). Check that the four new
   tables exist and the 2 new verification rows are present.
3. **Guest number.** Production encrypted secret `OPS_WHATSAPP_NUMBER` = the Fiji team number (same value as Preview).
4. **Deploy.** Merge the accepted SHA to `main` (Pages builds production from `main`). Rollback target is
   `bb64eb7f-7f00-4aa3-8e43-ef50fa2eb84a`.
5. **Controlled synthetic test on fijiboundless.com.**
   - Submit one request named "SYNTHETIC TEST – do not contact", with a fake 679-000 number and a `.invalid` email.
   - Confirm it in `/admin` with status New, a queued (held) CEO alert, and a WhatsApp button pointing to the Fiji team
     number (not opened).
   - Cancel it with reason **Test**, which excludes it from totals.
   - Check that health returns 200, the FijiDash bar and block show, and `/`, `/search`,
     `/guides/fiji-accessible-transport` and `/facility/110` load.
6. **Search.** Resubmit `https://fijiboundless.com/sitemap.xml` in Google Search Console and Bing Webmaster Tools, and
   request indexing of `/accessible-transport` and `/book-transport`.
7. **CEO alerts.** Activate with the one step above; the core launch does not wait for it.

## Growth follow-up: guide conversion + attribution (branch `growth/boundless-guide-conversion`)

**Separate from the launch.** This branch is based on the launch candidate `c959929` and changes none of it. Ship it as a
normal follow-up deploy **after** go-live: merge to `main` after independent review. It needs **no migration and no new
configuration**.

**Based on** the CEO's Search Console export (3 months: 1,689 impressions, 37 clicks, 55 pages with impressions). The
five priority guides are fiji-airways-accessibility (513 impressions), fiji-accessible-transport (119),
fiji-cruise-ship-accessibility (119), nadi-airport-accessibility (109) and accessible-hotels-denarau (107).

**What changed (priority guides only; no new pages, URLs or canonicals):**
- **Contextual booking prompts.** A button near the top that is visible on phones without scrolling, a contextual box
  after the introduction, and a closing prompt after the FAQs. Each states the real model: the Fiji team confirms
  vehicle, availability and price; no online payment.
- **Meta descriptions.** At most 160 characters, ending with the accessible-transport offer. The Denarau description
  drops the unverifiable word "verified". **Titles are unchanged** because they already rank.
- **Prerendered pages** carry a crawlable contextual booking link. Sitemap `lastmod` is 2026-12-11 for these five pages
  only; the others keep their honest date.
- **Accessibility fixes found on these pages** (pre-existing contrast failures on shared components, WCAG AA):
  - the guide search button changed from #E8634A to #B83E26 (contrast 3.2 → 5.4:1)
  - the "Update Needed" badge changed from #E65100 to #B04500 (3.4 → 5.2:1)
  - the facility-card alert banner text changed from #E65100 to #B04500 (3.45 → 5.2:1)
- **Unchanged.** The FijiDash bar and block (`vakaviti-edge`), the transport-page FijiDash distinction, and all guide
  text, intros and FAQs. A regression guard enforces this byte for byte.

**Attribution (no cookies, no schema change):**
- **Booking page and placement.** Every booking button sends the page it was on (`source_path`) and its position
  (`cta` = hero / intro / end).
- **First arrival.** The first page of each browsing session records how the visitor arrived, as a category only:
  google, bing, other_search, ai_assistant, social, fijidash, vakaviti, `utm:<source>`, `referral:<host>` or direct.
  It is stored in sessionStorage and never as a full URL.
- **Storage.** Both are kept in the booking's first audit event. The server accepts only these exact shapes; anything
  else is dropped and never blocks a booking.

**Conversion reporting.** Admin → Booking statistics → **Bookings by source** shows booking page × first-arrival
channel, with requests → confirmed → conversion % → paid → revenue (FJD), plus requests by button position. It applies
the same "real demand" rule as every other metric, so test and duplicate cancellations never count.

**How to measure.**
- In Search Console, compare CTR and clicks for the five URLs over the 28 days before and after release.
- In admin, compare requests and confirmations from `/guides/...` pages by channel.
- Erasing a booking also removes its attribution.

**Tests.**
- `tests/growth-attribution.test.mjs` G1–G7 cover channel classification, first-touch capture and blocked storage,
  server validation, storage, conversion by source with test exclusion, guide content rules and wiring.
- Browser suite on all four widths: the top button is above the fold and carries page and placement, a tagged landing
  reaches the booking request, and all five guides have buttons, no horizontal scroll, and pass an axe WCAG 2.1 AA scan
  of that page once its facility cards have loaded.
- Mutation checks: attribution not stored → 3 fail; test bookings counted → 1; unvalidated channel → 1; Gemini read as
  Google → 1; internal referrer → 1.

## SEO and AI search: submit only after the approved production release

Ready in this candidate: prerendered HTML (title, description, canonical, JSON-LD, visible content) for
`/accessible-transport`, `/book-transport`, `/guides` and all 14 guides; canonical on every page; noindex on previews,
`/admin`, `/api/`; robots allows all public content (OAI-SearchBot stated explicitly); sitemap (29 URLs) with real
lastmod for changed pages.

After release, with verified property access:
1. Google Search Console (fijiboundless.com): resubmit `https://fijiboundless.com/sitemap.xml`; URL Inspection →
   Request indexing for `/accessible-transport`, `/book-transport`, `/guides/fiji-accessible-transport`; check the
   rendered HTML shows the operator list.
2. Bing Webmaster Tools: resubmit the sitemap; URL Submission for the same three URLs. IndexNow needs a key file at
   the site root (not added; separate approval).
3. Do not submit preview URLs. No ranking outcome is guaranteed.

## Known gaps (outside scope)

- Pre-existing: low-contrast hero/footer/admin buttons, Google Fonts blocked by the existing CSP, footer link
  `fjitourismguide.com` may be a typo.
- The home page `/` and facility pages are still client-rendered (generic static HTML) to keep the SPA fallback safe.
