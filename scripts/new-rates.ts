// Usage: bun scripts/new-rates.ts           dry run: prints what would change, writes nothing
//        bun scripts/new-rates.ts --apply   writes it. Safe to rerun.
// V1 master p11 (25 Nov 2026): new residential base rates before travel and HST. Existing
// bookings keep their own snapshotted totals, so this only affects new quotes. There is no
// approved new four-hour rate, so truck-pkg-4h (staff-only) is left alone.
import { eq } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { listings } from "@/server/db/schema";

const RATES: Record<string, number> = {
  "truck-pkg-1-5h": 499, // 90 min, was 429
  "truck-pkg-2h": 575, // 2 h, was 499
  "truck-pkg-3h": 699, // 3 h, was 649
};
const apply = process.argv.includes("--apply");

await withDb(async (db) => {
  for (const [id, price] of Object.entries(RATES)) {
    const [row] = await db.select().from(listings).where(eq(listings.id, id));
    if (!row) {
      console.log(`${id}: MISSING on this database`);
      continue;
    }
    if (row.price === price) {
      console.log(`${id}: already $${price}`);
      continue;
    }
    console.log(`${id}: $${row.price} -> $${price}${apply ? "" : "  (dry run)"}`);
    if (apply) await db.update(listings).set({ price }).where(eq(listings.id, id));
  }
});
