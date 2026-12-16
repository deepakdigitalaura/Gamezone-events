// Server-only: staff edit listings (§6) and every staff edit is kept as change history (§15).
// New prices apply to new quotes only; booked prices are already snapshotted on booking_items.
import { and, asc, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { unavailable } from "@/lib/booking-rules";
import { BookingRefused, type Db } from "./booking.server";
import {
  categories,
  commissionRules,
  dispatchProfiles,
  listingComponents,
  listings,
  reservations,
  resources,
  staffEdits,
  users,
  vendors,
} from "./db/schema";

/** Stores only the fields that changed; an edit that changes nothing leaves no row. */
export async function recordEdit(
  db: Db,
  edit: { staffId: string; entity: string; entityId: string },
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  const same = (k: string) => JSON.stringify(before[k]) === JSON.stringify(after[k]);
  const changed = Object.keys(after).filter((k) => !same(k));
  if (!changed.length) return;
  const pick = (o: Record<string, unknown>) => Object.fromEntries(changed.map((k) => [k, o[k]]));
  await db.insert(staffEdits).values({ ...edit, before: pick(before), after: pick(after) });
}

export const recentEdits = (db: Db, limit = 30) =>
  db
    .select({ edit: staffEdits, by: users.email })
    .from(staffEdits)
    .innerJoin(users, eq(staffEdits.staffId, users.id))
    .orderBy(desc(staffEdits.createdAt))
    .limit(limit);

export const listingRows = (db: Db) =>
  db.select().from(listings).orderBy(asc(listings.kind), asc(listings.name));

/** The calendar a partner product books against: `item-<listing id>`, made on first save. */
export const itemResourceId = (listingId: string) => `item-${listingId}`;

/** Every listing's calendar(s): inventory, buffer, delivery base. */
export const listingResources = (db: Db) =>
  db
    .select({
      listingId: listingComponents.listingId,
      id: resources.id,
      quantity: resources.quantity,
      bufferMinutes: resources.bufferMinutes,
      dispatchProfileId: resources.dispatchProfileId,
    })
    .from(listingComponents)
    .innerJoin(resources, eq(listingComponents.resourceId, resources.id));

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Times are HH:MM (24 h)");

const httpsUrl = z.string().trim().url().startsWith("https://");
/** An uploaded photo's URL (R2), a link to one hosted elsewhere, or blank. */
const httpsLink = z.union([z.literal(""), httpsUrl]);

export const listingInput = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(5000),
  price: z.number().min(0).max(100_000),
  status: z.enum(["draft", "published", "unavailable"]),
  minNoticeHours: z
    .number()
    .int()
    .min(0)
    .max(24 * 365),
  /** Retail only; null = made to order. */
  stock: z.number().int().min(0).max(100_000).nullable(),
  leadDays: z.number().int().min(0).max(365),
  /** First = main photo. Empty = the built-in photos (or the category photo). */
  images: z.array(httpsUrl).max(5, "Up to 5 photos"),
  /** Partner products only: booking settings. Absent = leave them as they are. */
  booking: z
    .object({
      inventory: z.number().int().min(1).max(10_000),
      bufferMinutes: z
        .number()
        .int()
        .min(0)
        .max(24 * 60)
        .multipleOf(15),
      openTime: z.union([z.literal(""), hhmm]),
      closeTime: z.union([z.literal(""), hhmm]),
      durations: z
        .array(
          z.object({
            minutes: z
              .number()
              .int()
              .min(30)
              .max(24 * 60)
              .multipleOf(30),
            price: z.number().min(0).max(100_000),
          }),
        )
        .max(24)
        .refine((d) => new Set(d.map((x) => x.minutes)).size === d.length, "Each length once"),
      /** Minimum the customer pays up front; null = full payment only. */
      deposit: z.number().min(0).max(100_000).nullable(),
      /**
       * Where this product is kept; its travel fee is worked out from here. null = keep the
       * current base (imported products ship from their supplier's base until this is set).
       */
      location: z
        .object({
          address: z.string().trim().min(5, "Enter the product's address").max(300),
          lat: z.number().min(-90).max(90).nullable(),
          lng: z.number().min(-180).max(180).nullable(),
          includedKm: z.number().min(0).max(1000),
          perKm: z.number().min(0).max(1000),
          minimumFee: z.number().min(0).max(10_000),
        })
        .refine((l) => (l.lat == null) === (l.lng == null), "Enter both latitude and longitude")
        .nullable(),
      /** On: booked straight away (inventory permitting). Off: staff confirm each request. */
      autoConfirm: z.boolean(),
    })
    .refine((b) => !b.openTime === !b.closeTime, "Set both start and end time, or neither")
    .refine(
      (b) => !b.openTime || b.openTime < b.closeTime || b.closeTime === "00:00",
      "End time must be after start time",
    )
    .optional(),
});

