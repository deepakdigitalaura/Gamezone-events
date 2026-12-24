// Server-only: gaming trailer checkout reads (catalogue, slot availability) and the staff
// tools behind it (coupons, slot settings, time blocks). Pricing lives in createHold.
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { assignUnits, unavailable } from "@/lib/booking-rules";
import {
  checkoutOf,
  dateClosed,
  type AddonRules,
  type CheckoutOptions,
  type TruckSettings,
} from "@/lib/truck-pricing";
import { gridTimes, slotLabel, slotTimes } from "@/lib/truck-slots";
import { torontoParts, torontoTime } from "@/lib/utils";
import {
  ACTIVE_RESERVATIONS,
  BookingRefused,
  COUPON_USES,
  hoursOf,
  lockAndCheck,
  takenDemands,
  TRUCK_ADDON_CATEGORY,
  TRAILER_CATEGORIES,
  TRUCK_PACKAGE_CATEGORY,
  truckSettings,
  type Db,
} from "./booking.server";
import {
  bookings,
  categories,
  dispatchProfiles,
  coupons,
  leads,
  listingComponents,
  listings,
  reservations,
  resources,
  settings,
  vendors,
} from "./db/schema";
import { TRUCK_ADDONS } from "./db/seed";
import { enqueue } from "./outbox.server";

const addonRank = (id: string) => {
  const i = TRUCK_ADDONS.findIndex((a) => a.id === id);
  return i < 0 ? TRUCK_ADDONS.length : i;
};

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
/** Product hours when neither the product nor the trailer checkout sets any. */
const DAY_HOURS = { open: "09:00", close: "21:00" };

export async function truckCatalog(db: Db, staff: boolean) {
  const rows = await db
    .select()
    .from(listings)
    .where(
      and(
        inArray(listings.categoryId, [TRUCK_PACKAGE_CATEGORY, TRUCK_ADDON_CATEGORY]),
        eq(listings.status, "published"),
      ),
    )
    .orderBy(asc(listings.price));

  // Every other bookable product: booked on its own (`?product=`) or added to a party.
  const partnerRows = await db
    .select({ l: listings, category: categories.name })
    .from(listings)
    .innerJoin(categories, eq(listings.categoryId, categories.id))
    .where(
      and(
        eq(listings.status, "published"),
        notInArray(listings.categoryId, TRAILER_CATEGORIES),
        inArray(listings.kind, ["rental", "service"]),
      ),
    )
    .orderBy(asc(categories.sortOrder), asc(listings.price));

  const s = await truckSettings(db);
  return {
    packages: rows
      .filter((l) => l.categoryId === TRUCK_PACKAGE_CATEGORY && (staff || !l.details["adminOnly"]))
      .map((l) => ({
        id: l.id,
        name: l.name,
        label: String(l.details["label"] ?? ""),
        blurb: String(l.details["blurb"] ?? l.description),
        perks: Array.isArray(l.details["perks"]) ? (l.details["perks"] as string[]) : [],
        minutes: l.includedMinutes ?? 0,
        price: l.price,
        minNoticeHours: l.minNoticeHours,
      })),
    // Seed order is Ismail's display order; add-ons made in Admin follow, by price.
    addons: rows
      .filter((l) => l.categoryId === TRUCK_ADDON_CATEGORY)
      .sort((a, b) => addonRank(a.id) - addonRank(b.id))
      .map((l) => ({
        id: l.id,
        name: l.name,
        blurb: String(l.details["blurb"] ?? l.description ?? ""),
        price: l.price,
        extraMinutes: Number(l.details["extraMinutes"]) || 0,
      })),
    // Quote-only items (imported partner stock) carry no bookable price: they're listed as
    // interest checkboxes and the team quotes them separately.
    quoteListings: partnerRows
      .filter(({ l }) => l.bookingMode === "quote")
      .map(({ l, category }) => ({ id: l.id, name: l.name, category })),
    partnerListings: partnerRows
      .filter(({ l }) => l.bookingMode !== "quote")
      .map(({ l, category }) => {
        const h = hoursOf(l);
        const durations = ((l.details["durations"] as { minutes: number }[] | undefined) ?? [])
          .map((d) => d.minutes)
          .sort((a, b) => a - b);
        return {
          id: l.id,
          name: l.name,
          categoryId: l.categoryId,
          category,
          price: l.price,
          unit: l.unit,
          description: l.description,
          image: l.images[0] ?? null,
          hours: h ? `${slotLabel(h.open)}–${slotLabel(h.close)}` : null,
          /** Lengths the customer can pick when booking it on its own; [] = the standard list. */
          durations,
          minNoticeHours: l.minNoticeHours,
          deposit: typeof l.details["deposit"] === "number" ? l.details["deposit"] : null,
        };
      }),
    settings: {
      startSlots: s.startSlots,
      popularSlot: s.popularSlot,
      deposit: s.deposit,
      playerCapacity: s.playerCapacity ?? 24,
      addons: s.addons,
      checkout: checkoutOf(s),
    },
  };
}

