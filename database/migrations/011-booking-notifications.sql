-- 011: durable outbox for internal CEO booking-summary alerts (Issue #1, CEO 7587694301).
--
-- One row per saved booking, written in the SAME atomic batch as the booking
-- itself (see createBooking), so a saved request always has exactly one alert
-- queued and a rejected or duplicate request never has one. Delivery runs
-- separately and never depends on the guest opening or sending WhatsApp.
--
-- The row holds no customer contact or disability details: the summary is built
-- at send time from the booking (reference, route, date/time, passengers,
-- status, approved fare only).
--
-- Statuses:
--   pending  queued, or held because alerts are not activated/configured (see last_error)
--   sending  claimed by one delivery run (lease_until); reclaimed only after the lease expires
--   retry    temporary failure; next_attempt_at is the backoff time
--   sent     accepted by the WhatsApp Business API (provider_message_id)
--   failed   permanent failure or attempts exhausted (needs staff attention)
--   skipped  booking later marked as a test/duplicate before sending
--   expired  still unsent 48 hours after the booking (no stale catch-up floods)
--
-- Rollback: DROP TABLE booking_notifications; (and deploy the previous build first,
-- because this build writes to the table when it saves a booking).

CREATE TABLE IF NOT EXISTS booking_notifications (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id          INTEGER NOT NULL REFERENCES transport_bookings(id),
  kind                TEXT    NOT NULL CHECK (kind IN ('ceo_summary')),
  dedupe_key          TEXT    NOT NULL UNIQUE,
  status              TEXT    NOT NULL DEFAULT 'pending'
                              CHECK (status IN ('pending','sending','retry','sent','failed','skipped','expired')),
  attempts            INTEGER NOT NULL DEFAULT 0,
  next_attempt_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  lease_until         TEXT,
  last_error          TEXT,
  provider_message_id TEXT,
  created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT    NOT NULL DEFAULT (datetime('now')),
  sent_at             TEXT
);

CREATE INDEX IF NOT EXISTS idx_bn_due ON booking_notifications (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_bn_booking ON booking_notifications (booking_id);