export async function updateListing(
  db: Db,
  input: z.input<typeof listingInput>,
  deps: { staffId: string; checkAddress?: (place: string) => Promise<unknown> },
) {
  const { id, booking: b, ...plain } = listingInput.parse(input);
  const loc = b?.location;
  // A place Google can't route from would only fail later, at the customer's checkout.
  if (loc && deps.checkAddress)
    await deps.checkAddress(loc.lat != null ? `${loc.lat},${loc.lng}` : loc.address).catch(() => {
      throw new BookingRefused(
        "Google Maps can't find that location. Check the address or lat/long.",
      );
    });
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(listings).where(eq(listings.id, id)).for("update");
    if (!before) throw new BookingRefused("That listing no longer exists.");
    const fields: Partial<typeof listings.$inferInsert> = plain;
    if (b && before.kind === "rental") {
      // Rentals are priced by time only; the listing price is the shortest length's ("from $").
      if (!b.durations.length)
        throw new BookingRefused("Add at least one rental length and price.");
      fields.price = Math.min(...b.durations.map((d) => d.price));
    }
    if (b) {
      const { hours: _h, durations: _d, deposit: _p, ...rest } = before.details;
      fields.details = {
        ...rest,
        ...(b.openTime && { hours: { open: b.openTime, close: b.closeTime } }),
        ...(b.durations.length && { durations: b.durations }),
        ...(b.deposit != null && { deposit: b.deposit }),
      };
      if (before.bookingMode !== "quote")
        fields.bookingMode = b.autoConfirm ? "instant" : "request";
      await saveItemResource(tx, before, b);
    }
    await tx.update(listings).set(fields).where(eq(listings.id, id));
    await recordEdit(
      tx,
      { staffId: deps.staffId, entity: "listing", entityId: id },
      before,
      fields,
    );
  });
}

/**
 * Creates or updates the product's own calendar. Refused if bookings already on it wouldn't
 * fit the new inventory or buffer.
 */
async function saveItemResource(
  tx: Db,
  l: typeof listings.$inferSelect,
  b: NonNullable<z.infer<typeof listingInput>["booking"]>,
) {
  const rid = itemResourceId(l.id);
  const comps = await tx
    .select()
    .from(listingComponents)
    .where(eq(listingComponents.listingId, l.id));
  if (comps.some((c) => c.resourceId !== rid))
    throw new BookingRefused("This product books other items' calendars; edit those instead.");
  const [cur] = await tx.select().from(resources).where(eq(resources.id, rid)).for("update");
  let dispatchProfileId = cur?.dispatchProfileId ?? null;
  if (b.location) {
    // The product's own base row, `item-<listing id>`, same id as its calendar.
    const base = {
      id: rid,
      vendorId: l.vendorId,
      name: `${l.name} location`,
      baseAddress: b.location.address,
      lat: b.location.lat,
      lng: b.location.lng,
      includedKm: b.location.includedKm,
      perKm: b.location.perKm,
      minimumFee: b.location.minimumFee,
    };
    await tx
      .insert(dispatchProfiles)
      .values(base)
      .onConflictDoUpdate({ target: dispatchProfiles.id, set: base });
    dispatchProfileId = rid;
  }
  const next = {
    id: rid,
    vendorId: l.vendorId,
    name: l.name,
    quantity: b.inventory,
    bufferMinutes: b.bufferMinutes,
    dispatchProfileId,
  };
  if (cur) {
    const upcoming = await tx
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.resourceId, rid),
          inArray(reservations.status, ["held", "confirmed", "blocked"]),
          gt(reservations.blockedTo, new Date()),
        ),
      );
    // ponytail: rows keep the buffer they were blocked with; a new buffer applies to new bookings
    // (trailers use setBuffer, which shifts existing rows).
    const demands = upcoming.map((x) => ({
      resourceId: rid,
      qty: x.qty,
      start: x.blockedFrom,
      end: new Date(x.blockedTo.getTime() - cur.bufferMinutes * 60_000),
    }));
    if (unavailable([next], demands, []).length)
      throw new BookingRefused(
        `Bookings already on the calendar need more than ${b.inventory} at once, or closer than the new buffer`,
      );
  }
  await tx.insert(resources).values(next).onConflictDoUpdate({ target: resources.id, set: next });
  await tx
    .insert(listingComponents)
    .values({ listingId: l.id, resourceId: rid, qty: 1 })
    .onConflictDoNothing();
}

