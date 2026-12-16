// Usage: bun scripts/delete-booking.ts GZE-XXXXXXXX           dry run: prints what would go, writes nothing
//        bun scripts/delete-booking.ts GZE-XXXXXXXX --apply   deletes it (one transaction)
// For removing a test booking from a real database. Children come first because nothing here
// cascades; leads/store orders are only unlinked, since they exist in their own right.
import { eq, sql } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import {
  accessLinks,
  bookingItems,
  bookings,
  crewCheckins,
  leads,
  messages,
  payments,
  reservations,
  storeOrders,
} from "@/server/db/schema";

const ref = process.argv[2];
const apply = process.argv.includes("--apply");
if (!ref?.startsWith("GZE-")) {
  console.error("Usage: bun scripts/delete-booking.ts GZE-XXXXXXXX [--apply]");
  process.exit(1);
}

await withDb(async (db) => {
  // The customer-facing reference is derived, not stored: GZE- plus the id's first 8 chars.
  const id8 = ref.slice(4).toLowerCase();
  const [b] = await db
    .select()
    .from(bookings)
    .where(sql`left(${bookings.id}::text, 8) = ${id8}`);
  if (!b) {
    console.error(`No booking ${ref}`);
    process.exit(1);
  }
  console.log(`${ref}  ${b.eventDate} ${b.startTime}  ${b.status}  total ${b.total}  ${b.id}`);

  const children = [
    ["booking_items", bookingItems],
    ["reservations", reservations],
    ["payments", payments],
    ["messages", messages],
    ["crew_checkins", crewCheckins],
    ["access_links", accessLinks],
  ] as const;
  for (const [name, table] of children) {
    const rows = await db.select().from(table).where(eq(table.bookingId, b.id));
    console.log(`  ${name}: ${rows.length}`);
  }
  const unlink = [
    ["leads", leads],
    ["store_orders", storeOrders],
  ] as const;
  for (const [name, table] of unlink) {
    const rows = await db.select().from(table).where(eq(table.bookingId, b.id));
    console.log(`  ${name}: ${rows.length} (unlinked, kept)`);
  }

  if (!apply) {
    console.log("\nDry run. Rerun with --apply to delete.");
    return;
  }
  await db.transaction(async (tx) => {
    for (const [, table] of unlink)
      await tx.update(table).set({ bookingId: null }).where(eq(table.bookingId, b.id));
    for (const [, table] of children) await tx.delete(table).where(eq(table.bookingId, b.id));
    await tx.delete(bookings).where(eq(bookings.id, b.id));
  });
  console.log(`\nDeleted ${ref}.`);
});