/**
 * Resources a listing reserves, plus the units of any group it reserves ("trailers" -> GZ1, GZ2),
 * so availability is read off each trailer's own calendar exactly as booking writes it.
 */
async function resourcesOf(db: Db, listingIds: string[]) {
  if (!listingIds.length) return { comps: [], res: [], membersOf: {} };
  const comps = await db
    .select()
    .from(listingComponents)
    .where(inArray(listingComponents.listingId, listingIds));
  const ids = [...new Set(comps.map((c) => c.resourceId))];
  const res = ids.length
    ? await db
        .select()
        .from(resources)
        .where(or(inArray(resources.id, ids), inArray(resources.memberOf, ids)))
        .orderBy(resources.id)
    : [];
  const membersOf: Record<string, string[]> = {};
  for (const r of res) if (r.memberOf) (membersOf[r.memberOf] ??= []).push(r.id);
  return { comps, res, membersOf };
}

export type Slot = {
  time: string;
  end: string;
  free: boolean;
  reason?: "taken" | "notice" | "past" | "route";
};

/** §10 drive-time feasibility for one day's slots, so an unreachable start is never offered. */
type RouteCheck = (resourceId: string, start: Date, end: Date) => Promise<boolean>;

/**
 * Builds the §10 check for one trailer-day. Loads each trailer's neighbouring events once and
 * memoises every drive, so a 16-slot day costs a handful of Maps calls, not 16 per trailer.
 * Returns null when there is nothing to check (no address, or no trailer with a dispatch base).
 */
async function dayRoutes(
  db: Db,
  res: { id: string; bufferMinutes: number; dispatchProfileId: string | null; quantity: number }[],
  address: string,
  day: Date,
  driveMinutes: (from: string, to: string) => Promise<number>,
): Promise<RouteCheck | null> {
  const dispatched = res.filter((r) => r.quantity === 1 && r.dispatchProfileId);
  if (!address.trim() || !dispatched.length) return null;
  const from = new Date(day.getTime() - DAY);
  const to = new Date(day.getTime() + 2 * DAY);
  const near = await db
    .select({
      resourceId: reservations.resourceId,
      blockedFrom: reservations.blockedFrom,
      blockedTo: reservations.blockedTo,
      at: bookings.address,
    })
    .from(reservations)
    .innerJoin(bookings, eq(bookings.id, reservations.bookingId))
    .where(
      and(
        inArray(
          reservations.resourceId,
          dispatched.map((r) => r.id),
        ),
        inArray(reservations.status, [...ACTIVE_RESERVATIONS]),
        gt(reservations.blockedTo, from),
        lt(reservations.blockedFrom, to),
      ),
    );
  if (!near.length) return null;
  const profiles = new Map(
    (
      await db
        .select()
        .from(dispatchProfiles)
        .where(
          inArray(
            dispatchProfiles.id,
            dispatched.map((r) => r.dispatchProfileId!),
          ),
        )
    ).map((p) => [p.id, p]),
  );
  const drives = new Map<string, Promise<number>>();
  const drive = (a: string, b: string) => {
    const key = `${a} -> ${b}`;
    let d = drives.get(key);
    if (!d) drives.set(key, (d = driveMinutes(a, b)));
    return d;
  };

  return async (resourceId, start, end) => {
    const r = dispatched.find((x) => x.id === resourceId);
    const p = r?.dispatchProfileId ? profiles.get(r.dispatchProfileId) : undefined;
    if (!r || !p) return true;
    const mine = near.filter((n) => n.resourceId === resourceId && n.at);
    const needed = async (a: string, b: string) =>
      p.teardownMinutes +
      Math.ceil((await drive(a, b)) * (1 + p.contingencyPct / 100)) +
      p.setupMinutes;
    const prev = mine
      .filter((n) => n.blockedFrom < start)
      .sort((a, b) => b.blockedFrom.getTime() - a.blockedFrom.getTime())[0];
    if (
      prev &&
      start.getTime() - (prev.blockedTo.getTime() - r.bufferMinutes * MIN) <
        (await needed(prev.at, address)) * MIN
    )
      return false;
    const next = mine
      .filter((n) => n.blockedFrom >= end)
      .sort((a, b) => a.blockedFrom.getTime() - b.blockedFrom.getTime())[0];
    if (next && next.blockedFrom.getTime() - end.getTime() < (await needed(address, next.at)) * MIN)
      return false;
    return true;
  };
}

/**
 * Which start times on `date` can take this package: the same pool + buffer check as booking,
 * one reservations query for the day. A UX answer only; createHold rechecks under lock.
 */
