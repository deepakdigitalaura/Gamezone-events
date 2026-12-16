// Usage: bun scripts/own-products.ts           dry run: prints what would change, writes nothing
//        bun scripts/own-products.ts --apply   writes it (one transaction). Safe to rerun.
// Oct 31 2026 decision: the Grand River (GRI) products are Game Zone's own, not a partner's, and
// every product confirms automatically at checkout. So this:
//  1. moves every GRI listing to Game Zone's own vendor (no commission, no "partner" label);
//  2. sets every bookable non-trailer listing (not quote-only) to auto-confirm ("instant");
//  3. gives each one its own calendar `item-<id>` (1 unit, 60 min buffer; staff set the real
//     inventory in Admin → Products), shipping from the base it used before until staff give
//     the product its own location.
import { and, eq, inArray, ne, notInArray } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { TRAILER_CATEGORIES } from "@/server/booking.server";
import { itemResourceId } from "@/server/catalog.server";
import {
  dispatchProfiles,
  listingComponents,
  listings,
  resources,
  vendors,
} from "@/server/db/schema";

const apply = process.argv.includes("--apply");

await withDb(async (db) => {
  const [own] = await db.select().from(vendors).where(eq(vendors.ownInventory, true));
  if (!own) throw new Error("No own-inventory vendor (Game Zone) in the database");
  const rows = await db
    .select()
    .from(listings)
    .where(
      and(
        notInArray(listings.categoryId, TRAILER_CATEGORIES),
        ne(listings.bookingMode, "quote"),
        // Real partners (vendor portal) stay request-only on their own calendars.
        inArray(listings.vendorId, [own.id, "gri"]),
      ),
    );
  const gri = rows.filter((l) => l.vendorId === "gri");
  const toInstant = rows.filter((l) => l.bookingMode !== "instant");
  const comps = await db
    .select()
    .from(listingComponents)
    .where(inArray(listingComponents.listingId, rows.length ? rows.map((l) => l.id) : [""]));
  // Store products (gift cards, shirts…) are not rentals: a 1-unit calendar would sell out.
  const needCal = rows.filter(
    (l) => l.categoryId !== "store" && !comps.some((c) => c.listingId === l.id),
  );
  const bases = await db.select().from(dispatchProfiles);
  // The base each product shipped from before: its vendor's first base by name (createHold's rule).
  const baseOf = (vendorId: string) =>
    bases.filter((b) => b.vendorId === vendorId).sort((a, b) => a.name.localeCompare(b.name))[0];

  console.log(`Game Zone vendor: ${own.id} (${own.name})`);
  console.log(`GRI products to move to ${own.id}: ${gri.length}`);
  for (const l of gri) console.log(`  ${l.id}`);
  console.log(`To auto-confirm: ${toInstant.length}`);
  for (const l of toInstant) console.log(`  ${l.id} [${l.bookingMode}]`);
  console.log(`To give a calendar (1 unit, 60 min buffer): ${needCal.length}`);
  for (const l of needCal)
    console.log(`  ${itemResourceId(l.id)}  ships from: ${baseOf(l.vendorId)?.name ?? "(none)"}`);

  if (!apply) return console.log("\nDry run: nothing written. Rerun with --apply to write.");
  await db.transaction(async (tx) => {
    for (const l of needCal) {
      const rid = itemResourceId(l.id);
      await tx
        .insert(resources)
        .values({
          id: rid,
          vendorId: own.id,
          name: l.name,
          quantity: 1,
          bufferMinutes: 60,
          dispatchProfileId: baseOf(l.vendorId)?.id ?? null,
        })
        .onConflictDoNothing();
      await tx
        .insert(listingComponents)
        .values({ listingId: l.id, resourceId: rid, qty: 1 })
        .onConflictDoNothing();
    }
    if (toInstant.length)
      await tx
        .update(listings)
        .set({ bookingMode: "instant" })
        .where(
          inArray(
            listings.id,
            toInstant.map((l) => l.id),
          ),
        );
    if (gri.length) {
      const ids = gri.map((l) => l.id);
      await tx.update(listings).set({ vendorId: own.id }).where(inArray(listings.id, ids));
      await tx
        .update(resources)
        .set({ vendorId: own.id })
        .where(inArray(resources.id, ids.map(itemResourceId)));
    }
  });
  console.log("\nApplied.");
});
