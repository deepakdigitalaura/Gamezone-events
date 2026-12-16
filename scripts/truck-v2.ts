// One-off for the live DB (2026-10-29, trailer checkout v2). Run after db:migrate. Safe to rerun.
// Usage: bun scripts/truck-v2.ts
import { and, eq, inArray, isNull } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { listings, resources } from "@/server/db/schema";
import { seed } from "@/server/db/seed";

await withDb(async (db) => {
  await seed(db); // adds the packages, add-ons, resources, settings and GZE50; keeps admin edits
  // One gaming trailer on the site: the "Neon"/"Volt" placeholder listings go.
  await db
    .update(listings)
    .set({ status: "unavailable" })
    .where(inArray(listings.id, ["game-zone-truck-1", "game-zone-truck-2"]));
  // Packages reserve the pool, so the pool carries the yard's delivery pricing.
  await db
    .update(resources)
    .set({ dispatchProfileId: "gze-yard" })
    .where(and(eq(resources.id, "trailers"), isNull(resources.dispatchProfileId)));
});
console.log("Trailer checkout v2 data applied.");
