ALTER TABLE "listings" ALTER COLUMN "min_notice_hours" SET DEFAULT 24;--> statement-breakpoint
-- Client decision Nov 3 2026: 24h notice. Moves products still on the old 48h default.
UPDATE "listings" SET "min_notice_hours" = 24 WHERE "min_notice_hours" = 48;