export const listingChoices = async (db: Db) => ({
  categories: await db.select().from(categories).orderBy(asc(categories.sortOrder)),
  vendors: await partnerRows(db),
  /** Who can own a new product: Game Zone first (trailers are set up under Trailer checkout). */
  owners: await db
    .select({ id: vendors.id, name: vendors.name })
    .from(vendors)
    .orderBy(desc(vendors.ownInventory), asc(vendors.name)),
});

export const newListingInput = z.object({
  name: z.string().trim().min(2).max(120),
  categoryId: z.string().min(1),
  vendorId: z.string().min(1),
  /** Rentals are priced by length in the editor; this is only the placeholder until then. */
  price: z.number().min(0).max(100_000).default(0),
  unit: z.enum(["hour", "event", "item"]).default("event"),
  description: z.string().trim().max(5000),
  imageUrl: httpsLink,
});

export const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Adds a rental as a draft that confirms automatically, with its own calendar (1 unit, 60 min
 * buffer). Staff set inventory, hours, lengths and location in the editor, then publish it.
 */
export async function createListing(
  db: Db,
  input: z.input<typeof newListingInput>,
  deps: { staffId: string },
) {
  const { imageUrl, ...f } = newListingInput.parse(input);
  const id = slugify(f.name);
  if (!id) throw new BookingRefused("Please use letters or numbers in the name.");
  return db.transaction(async (tx) => {
    const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, f.vendorId));
    if (!vendor) throw new BookingRefused("Please pick who owns it.");
    const [category] = await tx.select().from(categories).where(eq(categories.id, f.categoryId));
    if (!category) throw new BookingRefused("Please pick a category.");
    const row = {
      ...f,
      id,
      slug: id,
      kind: "rental" as const,
      bookingMode: "instant" as const,
      status: "draft" as const,
      images: imageUrl ? [imageUrl] : [],
    };
    const [made] = await tx.insert(listings).values(row).onConflictDoNothing().returning();
    if (!made) throw new BookingRefused("A listing with that name already exists.");
    const rid = itemResourceId(id);
    await tx
      .insert(resources)
      .values({ id: rid, vendorId: f.vendorId, name: f.name, quantity: 1, bufferMinutes: 60 });
    await tx.insert(listingComponents).values({ listingId: id, resourceId: rid, qty: 1 });
    await recordEdit(tx, { staffId: deps.staffId, entity: "listing", entityId: id }, {}, row);
    return id;
  });
}

export const categoryInput = z.object({
  /** Absent = a new category; its id is made from the name. */
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(60),
  blurb: z.string().trim().max(160),
  imageUrl: httpsLink,
  sortOrder: z.number().int().min(0).max(1000),
});

/** Adds or edits a category. Public pages list it once it has a published rental. */
export async function saveCategory(
  db: Db,
  input: z.input<typeof categoryInput>,
  deps: { staffId: string },
) {
  const { id: given, imageUrl, ...f } = categoryInput.parse(input);
  const fields = { ...f, image: imageUrl || null };
  const id = given ?? slugify(f.name);
  if (!id) throw new BookingRefused("Please use letters or numbers in the name.");
  return db.transaction(async (tx) => {
    const [before] = given
      ? await tx.select().from(categories).where(eq(categories.id, id)).for("update")
      : [];
    if (given && !before) throw new BookingRefused("That category no longer exists.");
    if (before) await tx.update(categories).set(fields).where(eq(categories.id, id));
    else {
      const [made] = await tx
        .insert(categories)
        .values({ id, ...fields })
        .onConflictDoNothing()
        .returning();
      if (!made) throw new BookingRefused("A category with that name already exists.");
    }
    const edit = { staffId: deps.staffId, entity: "category", entityId: id };
    await recordEdit(tx, edit, before ?? {}, before ? fields : { id, ...fields });
    return id;
  });
}

