-- Migration 009 — Central accessible transport booking requests
--
-- Backs POST /api/bookings (public request form), the admin booking queue
-- (/api/admin/bookings*) and provider evidence intake from the field team
-- (/api/admin/provider-evidence).
--
-- A row here is a REQUEST, never a confirmed booking. Prices, availability
-- and confirmation are added by the human operations team only.
--
-- Additive only: no existing table is altered.
--
-- Run (local):  wrangler d1 execute fijiboundless --local  --file=database/migrations/009-transport-bookings.sql
-- Run (remote): only with CEO release approval — see docs/BOOKING-RELEASE.md

CREATE TABLE IF NOT EXISTS transport_bookings (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  reference            TEXT    NOT NULL UNIQUE,          -- e.g. FB-261210-7K3QX
  idempotency_key      TEXT    NOT NULL UNIQUE,          -- one per form session; blocks double submits
  handover_token       TEXT    NOT NULL,                 -- lets the customer's browser record the WhatsApp handover
  journey_fingerprint  TEXT    NOT NULL,                 -- SHA-256 of the normalised journey; atomic duplicate guard

  -- Journey
  pickup               TEXT    NOT NULL,
  destination          TEXT    NOT NULL,
  travel_date          TEXT    NOT NULL,                 -- YYYY-MM-DD (Fiji local)
  travel_time          TEXT    NOT NULL,                 -- HH:MM (Fiji local)
  trip_type            TEXT    NOT NULL CHECK(trip_type IN ('one_way','return')),
  return_date          TEXT,
  return_time          TEXT,
  passengers           INTEGER NOT NULL CHECK(passengers BETWEEN 1 AND 30),

  -- Accessibility
  wheelchair_type      TEXT    NOT NULL CHECK(wheelchair_type IN ('none','manual_folding','manual_rigid','power','scooter','other')),
  boarding_assistance  TEXT    NOT NULL CHECK(boarding_assistance IN ('none','some','full_transfer','stay_in_chair')),
  accessibility_needs  TEXT,

  -- Customer
  customer_name        TEXT    NOT NULL,
  whatsapp             TEXT    NOT NULL,                 -- digits only, international format, no '+'
  email                TEXT    NOT NULL,
  notes                TEXT,
  preferred_provider   TEXT,                             -- provider id from src/data/providers.js, optional
  source_path          TEXT,                             -- page the request started from (demand analytics)

  -- Operations (human team only)
  status               TEXT    NOT NULL DEFAULT 'new' CHECK(status IN (
                         'new','acknowledged','provider_contacted','quote_supplied',
                         'confirmed','completed','paid','cancelled'
                       )),
  cancel_reason        TEXT    CHECK(cancel_reason IS NULL OR cancel_reason IN (
                         'customer_cancelled','no_suitable_vehicle','no_provider_response',
                         'price_declined','duplicate','test','other'
                       )),
  assigned_provider    TEXT,
  approved_fare_fjd    REAL    CHECK(approved_fare_fjd IS NULL OR approved_fare_fjd >= 0),
  platform_revenue_fjd REAL    CHECK(platform_revenue_fjd IS NULL OR platform_revenue_fjd >= 0),
  ops_notes            TEXT,
  operator_accepted    INTEGER NOT NULL DEFAULT 0,          -- staff recorded the operator accepted this booking
  suitability_checked  INTEGER NOT NULL DEFAULT 0,          -- staff checked chair weight/width against the vehicle
  paid_at              TEXT,                                -- when status became 'paid' (revenue reporting date)

  whatsapp_opened_at   TEXT,
  version              INTEGER NOT NULL DEFAULT 0,          -- optimistic concurrency for staff edits
  erased_at            TEXT,                                -- personal details erased on request
  created_at           TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tb_status_created ON transport_bookings(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tb_created        ON transport_bookings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tb_dedupe         ON transport_bookings(journey_fingerprint, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tb_paid           ON transport_bookings(paid_at) WHERE paid_at IS NOT NULL;

-- Append-only history of every status / field change made by the ops team.
CREATE TABLE IF NOT EXISTS transport_booking_events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id    INTEGER NOT NULL REFERENCES transport_bookings(id) ON DELETE CASCADE,
  from_status   TEXT,
  to_status     TEXT    NOT NULL,
  changed_by    TEXT,
  detail        TEXT,                                    -- JSON of the fields changed
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tbe_booking ON transport_booking_events(booking_id, created_at DESC);

-- Field team / operator evidence about transport providers. Public provider
-- listings live in src/data/providers.js (version controlled, reviewed);
-- evidence lands here first and is promoted into that file after review.
CREATE TABLE IF NOT EXISTS provider_evidence (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id     TEXT    NOT NULL,
  evidence_level  TEXT    NOT NULL CHECK(evidence_level IN ('public_documented','operator_confirmed','physically_verified')),
  field           TEXT    NOT NULL,                      -- e.g. 'lift_capacity_kg', 'vehicle_count', 'photo'
  value           TEXT    NOT NULL,
  source_url      TEXT,
  photo_urls      TEXT,                                  -- JSON array
  image_rights    TEXT,                                  -- who owns the photo and what use was permitted
  inspector_name  TEXT,
  inspected_at    TEXT,
  notes           TEXT,
  review_status   TEXT    NOT NULL DEFAULT 'pending' CHECK(review_status IN ('pending','accepted','rejected')),
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_pe_provider ON provider_evidence(provider_id, created_at DESC);
