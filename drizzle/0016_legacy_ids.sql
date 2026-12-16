ALTER TABLE "booking_items" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "legacy_id" text;--> statement-breakpoint
ALTER TABLE "booking_items" ADD CONSTRAINT "booking_items_legacy_id_unique" UNIQUE("legacy_id");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_legacy_id_unique" UNIQUE("legacy_id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_legacy_id_unique" UNIQUE("legacy_id");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_legacy_id_unique" UNIQUE("legacy_id");