-- Read-only pre/post release baseline for the production D1 database.
-- Run: npx wrangler d1 execute fijiboundless --remote --file=docs/release/baseline.sql
SELECT
  (SELECT COUNT(*) FROM facilities)                              AS facilities,
  (SELECT COUNT(*) FROM facilities WHERE is_active = 1)          AS active_facilities,
  (SELECT COUNT(*) FROM accessibility_features)                  AS accessibility_features,
  (SELECT COUNT(*) FROM verifications)                           AS verifications,
  (SELECT MAX(id) FROM verifications)                            AS max_verification_id,
  (SELECT COUNT(*) FROM verifications WHERE facility_id IN (110, 111)) AS verifs_110_111,
  (SELECT COUNT(*) FROM live_alerts)                             AS live_alerts,
  (SELECT COUNT(*) FROM villages)                                AS villages,
  (SELECT COUNT(*) FROM suggestions)                             AS suggestions,
  (SELECT COUNT(*) FROM searches_log)                            AS searches_log,
  (SELECT COUNT(*) FROM audit_log)                               AS audit_log,
  (SELECT COUNT(*) FROM sqlite_master WHERE name IN ('transport_bookings','transport_booking_events','provider_evidence')) AS booking_tables,
  datetime('now')                                                AS taken_at_utc;