export async function slotAvailability(
  db: Db,
  q: {
    date: string;
    listingId: string;
    staff: boolean;
    minutes?: number | undefined;
    /** The party address, when the wizard already has it: enables the §10 reachability check. */
    address?: string | undefined;
  },
  now: Date,
  deps: { driveMinutes?: (from: string, to: string) => Promise<number> } = {},
): Promise<Slot[]> {
  const [listing] = await db
    .select()
    .from(listings)
    .where(
      and(
        eq(listings.id, q.listingId),
        ne(listings.categoryId, TRUCK_ADDON_CATEGORY),
        eq(listings.status, "published"),
      ),
    );
  if (!listing || (listing.details["adminOnly"] && !q.staff))
    throw new BookingRefused("That isn't available online");
  const s = await truckSettings(db);
  if (!q.staff && dateClosed(checkoutOf(s), q.date, torontoParts(now).date)) return [];
  const trailer = listing.categoryId === TRUCK_PACKAGE_CATEGORY;
  // Trailers: their fixed start times. Other products: every 30 min inside the product's hours
  // (else the trailer opening hours, else 9 AM–9 PM), for the length the customer picked.
  // Trailers with extra gaming hours: offer and check only starts that fit the whole booking.
  const minutes = trailer
    ? Math.max(listing.includedMinutes ?? 0, q.minutes ?? 0)
    : (q.minutes ?? 60);
  const times = trailer
    ? slotTimes(s, q.date, listing.id, minutes)
    : gridTimes({ ...(hoursOf(listing) ?? s.hours ?? DAY_HOURS), step: 30 }, minutes);
  if (!times.length) return [];
  const len = minutes * MIN;
  const starts = times.map((t) => torontoTime(q.date, t));
  const { comps, res, membersOf } = await resourcesOf(db, [listing.id]);
  const active = res.filter((r) => r.active);
  const existing = await takenDemands(
    db,
    res,
    starts[0]!,
    new Date(starts[starts.length - 1]!.getTime() + len),
  );
  // §10: with an address in hand, a start a trailer can't drive to is offered as taken, not free.
  const route = deps.driveMinutes
    ? await dayRoutes(db, active, q.address ?? "", starts[0]!, deps.driveMinutes).catch(
        (e: unknown) => {
          // Maps down is not a reason to hide the whole day; createHold still re-checks.
          console.error("slot route check unavailable", e);
          return null;
        },
      )
    : null;

  return Promise.all(
    times.map(async (time, i) => {
      const start = starts[i]!;
      const end = new Date(start.getTime() + len);
      const hhmm = end.toLocaleTimeString("en-GB", {
        timeZone: "America/Toronto",
        hour: "2-digit",
        minute: "2-digit",
      });
      const base = { time, end: hhmm };
      if (start <= now) return { ...base, free: false, reason: "past" as const };
      if (!q.staff && start.getTime() - now.getTime() < listing.minNoticeHours * 60 * MIN)
        return { ...base, free: false, reason: "notice" as const };
      const demands = assignUnits(
        active,
        membersOf,
        comps.map((c) => ({ resourceId: c.resourceId, qty: c.qty, start, end })),
        existing,
      );
      if (unavailable(active, demands, existing).length)
        return { ...base, free: false, reason: "taken" as const };
      if (route)
        for (const d of demands)
          // A drive we can't price (Maps down, address not found) leaves the slot offered:
          // createHold re-runs the same check under lock and is the one that can refuse.
          if (!(await route(d.resourceId, start, end).catch(() => true)))
            return { ...base, free: false, reason: "route" as const };
      return { ...base, free: true };
    }),
  );
}

/** Add-ons already out (all units taken) for [start, end): shown disabled in the wizard. */
export async function addonsTaken(db: Db, start: Date, end: Date) {
  const addons = await db
    .select({ id: listings.id })
    .from(listings)
    .where(and(eq(listings.categoryId, TRUCK_ADDON_CATEGORY), eq(listings.status, "published")));
  const { comps, res, membersOf } = await resourcesOf(
    db,
    addons.map((a) => a.id),
  );
  const existing = await takenDemands(db, res, start, end);
  const active = res.filter((r) => r.active);
  return addons
    .map((a) => a.id)
    .filter((id) => {
      const own = comps.filter((c) => c.listingId === id);
      const demands = assignUnits(
        active,
        membersOf,
        own.map((c) => ({ resourceId: c.resourceId, qty: c.qty, start, end })),
        existing,
      );
      return demands.length > 0 && unavailable(active, demands, existing).length > 0;
    });
}

// ---- Leads: saved at step 1 so staff can follow up on abandoned checkouts.

