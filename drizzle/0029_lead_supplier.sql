ALTER TABLE "leads" ADD COLUMN "supplier_status" text DEFAULT 'not asked' NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "hold_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "supplier_cost" numeric(10, 2);