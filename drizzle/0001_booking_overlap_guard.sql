-- Two customers can never hold or book the same single-unit resource (e.g. Trailer 1) at
-- overlapping times. Buffers are already folded into blocked_from/blocked_to.
-- Expired holds must be set to 'released' (hold-expiry job, and at the start of each
-- booking transaction) so they stop blocking.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_valid_range" CHECK ("blocked_from" < "blocked_to");
--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_no_overlap"
  EXCLUDE USING gist ("resource_id" WITH =, tstzrange("blocked_from", "blocked_to", '[)') WITH &&)
  WHERE ("exclusive" AND "status" IN ('held', 'confirmed', 'blocked'));
