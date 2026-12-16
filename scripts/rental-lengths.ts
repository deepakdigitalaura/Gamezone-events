// Usage: bun scripts/rental-lengths.ts           dry run: prints what would change, writes nothing
//        bun scripts/rental-lengths.ts --apply   writes it (one transaction). Safe to rerun.
// Oct 31 2026: rentals are priced by length only (Admin → product → Rental lengths). Every rental
// without lengths gets the ones the checkout offered so far (2, 3, 4, 5, 6, 8 h, minus any that
// don't fit its daily hours), each at exactly what it charged before (rentalPrice on its old
// ladder / price), so no customer price changes. The listing price becomes the lowest one.
import { and, eq, ne, notInArray } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { TRAILER_CATEGORIES, hoursOf, ladderOf } from "@/server/booking.server";
import { rentalPrice } from "@/lib/booking-rules";
import { listings } from "@/server/db/schema";

const HOURS = [2, 3, 4, 5, 6, 8];
const apply = process.argv.includes("--apply");
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);

await withDb(async (db) => {
  const rows = await db
    .select()
    .from(listings)
    .where(
      and(
        eq(listings.kind, "rental"),
        notInArray(listings.categoryId, TRAILER_CATEGORIES),
        ne(listings.bookingMode, "quote"),
      ),
    );
  const todo = rows.filter((l) => !(l.details["durations"] as unknown[] | undefined)?.length);
  const plan = todo.map((l) => {
    const h = hoursOf(l);
    const window = h ? (mins(h.close) || 24 * 60) - mins(h.open) : 24 * 60;
    const ladder = ladderOf(l);
    const durations = HOURS.filter((x) => x * 60 <= window).map((x) => ({
      minutes: x * 60,
      price: rentalPrice({ unit: l.unit, price: l.price, ladder }, x),
    }));
    return { l, durations, price: Math.min(...durations.map((d) => d.price)) };
  });
  console.log(`Rentals: ${rows.length}, without lengths: ${todo.length}`);
  for (const { l, durations, price } of plan)
    console.log(
      `  ${l.id} [${l.status}, per ${l.unit}${ladderOf(l) ? ", ladder" : ""}] $${l.price} -> from $${price}: ` +
        durations.map((d) => `${d.minutes / 60}h $${d.price}`).join(", "),
    );
  const bad = plan.filter((p) => !p.durations.length);
  if (bad.length) throw new Error(`No length fits: ${bad.map((p) => p.l.id).join(", ")}`);
  if (!apply) return console.log("\nDry run: nothing written. Rerun with --apply to write.");
  await db.transaction(async (tx) => {
    for (const { l, durations, price } of plan)
      await tx
        .update(listings)
        .set({ price, details: { ...l.details, durations } })
        .where(eq(listings.id, l.id));
  });
  console.log("\nWritten.");
});
