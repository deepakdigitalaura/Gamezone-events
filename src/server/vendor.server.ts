// Server-only: vendor-scoped queries. Every function takes vendorId from the signed-in
// session (asVendor in auth.server.ts) and filters by it — never trusts a client-sent id.
import { and, eq, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { z } from "zod";
import { decideInput, decideItem } from "./booking.server";
import {
  bookingItems,
  bookings,
  customers,
  listingDrafts,
  listings,
  reservations,
  resources,
} from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;

export async function vendorListings(db: Db, vendorId: string) {
  const own = await db.select().from(listings).where(eq(listings.vendorId, vendorId));
  const drafts = await db
    .select()
    .from(listingDrafts)
    .where(and(eq(listingDrafts.vendorId, vendorId), eq(listingDrafts.status, "pending")));
  return own.map((l) => ({
    id: l.id,
    name: l.name,
    description: l.description,
    price: l.price,
    unit: l.unit,
    status: l.status,
    images: l.images,
    draft: drafts.find((d) => d.listingId === l.id) ?? null,
  }));
}

/** No price/unit keys exist on this schema — the exclusion is structural, not a runtime strip. */
export const proposedFieldsInput = z.object({
  description: z.string().max(5000).optional(),
  images: z.array(z.string()).optional(),
});

export async function proposeDraft(
  db: Db,
  vendorId: string,
  listingId: string | null,
  rawFields: z.input<typeof proposedFieldsInput>,
) {
  const fields = proposedFieldsInput.parse(rawFields);
  if (listingId) {
    const [owned] = await db
      .select({ id: listings.id })
      .from(listings)
      .where(and(eq(listings.id, listingId), eq(listings.vendorId, vendorId)));
    if (!owned) throw new Error("Not your listing");
  }
  const [draft] = await db
    .insert(listingDrafts)
    .values({ listingId, vendorId, proposedFields: fields })
    .returning();
  return draft!;
}

export async function vendorResources(db: Db, vendorId: string) {
  return db.select().from(resources).where(eq(resources.vendorId, vendorId));
}

export const blockInput = z.object({
  resourceId: z.string(),
  from: z.coerce.date(),
  to: z.coerce.date(),
});

export async function blockAvailability(db: Db, vendorId: string, raw: z.input<typeof blockInput>) {
  const input = blockInput.parse(raw);
  const [owned] = await db
    .select({ id: resources.id })
    .from(resources)
    .where(and(eq(resources.id, input.resourceId), eq(resources.vendorId, vendorId)));
  if (!owned) throw new Error("Not your resource");
  const [row] = await db
    .insert(reservations)
    .values({
      resourceId: input.resourceId,
      qty: 1,
      blockedFrom: input.from,
      blockedTo: input.to,
      exclusive: true,
      status: "blocked",
    })
    .returning();
  return row!;
}

/** Days the vendor blocked by hand (not booking reservations), on their own resources. */
export async function vendorBlocks(db: Db, vendorId: string) {
  return db
    .select({
      id: reservations.id,
      resourceId: reservations.resourceId,
      from: reservations.blockedFrom,
      to: reservations.blockedTo,
    })
    .from(reservations)
    .innerJoin(resources, eq(resources.id, reservations.resourceId))
    .where(
      and(
        eq(resources.vendorId, vendorId),
        eq(reservations.status, "blocked"),
        isNull(reservations.bookingId),
      ),
    );
}

export async function unblockAvailability(db: Db, vendorId: string, reservationId: string) {
  const [row] = await db
    .select({ id: reservations.id })
    .from(reservations)
    .innerJoin(resources, eq(resources.id, reservations.resourceId))
    .where(
      and(
        eq(reservations.id, reservationId),
        eq(reservations.status, "blocked"),
        isNull(reservations.bookingId),
        eq(resources.vendorId, vendorId),
      ),
    );
  if (!row) throw new Error("No such block");
  await db.delete(reservations).where(eq(reservations.id, reservationId));
}

/** Requested items on this vendor's own listings still awaiting an answer. */
export async function vendorPendingItems(db: Db, vendorId: string) {
  return db
    .select({
      id: bookingItems.id,
      bookingId: bookingItems.bookingId,
      qty: bookingItems.qty,
      listingName: listings.name,
      eventStart: bookings.eventStart,
      eventEnd: bookings.eventEnd,
      address: bookings.address,
      customerName: customers.name,
    })
    .from(bookingItems)
    .innerJoin(listings, eq(listings.id, bookingItems.listingId))
    .innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
    .innerJoin(customers, eq(customers.id, bookings.customerId))
    .where(
      and(
        eq(listings.vendorId, vendorId),
        eq(bookingItems.approval, "pending"),
        eq(bookings.status, "pending_approval"),
      ),
    );
}

export async function vendorDecideItem(db: Db, vendorId: string, raw: z.input<typeof decideInput>) {
  const input = decideInput.parse(raw);
  const [owned] = await db
    .select({ id: bookingItems.id })
    .from(bookingItems)
    .innerJoin(listings, eq(listings.id, bookingItems.listingId))
    .where(and(eq(bookingItems.id, input.itemId), eq(listings.vendorId, vendorId)));
  if (!owned) throw new Error("Not your booking item");
  return decideItem(db, input);
}
