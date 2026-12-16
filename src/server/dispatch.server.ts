// Server-only: staff edit where each dispatch base is and how its delivery fee is priced (§10).
// New prices apply to new quotes only; booked fees are already snapshotted on booking_items.
import { asc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { BookingRefused, type Db } from "./booking.server";
import { recordEdit, slugify } from "./catalog.server";
import { dispatchProfiles, resources, vendors } from "./db/schema";

export const dispatchBases = (db: Db) =>
  db
    .select({ base: dispatchProfiles, vendorName: vendors.name })
    .from(dispatchProfiles)
    .innerJoin(vendors, eq(dispatchProfiles.vendorId, vendors.id))
    .orderBy(asc(vendors.name), asc(dispatchProfiles.name))
    .then((rows) => rows.map((r) => ({ ...r.base, vendorName: r.vendorName })));

export const allVendors = (db: Db) =>
  db.select({ id: vendors.id, name: vendors.name }).from(vendors).orderBy(asc(vendors.name));

/** Things that leave from a base (trailers and the trailer pool). */
export const basedResources = (db: Db) =>
  db
    .select({
      id: resources.id,
      name: resources.name,
      vendorId: resources.vendorId,
      baseId: resources.dispatchProfileId,
    })
    .from(resources)
    .where(isNotNull(resources.dispatchProfileId))
    .orderBy(asc(resources.name));

export const dispatchInput = z.object({
  id: z.string().min(1),
  baseAddress: z.string().trim().min(5).max(300),
  includedKm: z.number().min(0).max(1000),
  perKm: z.number().min(0).max(100),
  minimumFee: z.number().min(0).max(10_000),
  contingencyPct: z.number().int().min(0).max(200),
  setupMinutes: z.number().int().min(0).max(600),
  teardownMinutes: z.number().int().min(0).max(600),
  /** §10: farther deliveries wait for staff sign-off; null = never. */
  reviewOverKm: z.number().min(0).max(5000).nullable().default(null),
  /** Service radius; farther addresses get no online price. null = no limit. */
  maxKm: z.number().min(0).max(5000).nullable().default(null),
  /** Travel fee at or above which a booking must last at least longTripMinHours. null = off. */
  longTripFee: z.number().min(0).max(10_000).nullable().default(null),
  longTripMinHours: z.number().min(0).max(24).nullable().default(null),
});

/** `checkAddress` must throw when Google can't place the address, so a typo never breaks every quote. */
export async function updateDispatchBase(
  db: Db,
  input: z.input<typeof dispatchInput>,
  deps: { checkAddress: (address: string) => Promise<unknown>; staffId: string },
) {
  const { id, ...fields } = dispatchInput.parse(input);
  try {
    await deps.checkAddress(fields.baseAddress);
  } catch {
    throw new BookingRefused("Google Maps couldn't find that address. Check it and try again.");
  }
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(dispatchProfiles)
      .where(eq(dispatchProfiles.id, id))
      .for("update");
    if (!before) throw new BookingRefused("That dispatch base no longer exists.");
    await tx.update(dispatchProfiles).set(fields).where(eq(dispatchProfiles.id, id));
    const edit = { staffId: deps.staffId, entity: "dispatch_profile", entityId: id };
    await recordEdit(tx, edit, before, fields);
  });
}

export const newDispatchInput = dispatchInput.omit({ id: true }).extend({
  vendorId: z.string().min(1),
  name: z.string().trim().min(2).max(80),
});

/** A new yard/warehouse for any vendor. Partner items with no trailer price delivery from their vendor's base. */
export async function createDispatchBase(
  db: Db,
  input: z.input<typeof newDispatchInput>,
  deps: { checkAddress: (address: string) => Promise<unknown>; staffId: string },
) {
  const { vendorId, name, ...fields } = newDispatchInput.parse(input);
  const id = `${vendorId}-${slugify(name)}`;
  if (id.endsWith("-")) throw new BookingRefused("Please use letters or numbers in the name.");
  try {
    await deps.checkAddress(fields.baseAddress);
  } catch {
    throw new BookingRefused("Google Maps couldn't find that address. Check it and try again.");
  }
  await db.transaction(async (tx) => {
    const [v] = await tx.select().from(vendors).where(eq(vendors.id, vendorId));
    if (!v) throw new BookingRefused("That vendor no longer exists.");
    const [taken] = await tx.select().from(dispatchProfiles).where(eq(dispatchProfiles.id, id));
    if (taken) throw new BookingRefused("This vendor already has a base with that name.");
    const row = { id, vendorId, name, ...fields };
    await tx.insert(dispatchProfiles).values(row);
    await recordEdit(
      tx,
      { staffId: deps.staffId, entity: "dispatch_profile", entityId: id },
      {},
      row,
    );
  });
  return id;
}

export const deleteBaseInput = z.object({ id: z.string().min(1) });

/**
 * Removes a base. Refused while a trailer still leaves from it, or if it's the vendor's last one
 * (their items would silently deliver free). Booked fees stay: they're snapshotted on booking_items.
 */
export async function deleteDispatchBase(
  db: Db,
  input: z.input<typeof deleteBaseInput>,
  deps: { staffId: string },
) {
  const { id } = deleteBaseInput.parse(input);
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(dispatchProfiles)
      .where(eq(dispatchProfiles.id, id))
      .for("update");
    if (!before) throw new BookingRefused("That dispatch base no longer exists.");
    const users = await tx
      .select({ name: resources.name })
      .from(resources)
      .where(eq(resources.dispatchProfileId, id));
    if (users.length)
      throw new BookingRefused(
        `Move ${users.map((u) => u.name).join(", ")} to another base first.`,
      );
    const siblings = await tx
      .select({ id: dispatchProfiles.id })
      .from(dispatchProfiles)
      .where(eq(dispatchProfiles.vendorId, before.vendorId));
    if (siblings.length < 2)
      throw new BookingRefused(
        "Each vendor needs at least one base so delivery can be priced. Add another base first.",
      );
    await tx.delete(dispatchProfiles).where(eq(dispatchProfiles.id, id));
    const edit = { staffId: deps.staffId, entity: "dispatch_profile", entityId: id };
    const gone = Object.fromEntries(Object.keys(before).map((k) => [k, null]));
    await recordEdit(tx, edit, before, gone);
  });
}

export const resourceBaseInput = z.object({
  resourceId: z.string().min(1),
  baseId: z.string().min(1),
});

/** Moves a trailer to another of its own vendor's bases. */
export async function setResourceBase(
  db: Db,
  input: z.input<typeof resourceBaseInput>,
  deps: { staffId: string },
) {
  const { resourceId, baseId } = resourceBaseInput.parse(input);
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(resources).where(eq(resources.id, resourceId)).for("update");
    const [b] = await tx.select().from(dispatchProfiles).where(eq(dispatchProfiles.id, baseId));
    if (!r || !b) throw new BookingRefused("That trailer or base no longer exists.");
    if (r.vendorId !== b.vendorId)
      throw new BookingRefused("A trailer can only leave from its own vendor's base.");
    await tx
      .update(resources)
      .set({ dispatchProfileId: baseId })
      .where(eq(resources.id, resourceId));
    const edit = { staffId: deps.staffId, entity: "resource", entityId: resourceId };
    await recordEdit(tx, edit, { baseId: r.dispatchProfileId }, { baseId });
  });
}