export const leadInput = z.object({
  name: z.string().trim().min(1, "First name is required"),
  phone: z.string().trim().min(7, "Phone number is required"),
  email: z.string().trim().email("Please enter a valid email address"),
  city: z.string().trim().min(1, "City is required"),
  /** Honeypot: people never see it, bots fill it. */
  hp: z.string().optional(),
});

export async function saveLead(db: Db, raw: z.input<typeof leadInput>) {
  const { hp, ...lead } = leadInput.parse(raw);
  if (hp) return { id: crypto.randomUUID() }; // bot: looks accepted, nothing stored
  const [row] = await db.insert(leads).values(lead).returning({ id: leads.id });
  return row!;
}

export const groupLeadInput = z.object({
  orgType: z.string().trim().min(1, "Please choose a group type."),
  org: z.string().trim().max(200).default(""),
  name: z.string().trim().min(1, "Please enter your name.").max(200),
  email: z.string().trim().email("Please enter a valid email address."),
  phone: z.string().trim().max(40).default(""),
  date: z.string().trim().max(20).default(""),
  guests: z.string().trim().max(10).default(""),
  /** Hours of the starting rate they picked ("" = not sure); staff scope the real quote. */
  duration: z.string().trim().max(10).default(""),
  message: z.string().trim().max(5000).default(""),
  hp: z.string().optional(),
});

/**
 * Saves an enquiry once and queues its messages in the same transaction: the owner's
 * acknowledgement to the customer and one staff notice. Corporate, school and larger
 * enquiries address that notice to bookings + info ("team+info"), still one lead record.
 */
async function saveEnquiry(
  db: Db,
  lead: { name: string; email: string; phone: string; city: string; step: string },
  data: Record<string, unknown>,
  now = new Date(),
) {
  const text = JSON.stringify(data).toLowerCase();
  const larger =
    lead.step === "group quote" ||
    /corporate|school|camp|graduation|youth/.test(text) ||
    Number(data["guests"]) >= 25;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(leads)
      .values({ ...lead, data })
      .returning({ id: leads.id });
    const payload = {
      ...data,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      step: lead.step,
    };
    await enqueue(tx, {
      leadId: row!.id,
      kind: "enquiry_ack",
      to: lead.email,
      sendAt: now,
      payload,
    });
    await enqueue(tx, {
      leadId: row!.id,
      kind: "enquiry_team",
      to: larger ? "team+info" : "team",
      sendAt: now,
      payload: { ...payload, city: lead.city },
    });
    return row!;
  });
}

/** A /groups quote request, kept with the leads so staff follow up in one place. */
export async function saveGroupLead(db: Db, raw: z.input<typeof groupLeadInput>) {
  const { hp, name, email, phone, ...data } = groupLeadInput.parse(raw);
  if (hp) return { id: crypto.randomUUID() }; // bot: looks accepted, nothing stored
  // Admin labels these "Group quote".
  return saveEnquiry(db, { name, email, phone, city: "", step: "group quote" }, data);
}

export const contactInput = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(200),
  email: z.string().trim().email("Please enter a valid email address."),
  phone: z.string().trim().max(40).default(""),
  date: z.string().trim().max(20).default(""),
  message: z.string().trim().min(10, "Please write a message (10+ characters).").max(5000),
  hp: z.string().optional(),
});

/** The /contact form: a lead like the others, so it reaches the team and the admin list. */
export async function saveContactLead(db: Db, raw: z.input<typeof contactInput>) {
  const { hp, name, email, phone, ...data } = contactInput.parse(raw);
  if (hp) return { id: crypto.randomUUID() }; // bot: looks accepted, nothing stored
  return saveEnquiry(db, { name, email, phone, city: "", step: "contact message" }, data);
}

/** Homepage "Check Availability" wizard: saved even if the customer never completes a booking. */
export const availabilityLeadInput = z.object({
  name: z.string().trim().min(1, "Please enter your name."),
  email: z.string().trim().email("Please enter a valid email address."),
  // Optional on Ismail's planner form; checked only when given.
  phone: z
    .string()
    .trim()
    .max(40)
    .default("")
    .refine((v) => !v || v.length >= 7, "Please enter a valid phone number."),
  date: z.string().trim().max(20).default(""),
  eventType: z.string().trim().max(60).default(""),
  address: z.string().trim().max(200).default(""),
  interests: z.array(z.string().trim().max(60)).max(20).default([]),
  guests: z.string().trim().max(20).default(""),
  budget: z.string().trim().max(40).default(""),
  message: z.string().trim().max(4000).default(""),
  /** Opted in to occasional offers and event ideas. */
  marketing: z.boolean().default(false),
  hp: z.string().optional(),
});

