-- Migration 010 — Correct the outdated "only wheelchair-lift vehicle" claim.
--
-- Migration 006 recorded, for facility 110 (Tourist Transport Fiji), that it
-- was the only wheelchair-lift vehicle operator in Fiji with a 250 kg lift.
-- Current public sources list a 330 kg BraunAbility lift for TTF and two
-- lift-equipped LDV MIFA 9 vans for Accessible Fiji (Rosie Travel Group).
--
-- Additive only: the original verification rows are kept as history; the
-- site shows the newest verification. Status is 'needs_update' because these
-- facts are publicly documented, not yet re-inspected by the field team.
--
-- Guarded so it applies only to the expected facilities and only once.
-- Run (local):  wrangler d1 execute fijiboundless --local  --file=database/migrations/010-transport-research-correction.sql
-- Run (remote): only with CEO release approval — see docs/BOOKING-RELEASE.md

INSERT INTO verifications (facility_id, verified_by, verifier_name, verified_at, status, notes)
SELECT 110, 'staff', 'FijiBoundless research update 2026-12-10',
  -- strictly later than any existing row, even when run in the same second as a clean init
  MAX(datetime('now'), COALESCE((SELECT datetime(MAX(verified_at), '+1 second') FROM verifications WHERE facility_id = 110), datetime('now'))),
  'needs_update',
  'Research update: no longer the only wheelchair-lift vehicle in Fiji. Public listings state a BraunAbility platform lift, 330 kg maximum (chair + person), maximum chair width 66 cm, up to 8 passengers. Accessible Fiji (Rosie Travel Group) also operates lift-equipped vans. Number of TTF lift vehicles and base location to be confirmed by field inspection.'
WHERE EXISTS (SELECT 1 FROM facilities WHERE id = 110 AND name LIKE 'Tourist Transport Fiji%')
  AND NOT EXISTS (SELECT 1 FROM verifications WHERE facility_id = 110 AND verifier_name = 'FijiBoundless research update 2026-12-10');

INSERT INTO verifications (facility_id, verified_by, verifier_name, verified_at, status, notes)
SELECT 111, 'staff', 'FijiBoundless research update 2026-12-10',
  -- strictly later than any existing row, even when run in the same second as a clean init
  MAX(datetime('now'), COALESCE((SELECT datetime(MAX(verified_at), '+1 second') FROM verifications WHERE facility_id = 111), datetime('now'))),
  'needs_update',
  'Research update: accessible transfers now published under the Accessible Fiji brand (Rosie Travel Group) — two lift-equipped electric LDV MIFA 9 vans, up to 7 passengers plus one wheelchair user; electric mobility scooters not currently supported. Lift capacity to be confirmed by field inspection.'
WHERE EXISTS (SELECT 1 FROM facilities WHERE id = 111 AND name LIKE 'Rosie Holidays%')
  AND NOT EXISTS (SELECT 1 FROM verifications WHERE facility_id = 111 AND verifier_name = 'FijiBoundless research update 2026-12-10');
