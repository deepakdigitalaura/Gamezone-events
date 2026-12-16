CREATE TYPE "public"."fulfilment" AS ENUM('shipping', 'pickup', 'event_delivery');--> statement-breakpoint
CREATE TYPE "public"."store_order_status" AS ENUM('quote_requested', 'quoted', 'awaiting_payment', 'paid', 'in_production', 'ready', 'fulfilled', 'cancelled');--> statement-breakpoint
CREATE TABLE "store_order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"listing_id" text NOT NULL,
	"qty" integer NOT NULL,
	"request" text,
	"unit_price" numeric(10, 2) NOT NULL,
	"line_total" numeric(10, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"status" "store_order_status" NOT NULL,
	"fulfilment" "fulfilment" NOT NULL,
	"shipping_address" text,
	"booking_id" uuid,
	"promised_by" timestamp with time zone,
	"proof_url" text,
	"approved_at" timestamp with time zone,
	"hold_expires_at" timestamp with time zone,
	"subtotal" numeric(10, 2) DEFAULT 0 NOT NULL,
	"shipping" numeric(10, 2) DEFAULT 0 NOT NULL,
	"tax" numeric(10, 2) DEFAULT 0 NOT NULL,
	"total" numeric(10, 2) DEFAULT 0 NOT NULL,
	"amount_paid" numeric(10, 2) DEFAULT 0 NOT NULL,
	"stripe_payment_intent_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_orders_stripe_payment_intent_id_unique" UNIQUE("stripe_payment_intent_id")
);
--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "lead_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "store_order_items" ADD CONSTRAINT "store_order_items_order_id_store_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."store_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_order_items" ADD CONSTRAINT "store_order_items_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_orders" ADD CONSTRAINT "store_orders_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_stock_not_negative" CHECK ("listings"."stock" >= 0);