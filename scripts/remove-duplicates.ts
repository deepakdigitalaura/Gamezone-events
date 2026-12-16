// Usage: bun scripts/remove-duplicates.ts           dry run: prints what would change, writes nothing
//        bun scripts/remove-duplicates.ts --apply   writes it (one transaction). Safe to rerun.
// Oct 31 2026: six old placeholder rows duplicated material items on /rentals. Only these ids are
// touched (scripts/gri-selected.ts would also delete party packages and store products).
// A row a booking/order points at goes to draft instead; its own calendar and base go with it
// when nothing else uses them.
import { eq, inArray } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { itemResourceId } from "@/server/catalog.server";
import {
  bookingItems,
  dispatchProfiles,
  listingComponents,
  listings,
  reservations,
  resources,
  storeOrderItems,
} from "@/server/db/schema";

const DUPES = [
  "gri-pink-princess-castle",
  "gri-dual-axe-inflatable",
  "gri-adrenaline-rush",
  "gri-camo-obstacle-course",
  "gri-paddle-boats-lagoon",
  "gri-clown-toddler-bouncer",
];
const apply = process.argv.includes("--apply");

await withDb(async (db) => {
  const rows = await db.select().from(listings).where(inArray(listings.id, DUPES));
  const used = new Set([
    ...(await db.select({ id: bookingItems.listingId }).from(bookingItems)).map((r) => r.id),
    ...(await db.select({ id: storeOrderItems.listingId }).from(storeOrderItems)).map((r) => r.id),
  ]);
  const draft = rows.filter((l) => used.has(l.id) && l.status !== "draft");
  const del = rows.filter((l) => !used.has(l.id));
  console.log(`Found ${rows.length} of ${DUPES.length}`);
  for (const l of draft) console.log(`  draft   ${l.id} (${l.name}) — a booking points at it`);
  for (const l of del) console.log(`  delete  ${l.id} (${l.name})`);
  if (!apply) return console.log("\nDry run: nothing written. Rerun with --apply to write.");

  await db.transaction(async (tx) => {
    if (draft.length)
      await tx
        .update(listings)
        .set({ status: "draft" })
        .where(
          inArray(
            listings.id,
            draft.map((l) => l.id),
          ),
        );
    for (const l of del) {
      const rid = itemResourceId(l.id);
      await tx.delete(listingComponents).where(eq(listingComponents.listingId, l.id));
      await tx.delete(listings).where(eq(listings.id, l.id));
      const [res] = await tx.select().from(resources).where(eq(resources.id, rid));
      if (!res) continue;
      const busy =
        (await tx.select().from(reservations).where(eq(reservations.resourceId, rid))).length +
        (await tx.select().from(listingComponents).where(eq(listingComponents.resourceId, rid)))
          .length;
      if (busy) continue;
      await tx.delete(resources).where(eq(resources.id, rid));
      if (res.dispatchProfileId === rid)
        await tx.delete(dispatchProfiles).where(eq(dispatchProfiles.id, rid));
    }
  });
  console.log("\nWritten.");
});
