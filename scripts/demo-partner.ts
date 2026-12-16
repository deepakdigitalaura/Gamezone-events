// Usage: bun scripts/demo-partner.ts           dry run: prints what would be written
//        bun scripts/demo-partner.ts --apply   writes it (one transaction). Safe to rerun.
// A fake partner for trying the vendor portal before real partners join (after launch):
// vendor "demo-partner", one DRAFT listing (never on the public site) with its own calendar.
// Then: VENDOR_PASSWORD=... bun run vendor:add <email> "Demo Partner" demo-partner
import { asc, notInArray } from "drizzle-orm";
import { TRAILER_CATEGORIES } from "@/server/booking.server";
import { withDb } from "@/server/db/client.server";
import { categories, listingComponents, listings, resources, vendors } from "@/server/db/schema";

const apply = process.argv.includes("--apply");
const VENDOR = "demo-partner";
const LISTING = "demo-partner-bouncer";
const RESOURCE = `item-${LISTING}`;

await withDb(async (db) => {
  const [category] = await db
    .select()
    .from(categories)
    .where(notInArray(categories.id, [...TRAILER_CATEGORIES]))
    .orderBy(asc(categories.sortOrder))
    .limit(1);
  if (!category) throw new Error("No categories in the database");
  console.log(
    `Vendor ${VENDOR}, draft listing ${LISTING} (category ${category.id}), calendar ${RESOURCE}`,
  );
  if (!apply) return console.log("Dry run: nothing written. Rerun with --apply to write.");
  await db.transaction(async (tx) => {
    await tx
      .insert(vendors)
      .values({ id: VENDOR, name: "Demo Partner (test only)" })
      .onConflictDoNothing();
    await tx
      .insert(listings)
      .values({
        id: LISTING,
        slug: LISTING,
        vendorId: VENDOR,
        categoryId: category.id,
        kind: "rental",
        status: "draft",
        bookingMode: "request",
        name: "Demo Bouncer (test only)",
        description: "Sample item for testing the vendor portal. Not for sale.",
        price: 100,
        unit: "event",
      })
      .onConflictDoNothing();
    await tx
      .insert(resources)
      .values({ id: RESOURCE, vendorId: VENDOR, name: "Demo Bouncer", quantity: 1 })
      .onConflictDoNothing();
    await tx
      .insert(listingComponents)
      .values({ listingId: LISTING, resourceId: RESOURCE, qty: 1 })
      .onConflictDoNothing();
  });
  console.log("Written.");
});