/** A homepage availability-check lead; shows up in Admin → Leads alongside the others. */
export async function saveAvailabilityLead(db: Db, raw: z.input<typeof availabilityLeadInput>) {
  const { hp, name, email, phone, address, ...data } = availabilityLeadInput.parse(raw);
  if (hp) return { id: crypto.randomUUID() }; // bot: looks accepted, nothing stored
  return saveEnquiry(db, { name, email, phone, city: address, step: "availability check" }, data);
}

export const rentalInquiryInput = z.object({
  /** Listing slug, or `bundle:<id>` for a Party Packages bundle. */
  subject: z.string().trim().min(1).max(120),
  subjectName: z.string().trim().max(200).default(""),
  name: z.string().trim().min(1, "Please enter your name.").max(200),
  email: z.string().trim().email("Please enter a valid email address."),
  phone: z.string().trim().max(40).default(""),
  city: z.string().trim().max(120).default(""),
  date: z.string().trim().max(20).default(""),
  guests: z.string().trim().max(10).default(""),
  /** Extra items the customer ticked; names only, nothing is priced here. */
  extras: z.array(z.string().trim().max(200)).max(30).default([]),
  message: z.string().trim().max(5000).default(""),
  hp: z.string().optional(),
});

/**
 * An availability request for an item we don't own. It is a lead, never a booking: no slot is
 * held, nothing is priced, and staff confirm with the supplier before quoting.
 */
export async function saveRentalInquiry(db: Db, raw: z.input<typeof rentalInquiryInput>) {
  const { hp, name, email, phone, city, ...data } = rentalInquiryInput.parse(raw);
  if (hp) return { id: crypto.randomUUID() }; // bot: looks accepted, nothing stored
  return saveEnquiry(db, { name, email, phone, city, step: "rental inquiry" }, data);
}

export const leadUpdate = z.object({
  id: z.string().uuid(),
  step: z.string().max(40),
  data: z.record(z.string(), z.unknown()).default({}),
  bookingId: z.string().uuid().optional(),
});

export async function updateLead(db: Db, raw: z.input<typeof leadUpdate>) {
  const u = leadUpdate.parse(raw);
  // Never moves a lead backwards to "no booking" once one is attached.
  await db
    .update(leads)
    .set({
      step: u.step,
      data: u.data,
      updatedAt: new Date(),
      ...(u.bookingId && { bookingId: u.bookingId }),
    })
    .where(eq(leads.id, u.id));
}

/** Most recent leads first, booked ones included so staff can see the full funnel. */
export async function listLeads(db: Db) {
  return db.select().from(leads).orderBy(desc(leads.updatedAt)).limit(200);
}

// ---- Staff: coupons.

const usesCount = sql<number>`count(${bookings.id})::int`;
const given = sql<number>`coalesce(sum(${bookings.couponDiscount}), 0)::float8`;

export async function listCoupons(db: Db) {
  const rows = await db.select().from(coupons).orderBy(asc(coupons.code));
  const stats = await db
    .select({ code: bookings.couponCode, uses: usesCount, given })
    .from(bookings)
    .where(inArray(bookings.status, [...COUPON_USES]))
    .groupBy(bookings.couponCode);
  return rows.map((c) => {
    const s = stats.find((x) => x.code === c.code);
    return { ...c, uses: s?.uses ?? 0, discountGiven: s?.given ?? 0 };
  });
}

const optDate = z
  .union([z.coerce.date(), z.literal(""), z.null()])
  .transform((v) => (v instanceof Date ? v : null));
const optInt = z
  .union([z.number().int().positive(), z.null()])
  .optional()
  .transform((v) => v ?? null);

export const couponInput = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,30}$/, "Code: 2 to 30 letters, numbers, - or _"),
    kind: z.enum(["fixed", "percent"]),
    amount: z.number().positive(),
    startsAt: optDate.default(null),
    endsAt: optDate.default(null),
    minSubtotal: z.number().nonnegative().default(0),
    fullPaymentOnly: z.boolean().default(false),
    usageLimit: optInt,
    perCustomerLimit: optInt,
    listingIds: z.array(z.string()).default([]),
    categoryIds: z.array(z.string()).default([]),
    active: z.boolean().default(true),
    weekdays: z.array(z.number().int().min(0).max(6)).default([]),
    excludedDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).default([]),
    stacksWithEarly: z.boolean().default(false),
    customerEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email("Customer email isn't valid")
      .nullable()
      .default(null),
  })
  .refine((c) => c.kind !== "percent" || c.amount <= 100, "A percent coupon is at most 100")
  .refine((c) => !c.startsAt || !c.endsAt || c.startsAt < c.endsAt, "End must be after start");

export async function saveCoupon(db: Db, raw: z.input<typeof couponInput>) {
  const c = couponInput.parse(raw);
  const [row] = await db
    .insert(coupons)
    .values(c)
    .onConflictDoUpdate({ target: coupons.code, set: { ...c, code: undefined } })
    .returning();
  return row!;
}

