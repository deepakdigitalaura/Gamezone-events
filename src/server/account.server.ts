// Server-only: what a signed-in customer may see. Bookings belong to whoever owns the email
// they were made with; the email is proven by the sign-in code, so matching on it is safe.
import { and, asc, desc, inArray, ne, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { bookingItems, bookings, customers, listings, payments } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;

export async function customerBookings(db: Db, email: string) {
  const mine = await db
    .select({ id: customers.id })
    .from(customers)
    .where(sql`lower(${customers.email}) = ${email.trim().toLowerCase()}`);
  if (!mine.length) return [];
  const rows = await db
    .select()
    .from(bookings)
    .where(
      and(
        inArray(
          bookings.customerId,
          mine.map((c) => c.id),
        ),
        // An unfinished checkout isn't a booking yet.
        ne(bookings.status, "held"),
      ),
    )
    .orderBy(desc(bookings.eventStart));
  if (!rows.length) return [];
  const ids = rows.map((b) => b.id);
  const items = await db
    .select({
      bookingId: bookingItems.bookingId,
      name: listings.name,
      qty: bookingItems.qty,
      lineTotal: bookingItems.lineTotal,
      approval: bookingItems.approval,
    })
    .from(bookingItems)
    .innerJoin(listings, sql`${listings.id} = ${bookingItems.listingId}`)
    .where(inArray(bookingItems.bookingId, ids));
  const paid = await db
    .select()
    .from(payments)
    .where(inArray(payments.bookingId, ids))
    .orderBy(asc(payments.createdAt));
  return rows.map((b) => ({
    id: b.id,
    status: b.status,
    eventStart: b.eventStart.toISOString(),
    eventEnd: b.eventEnd.toISOString(),
    address: b.address,
    total: b.total,
    amountPaid: b.amountPaid,
    items: items.filter((i) => i.bookingId === b.id),
    // Method and amount only: staff references (receipt ids) stay internal.
    payments: paid
      .filter((p) => p.bookingId === b.id)
      .map((p) => ({
        id: p.id,
        amount: p.amount,
        method: p.method,
        at: p.createdAt.toISOString(),
      })),
  }));
}
