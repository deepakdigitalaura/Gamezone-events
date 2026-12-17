// Usage: bun scripts/fix-rental-photos.ts           dry run: prints what would change, writes nothing
//        bun scripts/fix-rental-photos.ts --apply   writes it (one transaction). Safe to rerun.
//
// Dec 17 2026 UX audit: three rentals showed the wrong or unusable photo (a PAW Patrol cartoon on
// the Pink Princess Castle, the supplier's "Panel Choice Here" template on the C4 combo, other
// venues' logos on the cornhole boards). The replacements ship with the site in public/rentals/
// (sources in public/rentals/CREDITS.txt) — run --apply only once that deploy is live, or the
// rows would point at files the live site doesn't have yet.
import { inArray } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { listings } from "@/server/db/schema";

const apply = process.argv.includes("--apply");

const photos: Record<string, string> = {
  "gri-pink-princess-castle": "/rentals/pink-princess-castle.jpg",
  "gri-c4-fun-combo": "/rentals/c4-fun-combo.jpg",
  "gri-corn-hole": "/rentals/corn-hole-toss.jpg",
};

await withDb(async (db) => {
  const rows = await db
    .select({ id: listings.id, name: listings.name, images: listings.images })
    .from(listings)
    .where(inArray(listings.id, Object.keys(photos)));

  for (const id of Object.keys(photos))
    if (!rows.some((r) => r.id === id)) console.log(`  ${id}  NOT FOUND — skipped`);

  const changes = rows.filter((r) => r.images.length !== 1 || r.images[0] !== photos[r.id]);
  if (!changes.length) {
    console.log("Nothing to change: every photo is already replaced.");
    return;
  }
  for (const r of changes)
    console.log(
      `  ${r.id}  ${r.name}\n    now: ${JSON.stringify(r.images)}\n    new: ["${photos[r.id]}"]`,
    );

  if (!apply) {
    console.log("\nDry run. Rerun with --apply to write it.");
    return;
  }
  await db.transaction(async (tx) => {
    for (const r of changes)
      await tx
        .update(listings)
        .set({ images: [photos[r.id]!] })
        .where(inArray(listings.id, [r.id]));
  });
  console.log(`\nUpdated ${changes.length} listing(s).`);
});
