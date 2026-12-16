-- Each gaming trailer gets its own calendar: both trucks become units of the "trailers" group,
-- so a package booking is assigned to one real trailer instead of drawing down a pooled count.
-- Data-driven on purpose: no trailer id is hardcoded in application code.
UPDATE "resources" SET "member_of" = 'trailers'
WHERE "id" IN ('game-zone-truck-1', 'game-zone-truck-2');--> statement-breakpoint

-- A named truck listing used to reserve the "trailers" pool as well as itself. With the group
-- resolving to a real trailer, that link would consume a second trailer for one booking.
-- Data-driven: the truck listings are whichever listings reserve a unit of the group.
DELETE FROM "listing_components"
WHERE "resource_id" = 'trailers'
  AND "listing_id" IN (SELECT "id" FROM "resources" WHERE "member_of" = 'trailers');