// ---- Staff: slots, deposit and add-on rules.

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Times are HH:MM (24 h)");
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const truckSettingsInput = z.object({
  startSlots: z.array(hhmm).min(1, "Keep at least one start time"),
  extraSlots: z.record(ymd, z.array(hhmm)),
  /** Package id -> own start times; an empty list means "use the daily times". */
  packageSlots: z.record(z.string(), z.array(hhmm)).default({}),
  popularSlot: hhmm.nullable(),
  /** Fraction of the final total, e.g. 0.5 = 50%. */
  deposit: z.number().min(0.01).max(1),
  playerCapacity: z.number().int().min(1).max(100).default(24),
  /** null = use the fixed daily list. */
  hours: z
    .object({ open: hhmm, close: hhmm, step: z.number().int().min(5).max(240) })
    .refine(
      (h) => h.open < h.close || h.close === "00:00",
      "Closing time must be after opening time",
    )
    .nullable()
    .default(null),
});

/** Saves slots/deposit; add-on rules are kept as they are (no editor for them yet). */
export async function saveTruckSettings(
  db: Db,
  raw: z.input<typeof truckSettingsInput>,
  now = new Date(),
) {
  const v = truckSettingsInput.parse(raw);
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const extraSlots = Object.fromEntries(
    Object.entries(v.extraSlots)
      .filter(([d, t]) => d >= today && t.length)
      .map(([d, t]) => [d, [...new Set(t)].sort()]),
  );
  const packageSlots = Object.fromEntries(
    Object.entries(v.packageSlots)
      .filter(([, t]) => t.length)
      .map(([id, t]) => [id, [...new Set(t)].sort()]),
  );
  const current = await truckSettings(db);
  const value: TruckSettings = {
    ...current,
    ...v,
    startSlots: [...new Set(v.startSlots)].sort(),
    extraSlots,
    packageSlots,
  };
  await db
    .insert(settings)
    .values({ key: "truck", value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
  return value;
}

// ---- Staff: buffer after each booking on a resource.

export const bufferInput = z.object({
  resourceId: z.string().min(1),
  minutes: z.number().int().min(0).max(720),
});

/**
 * Stored reservations carry the buffer in blocked_to, so upcoming ones move with the new
 * value. Refused if bookings already on the calendar would then be too close together.
 */
export async function setBuffer(db: Db, raw: z.input<typeof bufferInput>, now = new Date()) {
  const v = bufferInput.parse(raw);
  return db.transaction(async (tx) => {
    // Setting the buffer on a group sets it on each trailer in it, because the bookings sit on
    // the trailers, not on the group.
    const rows = await tx
      .select()
      .from(resources)
      .where(or(eq(resources.id, v.resourceId), eq(resources.memberOf, v.resourceId)))
      .orderBy(resources.id)
      .for("update");
    if (!rows.length) throw new BookingRefused("No such trailer or resource");
    const units = rows.filter((x) => x.id !== v.resourceId || rows.length === 1);

    for (const r of units) {
      const delta = (v.minutes - r.bufferMinutes) * MIN;
      if (!delta) continue;
      const upcoming = await tx
        .select()
        .from(reservations)
        .where(
          and(
            eq(reservations.resourceId, r.id),
            inArray(reservations.status, ["held", "confirmed", "blocked"]),
            gt(reservations.blockedTo, now),
          ),
        );
      const demands = upcoming.map((x) => ({
        resourceId: r.id,
        qty: x.qty,
        start: x.blockedFrom,
        end: new Date(x.blockedTo.getTime() - r.bufferMinutes * MIN),
      }));
      if (unavailable([{ ...r, bufferMinutes: v.minutes }], demands, []).length)
        throw new BookingRefused(
          `Bookings already on the calendar are closer together than ${v.minutes} minutes`,
        );
      if (upcoming.length)
        await tx
          .update(reservations)
          .set({
            blockedTo: sql`${reservations.blockedTo} + make_interval(mins => ${delta / MIN}::int)`,
          })
          .where(
            inArray(
              reservations.id,
              upcoming.map((x) => x.id),
            ),
          );
    }
    await tx
      .update(resources)
      .set({ bufferMinutes: v.minutes })
      .where(or(eq(resources.id, v.resourceId), eq(resources.memberOf, v.resourceId)));
  });
}

// ---- Staff: block a time range on a trailer (maintenance, private event, day off).

export const blockInput = z
  .object({
    resourceId: z.string().min(1),
    start: z.coerce.date(),
    end: z.coerce.date(),
    qty: z.number().int().positive().default(1),
    reason: z.string().trim().min(1, "Say why it's blocked"),
  })
  .refine((b) => b.start < b.end, "End must be after start");

/**
 * Refused if bookings already use the time; the resource's buffer is added after `end`.
 * Blocking a group ("trailers") takes **every** trailer in it off the road — a day off or a
 * holiday — because "block one unnamed trailer" is not something staff ever mean. Blocking a
 * named trailer leaves the other one bookable. Returns one row per trailer blocked.
 */
export async function blockTime(db: Db, raw: z.input<typeof blockInput>) {
  const b = blockInput.parse(raw);
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(resources)
      .where(or(eq(resources.id, b.resourceId), eq(resources.memberOf, b.resourceId)))
      .orderBy(resources.id);
    if (!rows.length) throw new BookingRefused("No such trailer or resource");
    const units = rows.filter((x) => x.id !== b.resourceId || rows.length === 1);

    // Every unit must be free, checked under the lock, before any of them is blocked.
    const { resById } = await lockAndCheck(
      tx,
      units.map((u) => u.id).sort(),
      units.map((u) => ({
        resourceId: u.id,
        qty: Math.min(b.qty, u.quantity),
        start: b.start,
        end: b.end,
      })),
    );
    const made = [];
    for (const u of units) {
      const r = resById.get(u.id)!;
      const [row] = await tx
        .insert(reservations)
        .values({
          resourceId: r.id,
          qty: Math.min(b.qty, r.quantity),
          blockedFrom: b.start,
          blockedTo: new Date(b.end.getTime() + r.bufferMinutes * MIN),
          exclusive: r.quantity === 1,
          status: "blocked",
          note: b.reason,
        })
        .returning();
      made.push(row!);
    }
    return made[0]!;
  });
}

