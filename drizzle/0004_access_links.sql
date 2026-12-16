CREATE TYPE "public"."link_audience" AS ENUM('customer', 'crew');--> statement-breakpoint
CREATE TABLE "access_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"audience" "link_audience" NOT NULL,
	"booking_id" uuid,
	"store_order_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_links_one_target" CHECK (num_nonnulls("access_links"."booking_id", "access_links"."store_order_id") = 1),
	CONSTRAINT "access_links_crew_booking" CHECK ("access_links"."audience" <> 'crew' or "access_links"."booking_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "access_notes" text;--> statement-breakpoint
ALTER TABLE "access_links" ADD CONSTRAINT "access_links_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_links" ADD CONSTRAINT "access_links_store_order_id_store_orders_id_fk" FOREIGN KEY ("store_order_id") REFERENCES "public"."store_orders"("id") ON DELETE no action ON UPDATE no action;