// Usage: bun scripts/quote-only.ts           dry run: prints what would change, writes nothing
//        bun scripts/quote-only.ts --apply   writes it (one transaction). Safe to rerun.
//
// Nov 27 2026 client decision: only what Game Zone supplies itself books through the cart
// (trailers, packages, truck add-ons, store). Everything imported from Grand River is quoted by
// hand — the customer uses the /inquiry form, staff confirm stock and price with the supplier,
// and only then does a booking exist. `booking_mode = "quote"` is that flag: the cart, the
// product pages and `createHold` all read it (staff can still book a quote item once they have
// the supplier's confirmation).
//
// Note: scripts/own-products.ts moved these listings under Game Zone's own vendor in October, so
// the vendor no longer identifies them — the imported slug prefix does.
import { and, eq, like, ne } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { listings } from "@/server/db/schema";

const apply = process.argv.includes("--apply");

await withDb(async (db) => {
  const rows = await db
    .select({
      id: listings.id,
      name: listings.name,
      vendorId: listings.vendorId,
      mode: listings.bookingMode,
    })
    .from(listings)
    .where(and(like(listings.id, "gri-%"), ne(listings.bookingMode, "quote")));

  if (!rows.length) {
    console.log("Nothing to change: every imported item is already quote-only.");
    return;
  }
  console.log(`${rows.length} item(s) would move to quote-only:`);
  for (const r of rows) console.log(`  ${r.id}  (${r.mode} -> quote)  ${r.name}`);

  if (!apply) {
    console.log("\nDry run. Rerun with --apply to write it.");
    return;
  }
  await db.transaction(async (tx) => {
    for (const r of rows)
      await tx.update(listings).set({ bookingMode: "quote" }).where(eq(listings.id, r.id));
  });
  console.log(`\nApplied: ${rows.length} item(s) are now quote-only.`);
});