export async function unblockTime(db: Db, id: string) {
  await db
    .update(reservations)
    .set({ status: "released" })
    .where(
      and(
        eq(reservations.id, id),
        eq(reservations.status, "blocked"),
        isNull(reservations.bookingId),
      ),
    );
}

export async function upcomingBlocks(db: Db, now = new Date()) {
  return db
    .select({
      id: reservations.id,
      resourceId: reservations.resourceId,
      resource: resources.name,
      qty: reservations.qty,
      from: reservations.blockedFrom,
      to: reservations.blockedTo,
      buffer: resources.bufferMinutes,
      note: reservations.note,
    })
    .from(reservations)
    .innerJoin(resources, eq(reservations.resourceId, resources.id))
    .where(and(eq(reservations.status, "blocked"), gt(reservations.blockedTo, now)))
    .orderBy(asc(reservations.blockedFrom));
}

// ---- Staff: checkout options, add-on rules, package / add-on details.

const saveTruckKey = async (db: Db, patch: Partial<TruckSettings>) => {
  const value: TruckSettings = { ...(await truckSettings(db)), ...patch };
  await db
    .insert(settings)
    .values({ key: "truck", value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
  return value;
};

const text = (max: number) => z.string().trim().max(max);

export const checkoutInput = z.object({
  phone: text(40).min(7, "Phone number is required"),
  maxDaysAhead: z.number().int().min(0).max(1000),
  closedWeekdays: z.array(z.number().int().min(0).max(6)),
  closedDates: z.array(ymd),
  partnerStep: z.boolean(),
  holdMinutes: z.number().int().min(2, "Hold at least 2 minutes").max(120),
  requestHoldHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  taxRate: z.number().min(0).max(0.5, "Tax is a fraction, e.g. 0.13"),
  taxLabel: text(30).min(1, "Tax name is required"),
  depositEnabled: z.boolean(),
  termsUrl: z.union([
    z.string().regex(/^\/[\w\-/]*$/, "Use a site path like /terms"),
    z.string().url().startsWith("https://", "Use an https link"),
  ]),
  paymentNotice: text(1000),
  partnerIntro: text(1000),
  priceHiddenNote: text(500),
  corporateRates: z
    .array(
      z.object({
        hours: z.number().positive().max(24),
        price: z.number().min(0).max(100_000),
      }),
    )
    .max(12),
  corporateExtraHour: z.number().min(0).max(10_000),
  earlyPayment: z
    .object({
      amount: z.number().min(0).max(1000),
      days: z.number().int().min(0).max(365),
    })
    .default({ amount: 50, days: 28 }),
}) satisfies z.ZodType<CheckoutOptions>;

export async function saveCheckout(db: Db, raw: z.input<typeof checkoutInput>, now = new Date()) {
  const v = checkoutInput.parse(raw);
  const today = torontoParts(now).date;
  const checkout: CheckoutOptions = {
    ...v,
    closedWeekdays: [...new Set(v.closedWeekdays)].sort(),
    closedDates: [...new Set(v.closedDates.filter((d) => d >= today))].sort(),
    corporateRates: [...v.corporateRates].sort((a, b) => a.hours - b.hours),
  };
  return saveTruckKey(db, { checkout });
}

export const addonRulesInput = z
  .object({
    upgradeHours: z.number().min(0).max(24),
    upgradeKeys: z.array(z.string().min(1)),
    upgradePrices: z.array(z.number().min(0).max(10_000)).max(10),
    requires: z.record(z.string(), z.string()),
    bundles: z.array(
      z.object({
        label: text(80).min(1, "Bundle name is required"),
        items: z.array(z.string().min(1)).min(2, "A bundle needs at least 2 add-ons"),
        price: z.number().min(0).max(10_000),
      }),
    ),
    lengthPrices: z
      .record(
        z.string(),
        z.array(
          z.object({ hours: z.number().positive().max(24), price: z.number().min(0).max(10_000) }),
        ),
      )
      .optional(),
  })
  .refine(
    (r) => Object.entries(r.requires).every(([a, b]) => a !== b),
    "An add-on can't need itself",
  ) satisfies z.ZodType<AddonRules>;

/** Every key must be a published add-on, so the checkout never offers one that can't be priced. */
export async function saveAddonRules(db: Db, raw: z.input<typeof addonRulesInput>) {
  const v = addonRulesInput.parse(raw);
  const known = new Set(
    (
      await db
        .select({ id: listings.id })
        .from(listings)
        .where(eq(listings.categoryId, TRUCK_ADDON_CATEGORY))
    ).map((l) => l.id),
  );
  const keys = [
    ...v.upgradeKeys,
    ...Object.keys(v.requires),
    ...Object.values(v.requires),
    ...v.bundles.flatMap((b) => b.items),
    ...Object.keys(v.lengthPrices ?? {}),
  ];
  const bad = keys.filter((k) => !known.has(k));
  if (bad.length) throw new BookingRefused(`Unknown add-on: ${[...new Set(bad)].join(", ")}`);
  return saveTruckKey(db, { addons: v });
}

export const truckDetailsInput = z.object({
  id: z.string().min(1),
  label: text(40),
  blurb: text(500),
  perks: z.array(text(120).min(1)).max(20),
  adminOnly: z.boolean(),
  extraMinutes: z.number().int().min(0).max(600),
});

/** Package badge / blurb / perks / phone-only flag, or an add-on's extra minutes. */
export async function saveTruckDetails(db: Db, raw: z.input<typeof truckDetailsInput>) {
  const { id, ...v } = truckDetailsInput.parse(raw);
  const [l] = await db
    .select()
    .from(listings)
    .where(
      and(
        eq(listings.id, id),
        inArray(listings.categoryId, [TRUCK_PACKAGE_CATEGORY, TRUCK_ADDON_CATEGORY]),
      ),
    );
  if (!l) throw new BookingRefused("No such package or add-on");
  const details =
    l.categoryId === TRUCK_PACKAGE_CATEGORY
      ? { ...l.details, label: v.label, blurb: v.blurb, perks: v.perks, adminOnly: v.adminOnly }
      : { ...l.details, extraMinutes: v.extraMinutes };
  await db.update(listings).set({ details }).where(eq(listings.id, id));
}

/** Packages and add-ons (any status) with their editable details, for the admin. */
export async function truckListingDetails(db: Db) {
  const rows = await db
    .select()
    .from(listings)
    .where(inArray(listings.categoryId, [TRUCK_PACKAGE_CATEGORY, TRUCK_ADDON_CATEGORY]))
    .orderBy(asc(listings.categoryId), asc(listings.price));
  return rows.map((l) => ({
    id: l.id,
    name: l.name,
    status: l.status,
    kind: l.categoryId === TRUCK_PACKAGE_CATEGORY ? ("package" as const) : ("addon" as const),
    label: String(l.details["label"] ?? ""),
    blurb: String(l.details["blurb"] ?? ""),
    perks: Array.isArray(l.details["perks"]) ? (l.details["perks"] as string[]) : [],
    adminOnly: !!l.details["adminOnly"],
    extraMinutes: Number(l.details["extraMinutes"]) || 0,
  }));
}

/** Staff moves a lead along the pipeline; the visitor's own step/data stay untouched. */
/** Staff-entered partner request fields; holdExpiresAt/supplierCost null = not known yet. */
export async function setLeadSupplier(
  db: Db,
  id: string,
  v: { supplierStatus: string; holdExpiresAt: Date | null; supplierCost: number | null },
) {
  const [row] = await db
    .update(leads)
    .set({ ...v, updatedAt: new Date() })
    .where(eq(leads.id, id))
    .returning({ id: leads.id });
  if (!row) throw new Error("That lead no longer exists.");
}

export async function setLeadStage(db: Db, id: string, stage: string) {
  const [row] = await db
    .update(leads)
    .set({ stage, updatedAt: new Date() })
    .where(eq(leads.id, id))
    .returning({ id: leads.id });
  if (!row) throw new Error("That lead no longer exists.");
}
