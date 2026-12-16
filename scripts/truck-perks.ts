// One-off for the live DB (2026-10-29): add the perks checklist to already-seeded package rows.
// seed.ts uses onConflictDoNothing, so existing rows don't pick up new `details` fields on rerun.
// Usage: bun scripts/truck-perks.ts
import { inArray, sql } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { TRUCK_PACKAGE_PERKS, TRUCK_PACKAGES } from "@/server/db/seed";
import { listings } from "@/server/db/schema";

await withDb(async (db) => {
  await db
    .update(listings)
    .set({
      details: sql`${listings.details} || ${JSON.stringify({ perks: TRUCK_PACKAGE_PERKS })}::jsonb`,
    })
    .where(
      inArray(
        listings.id,
        TRUCK_PACKAGES.map((p) => p.id),
      ),
    );
});
console.log("Package perks applied.");