/** A partner's own rate: the commission rule naming only the vendor (no category/region). */
const vendorWide = and(isNull(commissionRules.categoryId), isNull(commissionRules.regionId));
const pctOf = (rate: number) => Math.round(rate * 10_000) / 100;

export async function partnerRows(db: Db) {
  const rules = await db.select().from(commissionRules).where(vendorWide);
  const rows = await db
    .select()
    .from(vendors)
    .where(eq(vendors.ownInventory, false))
    .orderBy(asc(vendors.name));
  return rows.map((v) => {
    const rule = rules.find((r) => r.vendorId === v.id);
    return {
      id: v.id,
      name: v.name,
      contactEmail: v.contactEmail ?? "",
      openTime: v.openTime ?? "",
      closeTime: v.closeTime ?? "",
      commissionPct: rule ? pctOf(rule.rate) : null,
    };
  });
}

export const partnerInput = z
  .object({
    /** Absent = a new partner; its id is made from the name. */
    id: z.string().min(1).optional(),
    name: z.string().trim().min(2).max(120),
    contactEmail: z.union([z.literal(""), z.string().trim().email()]),
    commissionPct: z.number().min(0).max(100),
    /** "HH:MM" or "" for not set; both or neither. */
    openTime: z.union([z.literal(""), hhmm]).default(""),
    closeTime: z.union([z.literal(""), hhmm]).default(""),
  })
  .refine((p) => !p.openTime === !p.closeTime, "Set both opening and closing time, or neither")
  .refine(
    (p) => !p.openTime || p.openTime < p.closeTime || p.closeTime === "00:00",
    "Closing time must be after opening time",
  );

/**
 * Adds or edits a partner and its own commission rate. Rates more specific than that
 * (per category/region) stay as they are; booked items keep the rate they were sold at.
 */
export async function savePartner(
  db: Db,
  input: z.input<typeof partnerInput>,
  deps: { staffId: string },
) {
  const {
    id: given,
    name,
    contactEmail,
    commissionPct,
    openTime,
    closeTime,
  } = partnerInput.parse(input);
  const id = given ?? slugify(name);
  if (!id) throw new BookingRefused("Please use letters or numbers in the name.");
  const rate = Math.round(commissionPct * 100) / 10_000;
  return db.transaction(async (tx) => {
    const [v] = given
      ? await tx.select().from(vendors).where(eq(vendors.id, id)).for("update")
      : [];
    if (given && !v) throw new BookingRefused("That partner no longer exists.");
    if (v?.ownInventory) throw new BookingRefused("Game Zone's own trucks don't pay commission.");
    const [rule] = v
      ? await tx
          .select()
          .from(commissionRules)
          .where(and(eq(commissionRules.vendorId, id), vendorWide))
      : [];
    const fields = {
      name,
      contactEmail: contactEmail || null,
      openTime: openTime || null,
      closeTime: closeTime || null,
    };
    if (v) await tx.update(vendors).set(fields).where(eq(vendors.id, id));
    else {
      const [made] = await tx
        .insert(vendors)
        .values({ id, ...fields })
        .onConflictDoNothing()
        .returning();
      if (!made) throw new BookingRefused("A partner with that name already exists.");
    }
    if (rule) await tx.update(commissionRules).set({ rate }).where(eq(commissionRules.id, rule.id));
    else await tx.insert(commissionRules).values({ vendorId: id, rate });
    const after = { ...fields, commissionPct: pctOf(rate) };
    const before = v
      ? {
          name: v.name,
          contactEmail: v.contactEmail,
          openTime: v.openTime,
          closeTime: v.closeTime,
          commissionPct: rule && pctOf(rule.rate),
        }
      : {};
    await recordEdit(tx, { staffId: deps.staffId, entity: "partner", entityId: id }, before, after);
    return id;
  });
}
