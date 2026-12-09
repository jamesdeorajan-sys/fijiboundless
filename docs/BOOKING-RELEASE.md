# FijiBoundless central accessible-transport booking — release notes

Branch: `feature/boundless-central-booking` · Command: VAIOS-BOUNDLESS-001 · GitHub Issue #1

## What this release adds

| Requirement | Where |
|---|---|
| 1. Booking form (mobile-first, accessible) | `/book-transport` — `src/pages/BookTransport.jsx` |
| Durable save, unique reference, duplicate prevention | `POST /api/bookings` — `functions/_booking.js` |
| 2. Provider listings with evidence levels | `/accessible-transport`, homepage section — `src/data/providers.js`, `src/components/ProviderCards.jsx` |
| 3. WhatsApp handover after save | confirmation screen; `POST /api/bookings/handover` |
| 4. Admin booking queue, totals, conversion, revenue, unmet demand | `/admin` — `src/pages/admin/BookingAdmin.jsx`, `/api/admin/bookings*` |
| 5. Transport guide corrected; CTAs site-wide; field evidence intake; health checks | `src/data/guides.js`, `BookingCTA`, `/api/admin/provider-evidence`, `/api/admin/bookings/health` |
| Database | `database/migrations/009-transport-bookings.sql` (new tables), `010-transport-research-correction.sql` (adds corrected notes for facilities 110/111) |

Not built, per the brief: provider dashboards, payments, dispatch, fleet tracking, chatbots, new domains or infrastructure.
Not built yet: automated provider *discovery* (would need an outbound crawler and AI spend — needs a separate decision).

## Truthful pending states

- **No vehicle photos.** We hold no provider permission yet. Cards show "Vehicle photo pending provider permission". Add a photo only after
  the field team records `image_rights` through the admin evidence form.
- **No partnership claims.** Every card says the operator is independent.
- **WhatsApp button.** It appears only when `OPS_WHATSAPP_NUMBER` is set. Without it the customer still gets a saved request and a reference.
- **Three named providers were not found** (Care Mobility Fiji, Ability Fiji, Airport Shuttle Fiji). They stay in the registry as
  `not_identified` and are hidden from the public until the field team identifies them.

## Preview database isolation — read before any preview deploy

`wrangler.toml` sets `[env.preview.vars]` but no `[[env.preview.d1_databases]]`. Under Cloudflare's non-inheritable-key rule, a
preview either fails validation or has no isolated database. The booking API therefore **refuses to write on preview**
(`ENVIRONMENT=preview`) unless `PREVIEW_DB_ISOLATED="true"`. That guard depends on the preview really getting `ENVIRONMENT=preview`,
so confirm it in the Pages dashboard (Settings → Variables, Preview) before sharing any preview link.

To get a working hosted preview (CEO approval needed — it creates a free D1 database):
1. `npx wrangler d1 create fijiboundless-preview`
2. Add to `wrangler.toml`:
   ```toml
   [[env.preview.d1_databases]]
   binding = "DB"
   database_name = "fijiboundless-preview"
   database_id = "<id from step 1>"
   [env.preview.vars]
   ENVIRONMENT = "preview"
   PREVIEW_DB_ISOLATED = "true"
   ```
3. Apply schema + all migrations to `fijiboundless-preview` (`--remote`), then push the branch.

## Production release — each step needs CEO approval

1. **Secrets** (Pages → Settings → Variables, Production): `OPS_WHATSAPP_NUMBER` = the authorised central operations number,
   digits with country code (CEO to supply; not invented). `ADMIN_PASSWORD` already exists.
2. **Migrations** (production D1 `fijiboundless`, id `2071ab8c-f315-452e-92b3-547f1f1018e8`):
   ```
   npx wrangler d1 execute fijiboundless --remote --file=database/migrations/009-transport-bookings.sql
   npx wrangler d1 execute fijiboundless --remote --file=database/migrations/010-transport-research-correction.sql
   ```
   Both are additive and safe to re-run. Take a backup first: `npx wrangler d1 export fijiboundless --remote --output=backup-pre-booking.sql`
3. **Deploy**: merge to `main`, or `npm run deploy` from the release commit.
4. **Smoke test**: submit one request with cancel reason `test`, confirm it appears in /admin, then cancel it as `test` (excluded from totals).
   Check `/api/admin/bookings/health` returns 200.

## Rollback

- **Code**: Cloudflare Pages → Deployments → previous production deployment → "Rollback to this deployment". Old pages and URLs were
  never removed, so rollback is clean.
- **Data**: leave the new tables. They are unused by the old code and keep any customer requests already received. If removal is ever
  needed, export them first. To undo the corrected notes, delete the two `verifications` rows with
  `verifier_name = 'FijiBoundless research update 2026-12-10'` (the originals were never changed).

## Re-run the tests

```
npm ci && npm test                                   # 47 unit/regression tests, no network
npm run build
for f in database/schema.sql database/seed.sql database/locations.sql database/northern-expansion.sql database/migrations/0*.sql; do
  npx wrangler d1 execute fijiboundless --local --file="$f"; done
printf 'ADMIN_PASSWORD=local-e2e-admin\nOPS_WHATSAPP_NUMBER=6790000000\n' > .dev.vars
npx wrangler pages dev dist --port 8788              # note: without --d1, so it uses the migrated local DB
npm i --no-save playwright-core axe-core && node tests/e2e/booking-e2e.mjs   # 84 desktop + mobile checks
```
