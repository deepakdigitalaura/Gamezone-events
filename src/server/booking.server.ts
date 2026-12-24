// Server-only: places a checkout hold in ONE transaction. The client sends only ids, qty,
// times and contact details; every price, fee and commission is recomputed here.
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { z } from "zod";
import {
  assignUnits,
  deliveryFee,
  expandDemands,
  rentalPrice,
  resolveCommission,
  unavailable,
  type Demand,
  type PriceLadder,
} from "@/lib/booking-rules";
import {
  addonCharges,
  checkoutOf,
  couponDiscount,
  earlySaving,
  dateClosed,
  depositSplit,
  moneyTotals,
  PriceRefused,
  truckDepositDue,
  type CouponRow,
  type TruckSettings,
} from "@/lib/truck-pricing";
import { slotLabel, slotTimes } from "@/lib/truck-slots";
import { MULTI_DAY_HOURS } from "@/lib/durations";
import { torontoParts, torontoTime } from "@/lib/utils";
import {
  bookingItems,
  bookings,
  commissionRules,
  coupons,
  customers,
  dispatchProfiles,
  listingComponents,
  listings,
  payments,
  refunds,
  users,
  reservations,
  resources,
  settings,
  vendors,
} from "./db/schema";
import {
  APPROVAL_ESCALATE_HOURS,
  APPROVAL_REMINDER_HOURS,
  cancelMessages,
  customerEmail,
  enqueue,
  hoursFrom,
  moveEventMessages,
} from "./outbox.server";

/** Store order payment hold; booking holds use the admin's checkout options instead. */
export const HOLD_MINUTES = 10;
const MIN = 60_000;
const ACTIVE = ["held", "confirmed", "blocked"] as const;
/** Reservation statuses that still hold a resource — shared with the slot-list route check. */
export const ACTIVE_RESERVATIONS = ACTIVE;

export const holdInput = z
  .object({
    customer: z.object({
      name: z.string().trim().min(1),
      email: z.string().trim().email(),
      phone: z.string().trim().optional(),
    }),
    start: z.coerce.date(),
    end: z.coerce.date(),
    address: z.string().trim().min(1),
    city: z.string().trim().min(1),
    accessNotes: z.string().trim().min(1).optional(),
    regionId: z.string().optional(),
    lines: z.array(z.object({ listingId: z.string(), qty: z.number().int().positive() })).min(1),
    /** Mixed carts (§9): "split" = book our items now, request partner items separately;
     *  "together" = request confirmation of the whole combination before payment. */
    mode: z.enum(["together", "split"]).default("together"),
    plan: z.enum(["full", "deposit"]).default("full"),
    coupon: z.string().trim().toUpperCase().min(1).optional(),
    /** Gaming trailer party upgrades (3 h package), in the order picked: 1st free, then priced. */
    upgrades: z.array(z.string()).default([]),
    /** "hold" = 10-minute review hold, no messages yet; confirmHold submits it. */
    stage: z.enum(["request", "hold"]).default("request"),
    /** §16: utm_source/medium/campaign captured client-side, snapshotted onto the booking. */
    source: z.record(z.string(), z.string()).optional(),
  })
  .refine((v) => v.start < v.end, "Event must end after it starts");
export type HoldInput = z.input<typeof holdInput>;

/** A cart line the customer can't book as asked; the message is safe to show them. */
export class BookingRefused extends Error {}

/** §10: a trailer can't travel between this event and its previous/next one in time. */
export class RouteConflict extends BookingRefused {
  /** The unit that can't make the trip, so createHold can try another free one. */
  resourceId?: string;
}

export { PriceRefused };
/** Categories the gaming trailer checkout prices with the add-on/upgrade rules. */
export const TRUCK_PACKAGE_CATEGORY = "truck-packages";
export const TRUCK_ADDON_CATEGORY = "truck-addons";
/** The trailers, their packages and add-ons: trailer-only rules (no overnight, own checkout panels). */
export const TRAILER_CATEGORIES = ["gaming-trucks", TRUCK_PACKAGE_CATEGORY, TRUCK_ADDON_CATEGORY];

/** Where a base's routes start: its exact coordinates when set, else its address. */
export const originOf = (p: { baseAddress: string; lat: number | null; lng: number | null }) =>
  p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : p.baseAddress;

export class BookingConflict extends Error {
  constructor(readonly resourceIds: string[]) {
    super(`Not available for that time: ${resourceIds.join(", ")}`);
  }
}

export type Db = PgDatabase<PgQueryResultHKT>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Road km from a dispatch base to the event address (Google Maps once wired). */
type KmFrom = (baseAddress: string, eventAddress: string) => Promise<number>;
/** Drive time in minutes between two event addresses (Google Maps). */
type DriveMinutes = (from: string, to: string) => Promise<number>;
/** The event address's place names, most specific first (Google). Tests fall back to the typed city. */
type AreasOf = (eventAddress: string) => Promise<string[]>;

/** Cancels every hold past its expiry and frees its calendar time. Safe to run from a cron too. */
export async function releaseExpired(tx: Tx, now: Date) {
  const expired = await tx
    .update(bookings)
    .set({ status: "cancelled" })
    .where(
      and(
        inArray(bookings.status, ["held", "pending_approval", "awaiting_payment"]),
        lt(bookings.holdExpiresAt, now),
      ),
    )
    .returning({ id: bookings.id });
  if (expired.length) {
    const ids = expired.map((b) => b.id);
    await release(tx, ids);
    await cancelMessages(tx, { bookingIds: ids });
  }
}

const APPROVAL_KINDS = ["approval_reminder", "approval_escalation"];

const release = (tx: Tx, bookingIds: string[]) =>
  tx
    .update(reservations)
    .set({ status: "released" })
    .where(inArray(reservations.bookingId, bookingIds));

// ponytail: recomputes (approval, reschedule) use today's rate; store the rate per booking if it ever changes mid-season.
const totalsOf = (
  items: { lineTotal: number; deliveryFee: number }[],
  discount: number,
  taxRate: number,
) => {
  const subtotal = round(items.reduce((s, i) => s + i.lineTotal, 0));
  const delivery = round(items.reduce((s, i) => s + i.deliveryFee, 0));
  const { tax, total } = moneyTotals({ subtotal, discount, delivery, taxRate });
  return { subtotal, discount: Math.min(discount, subtotal), delivery, tax, total };
};

/** Full payment: all due now. Deposit plan keeps the deposit already agreed. */
const dueOf = <T extends { total: number }>(
  b: { paymentPlan: string; depositDue: number },
  t: T,
) => ({
  ...t,
  depositDue: b.paymentPlan === "deposit" ? Math.min(b.depositDue, t.total) : t.total,
});

/** Staff-editable trailer checkout values (slots, deposit, add-on rules). */
export async function truckSettings(db: Tx | Db) {
  const [row] = await db.select().from(settings).where(eq(settings.key, "truck"));
  if (!row) throw new BookingRefused("Gaming trailer booking isn't set up yet. Please call us.");
  return row.value as TruckSettings;
}

/** Admin checkout options (tax, holds, closed days…); defaults when nothing is saved yet. */
export async function checkoutOptions(db: Tx | Db) {
  const [row] = await db.select().from(settings).where(eq(settings.key, "truck"));
  return checkoutOf(row?.value as TruckSettings | undefined);
}

/** Extra-time add-ons start from the 3-hour package (owner rule, Dec 14 2026). */
export const EXTRA_TIME_FROM_MINUTES = 180;

export const COUPON_USES = [
  "held",
  "pending_approval",
  "awaiting_payment",
  "confirmed",
  "completed",
] as const;

/**
 * Locks the coupon row so its last use can't be taken twice, counts live uses (other than
 * `exceptBooking`) and returns the discount, capped at `cap` (product subtotal left).
 */
async function applyCoupon(
  tx: Tx,
  code: string,
  ctx: {
    lines: { listingId: string; categoryId: string; amount: number }[];
    plan: "full" | "deposit";
    email: string;
    now: Date;
    eventDate: string;
    cap: number;
    exceptBooking?: string;
  },
) {
  const [c] = await tx.select().from(coupons).where(eq(coupons.code, code)).for("update");
  if (!c) throw new PriceRefused("That coupon code isn't valid");
  const live = and(
    eq(bookings.couponCode, code),
    inArray(bookings.status, [...COUPON_USES]),
    ctx.exceptBooking ? ne(bookings.id, ctx.exceptBooking) : undefined,
  );
  const count = sql<number>`count(*)::int`;
  const [all] = await tx.select({ n: count }).from(bookings).where(live);
  const [mine] = await tx
    .select({ n: count })
    .from(bookings)
    .innerJoin(customers, eq(bookings.customerId, customers.id))
    .where(and(live, sql`lower(${customers.email}) = ${ctx.email.toLowerCase()}`));
  const off = couponDiscount(
    { ...c, kind: c.kind as CouponRow["kind"] },
    {
      ...ctx,
      uses: all!.n,
      usesByCustomer: mine!.n,
    },
  );
  return { off: round(Math.max(0, Math.min(off, ctx.cap))), stacks: c.stacksWithEarly };
}

/**
 * Coupon plus the early full-payment saving, with the no-stacking rule: unless the coupon is
 * marked stackable, only the bigger one applies. A typed coupon that loses is refused (so it
 * never silently disappears); the automatic saving that loses just isn't applied.
 */
async function offers(
  tx: Tx,
  x: {
    code: string | undefined;
    coupon: Omit<Parameters<typeof applyCoupon>[2], "cap" | "plan" | "eventDate">;
    plan: "full" | "deposit";
    truck: boolean;
    /** Products after bundle savings; delivery is never discounted. */
    products: number;
    delivery: number;
    taxRate: number;
    rule: { amount: number; days: number };
    eventDate: string;
    today: string;
  },
) {
  const early = (products: number) =>
    x.truck && x.plan === "full"
      ? earlySaving({ ...x, products, rule: x.rule, eventDate: x.eventDate, today: x.today })
      : 0;
  const c = x.code
    ? await applyCoupon(tx, x.code, {
        ...x.coupon,
        plan: x.plan,
        eventDate: x.eventDate,
        cap: x.products,
      })
    : null;
  if (!c?.off) return { couponOff: 0, early: early(x.products) };
  if (c.stacks) return { couponOff: c.off, early: early(round(x.products - c.off)) };
  if (early(x.products) >= c.off)
    throw new PriceRefused(
      `Coupon ${x.code} can't be combined with the early full-payment saving, which saves you more`,
    );
  return { couponOff: c.off, early: 0 };
}

/** Messages for a booking leaving checkout: a partner/route request, or "send a payment link". */
async function submitted(
  tx: Tx,
  bookingId: string,
  to: string,
  items: { approval: string; instant: boolean }[],
  now: Date,
) {
  const ref = { bookingId };
  await enqueue(tx, { ...ref, kind: "request_received", to, sendAt: now });
  if (!items.some((i) => i.approval === "pending")) {
    await enqueue(tx, { ...ref, kind: "payment_link_needed", to: "team", sendAt: now });
    return;
  }
  for (const kind of ["partner_request", "route_review"])
    if (items.some((i) => i.approval === "pending" && i.instant === (kind === "route_review")))
      await enqueue(tx, { ...ref, kind, to: "team", sendAt: now });
  await enqueue(tx, {
    ...ref,
    kind: "approval_reminder",
    to: "team",
    sendAt: hoursFrom(now, APPROVAL_REMINDER_HOURS),
  });
  await enqueue(tx, {
    ...ref,
    kind: "approval_escalation",
    to: "team",
    sendAt: hoursFrom(now, APPROVAL_ESCALATE_HOURS),
  });
}

/** Everything on these resources' calendars near [from, to), as demands without the stored buffer. */
export async function takenDemands(
  tx: Tx | Db,
  res: (typeof resources.$inferSelect)[],
  from: Date,
  to: Date,
  exceptBooking?: string,
): Promise<Demand[]> {
  if (!res.length) return [];
  const resById = new Map(res.map((r) => [r.id, r]));
  const maxBuffer = Math.max(...res.map((r) => r.bufferMinutes)) * MIN;
  const taken = await tx
    .select()
    .from(reservations)
    .where(
      and(
        inArray(reservations.resourceId, [...resById.keys()]),
        inArray(reservations.status, [...ACTIVE]),
        lt(reservations.blockedFrom, new Date(to.getTime() + maxBuffer)),
        gt(reservations.blockedTo, new Date(from.getTime() - maxBuffer)),
        // booking_id is null for manual blocks; a bare <> would skip them.
        exceptBooking
          ? or(isNull(reservations.bookingId), ne(reservations.bookingId, exceptBooking))
          : undefined,
      ),
    );
  // Stored rows carry the trailing buffer; peakUsage re-adds it, so strip it here.
  return taken.map((r) => ({
    resourceId: r.resourceId,
    qty: r.qty,
    start: r.blockedFrom,
    end: new Date(r.blockedTo.getTime() - resById.get(r.resourceId)!.bufferMinutes * MIN),
  }));
}

/**
 * Locks resource rows (sorted: no deadlocks) so pooled stock can't be oversold, then assigns any
 * demand on a group ("trailers") to one of its units ("GZ1") and rechecks the result against the
 * calendar, ignoring `exceptBooking`'s own reservations.
 *
 * Assignment happens inside the lock on purpose: picking a trailer outside it would let two
 * concurrent checkouts choose the same one. Returns the locked rows and the assigned demands —
 * callers must reserve against the returned demands, not the ones they passed in.
 */
export async function lockAndCheck(
  tx: Tx,
  resIds: string[],
  demands: Demand[],
  exceptBooking?: string,
  /** Units to leave out of the assignment (one that can't make the drive in time). */
  avoid: string[] = [],
) {
  // A group's units are locked alongside it, so their calendars are visible and held too.
  const locked = resIds.length
    ? await tx
        .select()
        .from(resources)
        .where(or(inArray(resources.id, resIds), inArray(resources.memberOf, resIds)))
        .orderBy(resources.id)
        .for("update")
    : [];
  const resById = new Map(locked.map((r) => [r.id, r]));
  if (!demands.length) return { resById, demands };
  const active = locked.filter((r) => r.active && !avoid.includes(r.id));
  const membersOf: Record<string, string[]> = {};
  // Built from every unit, not just the active ones: a group whose units are all switched off
  // must still resolve to a unit, so the check below refuses it instead of falling back to the
  // group's own pooled count and booking a trailer that isn't there.
  // Ordered by id (the lock's own order), so the same trailer is preferred first every time.
  for (const r of locked) if (r.memberOf) (membersOf[r.memberOf] ??= []).push(r.id);

  const start = Math.min(...demands.map((d) => d.start.getTime()));
  const end = Math.max(...demands.map((d) => d.end.getTime()));
  const existing = await takenDemands(tx, locked, new Date(start), new Date(end), exceptBooking);
  const assigned = assignUnits(active, membersOf, demands, existing);
  const failed = unavailable(active, assigned, existing);
  if (failed.length) throw new BookingConflict(failed);
  return { resById, demands: assigned };
}

/**
 * §10: each trailer must get from its previous event to this one, and on to its next, in
 * teardown + drive (+ contingency) + setup. Manual blocks have no address and are skipped.
 */
async function checkRoutes(
  tx: Tx,
  trailers: (typeof resources.$inferSelect)[],
  address: string,
  start: Date,
  end: Date,
  driveMinutes: DriveMinutes,
  exceptBooking?: string,
) {
  for (const r of trailers) {
    if (r.quantity !== 1 || !r.dispatchProfileId) continue;
    const [p] = await tx
      .select()
      .from(dispatchProfiles)
      .where(eq(dispatchProfiles.id, r.dispatchProfileId));
    if (!p) continue;
    const needed = async (from: string, to: string) =>
      p.teardownMinutes +
      Math.ceil((await driveMinutes(from, to)) * (1 + p.contingencyPct / 100)) +
      p.setupMinutes;
    const near = (before: boolean) =>
      tx
        .select({
          from: reservations.blockedFrom,
          to: reservations.blockedTo,
          at: bookings.address,
        })
        .from(reservations)
        .innerJoin(bookings, eq(reservations.bookingId, bookings.id))
        .where(
          and(
            eq(reservations.resourceId, r.id),
            inArray(reservations.status, [...ACTIVE]),
            before ? lt(reservations.blockedFrom, start) : gte(reservations.blockedFrom, end),
            exceptBooking ? ne(reservations.bookingId, exceptBooking) : undefined,
          ),
        )
        .orderBy(before ? desc(reservations.blockedFrom) : asc(reservations.blockedFrom))
        .limit(1);
    const [prev] = await near(true);
    const prevEnd = prev && prev.to.getTime() - r.bufferMinutes * MIN;
    if (prev && start.getTime() - prevEnd! < (await needed(prev.at, address)) * MIN)
      throw Object.assign(
        new RouteConflict(
          "The gaming trailer can't reach you in time after its previous event. Try a later start, or call us.",
        ),
        { resourceId: r.id },
      );
    const [next] = await near(false);
    if (next && next.from.getTime() - end.getTime() < (await needed(address, next.at)) * MIN)
      throw Object.assign(
        new RouteConflict(
          "The gaming trailer can't reach its next event in time after yours. Try an earlier time, or call us.",
        ),
        { resourceId: r.id },
      );
  }
}

/**
 * Delivery estimate for a cart before anything is booked: one fee per dispatch base, the same
 * rule createHold charges, so the number the customer sees from their address matches the bill.
 * The booking itself still recomputes it server-side — this is display only.
 */
export async function quoteDelivery(
  db: Db,
  input: { listingIds: string[]; address: string; city: string },
  kmFrom: KmFrom,
  areasOf?: AreasOf,
) {
  const rows = await db
    .select({ listing: listings, vendor: vendors })
    .from(listings)
    .innerJoin(vendors, eq(listings.vendorId, vendors.id))
    .where(and(inArray(listings.id, input.listingIds), eq(listings.status, "published")));
  if (!rows.length) return { delivery: 0, km: null as number | null };

  const comps = await db
    .select()
    .from(listingComponents)
    .where(
      inArray(
        listingComponents.listingId,
        rows.map((r) => r.listing.id),
      ),
    );
  const res = comps.length
    ? await db
        .select()
        .from(resources)
        .where(inArray(resources.id, [...new Set(comps.map((c) => c.resourceId))]))
    : [];
  const profiles = await db.select().from(dispatchProfiles);
  const baseOf = (listingId: string, vendorId: string) =>
    comps
      .filter((c) => c.listingId === listingId)
      .map((c) => res.find((r) => r.id === c.resourceId)?.dispatchProfileId)
      .find(Boolean) ?? profiles.find((p) => p.vendorId === vendorId)?.id;

  const where = `${input.address}, ${input.city}`;
  const areas = areasOf ? await areasOf(where) : [input.city];
  const used = new Set<string>();
  let delivery = 0;
  let km: number | null = null;
  for (const { listing, vendor } of rows) {
    const profile = profiles.find((p) => p.id === baseOf(listing.id, vendor.id));
    if (!profile || used.has(profile.id)) continue;
    used.add(profile.id);
    const d = await kmFrom(originOf(profile), where);
    km = km == null ? d : Math.max(km, d);
    delivery += deliveryFee({ ...profile, flatByCity: profile.flatByCity ?? undefined }, d, areas);
  }
  return { delivery: round(delivery), km };
}

/**
 * `payNow: false` (no card payment yet): instant bookings wait 24h for the team's payment link.
 * `stage: "hold"`: a 10-minute review hold (no messages); confirmHold submits it.
 * `staff`: admin-only packages, any start time and no minimum notice.
 */
export async function createHold(
  db: Db,
  raw: HoldInput,
  deps: {
    kmFrom: KmFrom;
    areasOf?: AreasOf;
    driveMinutes?: DriveMinutes;
    now?: Date;
    payNow?: boolean;
    staff?: boolean;
  },
) {
  const input = holdInput.parse(raw);
  const now = deps.now ?? new Date();
  const payNow = deps.payNow ?? true;
  const lines = [...input.lines, ...input.upgrades.map((listingId) => ({ listingId, qty: 1 }))];
  const ids = [...new Set(lines.map((l) => l.listingId))];

  return db.transaction(async (tx) => {
    // 1. Expired holds stop blocking.
    await releaseExpired(tx, now);
    const opts = await checkoutOptions(tx);

    // 2. Load what the cart refers to.
    const rows = await tx
      .select({ listing: listings, vendor: vendors })
      .from(listings)
      .innerJoin(vendors, eq(listings.vendorId, vendors.id))
      .where(and(inArray(listings.id, ids), eq(listings.status, "published")));
    const byId = new Map(rows.map((r) => [r.listing.id, r]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) throw new BookingRefused(`Not bookable: ${missing.join(", ")}`);
    for (const { listing } of rows) {
      // Quote-only items are confirmed with their supplier by hand, so a customer can't
      // cart-book them; staff can, once they have that confirmation.
      if (listing.bookingMode === "quote" && !deps.staff)
        throw new BookingRefused(`${listing.name} is quoted by our team. Please request a quote.`);
      if (listing.details["adminOnly"] && !deps.staff)
        throw new BookingRefused(`${listing.name} is booked by phone. Please call us.`);
    }
    const span = input.end.getTime() - input.start.getTime();
    if (
      span >= MULTI_DAY_HOURS * 60 * MIN &&
      rows.some((r) => TRAILER_CATEGORIES.includes(r.listing.categoryId))
    )
      throw new BookingRefused(
        "Gaming trailers can't be booked overnight. Overnight and multi-day are for other rentals.",
      );

    // 2b. Gaming trailer checkout: fixed start slots, length from the package, add-on rules.
    const catOf = (id: string) => byId.get(id)!.listing.categoryId;
    const pkgLines = input.lines.filter((l) => catOf(l.listingId) === TRUCK_PACKAGE_CATEGORY);
    const addonLines = input.lines.filter((l) => catOf(l.listingId) === TRUCK_ADDON_CATEGORY);
    if (input.upgrades.some((id) => catOf(id) !== TRUCK_ADDON_CATEGORY))
      throw new BookingRefused("That isn't one of the party upgrades");
    let addonPrice: ReturnType<typeof addonCharges> | null = null;
    let deposit = 0;
    const truckBooking = !!(pkgLines.length || addonLines.length || input.upgrades.length);
    if (truckBooking) {
      const pkg = pkgLines.length === 1 && pkgLines[0]!.qty === 1 ? pkgLines[0]! : null;
      if (!pkg) throw new BookingRefused("Pick one gaming trailer package");
      // Extra gaming hours come as one line with a quantity (Ismail's "Need more time?", up to 8 h).
      const extraOf = (id: string) => Number(byId.get(id)!.listing.details["extraMinutes"]) || 0;
      if (
        addonLines.some(
          (l) => l.qty !== 1 && !(extraOf(l.listingId) > 0 && l.qty >= 1 && l.qty <= 5),
        )
      )
        throw new BookingRefused("Add-ons are one each");
      const set = await truckSettings(tx);
      deposit = set.deposit;
      const { listing } = byId.get(pkg.listingId)!;
      const { date, time } = torontoParts(input.start);
      const closed = deps.staff ? null : dateClosed(opts, date, torontoParts(now).date);
      if (closed) throw new BookingRefused(closed);
      if (input.plan === "deposit" && !opts.depositEnabled)
        throw new BookingRefused("Deposits are turned off. Please pick full payment.");
      if (
        !deps.staff &&
        (!slotTimes(
          set,
          date,
          pkg.listingId,
          (listing.includedMinutes ?? 0) +
            addonLines.reduce((m, l) => m + extraOf(l.listingId) * l.qty, 0),
        ).includes(time) ||
          torontoTime(date, time).getTime() !== input.start.getTime())
      )
        throw new BookingRefused("Please pick one of the listed start times");
      // Owner rule (Dec 14 2026): extra gaming hours only after the 3-hour package.
      if (
        (listing.includedMinutes ?? 0) < EXTRA_TIME_FROM_MINUTES &&
        addonLines.some((l) => Number(byId.get(l.listingId)!.listing.details["extraMinutes"]) > 0)
      )
        throw new BookingRefused("Extra gaming hours can be added to the 3-hour package");
      // The server sets the end: package length plus any add-on that adds time.
      const extra = addonLines.reduce((s, l) => s + extraOf(l.listingId) * l.qty, 0);
      input.end = new Date(input.start.getTime() + ((listing.includedMinutes ?? 0) + extra) * MIN);
      const prices = Object.fromEntries(
        rows
          .filter((r) => r.listing.categoryId === TRUCK_ADDON_CATEGORY)
          .map((r) => [r.listing.id, r.listing.price]),
      );
      addonPrice = addonCharges(
        (listing.includedMinutes ?? 0) / 60,
        { addons: addonLines.map((l) => l.listingId), upgrades: input.upgrades },
        prices,
        set.addons,
      );
    } else {
      // Other products: the sum of each line's staff-set minimum deposit (Admin → product).
      deposit = round(
        lines.reduce(
          (s, l) => s + (Number(byId.get(l.listingId)!.listing.details["deposit"]) || 0) * l.qty,
          0,
        ),
      );
      if (input.plan === "deposit" && !deposit)
        throw new BookingRefused("These items need full payment");
    }
    if (!deps.staff)
      for (const { listing } of rows) {
        if (input.start.getTime() - now.getTime() < listing.minNoticeHours * 60 * MIN)
          throw new BookingRefused(`${listing.name} needs ${listing.minNoticeHours}h notice`);
        const h = hoursOf(listing);
        if (!h || span >= MULTI_DAY_HOURS * 60 * MIN) continue;
        // Same-day window; "24:00" stands for midnight so it sorts after every time.
        const s = torontoParts(input.start);
        const e = torontoParts(input.end);
        const end = e.date === s.date ? e.time : e.time === "00:00" ? "24:00" : "99:99";
        if (s.time < h.open || end > (h.close === "00:00" ? "24:00" : h.close))
          throw new BookingRefused(
            `${listing.name} is available ${slotLabel(h.open)}–${slotLabel(h.close)}`,
          );
      }

    const comps = await tx
      .select()
      .from(listingComponents)
      .where(inArray(listingComponents.listingId, ids));
    const compsByListing: Record<string, { resourceId: string; qty: number }[]> = {};
    for (const c of comps) (compsByListing[c.listingId] ??= []).push(c);

    // 3. Only instant items reserve now; partner "request" items wait for manual approval.
    const instant = lines.filter((l) => byId.get(l.listingId)!.listing.bookingMode === "instant");
    const demands = expandDemands(
      instant.map((l) => ({ ...l, start: input.start, end: input.end })),
      compsByListing,
    );
    const resIds = [...new Set(comps.map((c) => c.resourceId))].sort();

    // 4. Lock resource rows, pick a trailer, and recheck against the whole calendar.
    // §10: a trailer that can't drive here in time is swapped for another free one; the
    // route refusal stands only when every free trailer fails it.
    const avoid: string[] = [];
    let routeRefusal: RouteConflict | undefined;
    let picked: Awaited<ReturnType<typeof lockAndCheck>>;
    for (;;) {
      try {
        picked = await lockAndCheck(tx, resIds, demands, undefined, avoid);
      } catch (e) {
        if (routeRefusal && e instanceof BookingConflict) throw routeRefusal;
        throw e;
      }
      if (!deps.driveMinutes || !picked.demands.length) break;
      try {
        await checkRoutes(
          tx,
          [...picked.resById.values()].filter((r) =>
            picked.demands.some((d) => d.resourceId === r.id),
          ),
          `${input.address}, ${input.city}`,
          input.start,
          input.end,
          deps.driveMinutes,
        );
        break;
      } catch (e) {
        if (!(e instanceof RouteConflict) || !e.resourceId || avoid.includes(e.resourceId)) throw e;
        routeRefusal = e;
        avoid.push(e.resourceId);
      }
    }
    const { resById, demands: booked } = picked;
    const locked = [...resById.values()];

    // 5. Price every line server-side.
    const profileIds = [
      ...new Set(locked.map((r) => r.dispatchProfileId).filter(Boolean)),
    ] as string[];
    const vendorIds = [...new Set(rows.map((r) => r.vendor.id))];
    // A line with no trailer (e.g. a partner rental) ships from its vendor's base, if it has one.
    const profiles = await tx
      .select()
      .from(dispatchProfiles)
      .where(
        or(
          inArray(dispatchProfiles.id, profileIds.length ? profileIds : [""]),
          inArray(dispatchProfiles.vendorId, vendorIds),
        ),
      )
      .orderBy(asc(dispatchProfiles.name));
    const rules = await tx.select().from(commissionRules);
    const hours = (input.end.getTime() - input.start.getTime()) / (60 * MIN);
    // ponytail: one delivery fee per dispatch base, charged on its first line; split per item if the client wants it itemized that way.
    const charged = new Set<string>();
    /** §10: bases whose drive to this address is over their review limit. */
    const review = new Set<string>();

    const items = [];
    for (const l of lines) {
      const { listing, vendor } = byId.get(l.listingId)!;
      const addon = addonPrice?.lines.find((a) => a.listingId === listing.id);
      const lineTotal = addon
        ? round(addon.charge * l.qty)
        : round(rentalPrice({ ...listing, ladder: ladderOf(listing) }, hours) * l.qty);
      const profileId =
        (compsByListing[listing.id] ?? [])
          .map((c) => resById.get(c.resourceId)?.dispatchProfileId)
          .find(Boolean) ??
        // ponytail: a vendor's first base (by name); add a per-listing base when one vendor ships from several.
        profiles.find((p) => p.vendorId === vendor.id)?.id;
      const profile = profiles.find((p) => p.id === profileId);
      let fee = 0;
      if (profile && !charged.has(profile.id)) {
        charged.add(profile.id);
        const where = `${input.address}, ${input.city}`;
        const km = await deps.kmFrom(originOf(profile), where);
        if (profile.reviewOverKm != null && km > profile.reviewOverKm) review.add(profile.id);
        const areas = deps.areasOf ? await deps.areasOf(where) : [input.city];
        fee = deliveryFee({ ...profile, flatByCity: profile.flatByCity ?? undefined }, km, areas);
        // Brief p4: far trips (Zone 5, unlisted > 100 km) need a longer booking; staff may override.
        const { longTripFee: far, longTripMinHours: minH } = profile;
        if (!deps.staff && far != null && minH != null && fee >= far && hours < minH)
          throw new BookingRefused(
            `This address is far enough that bookings need at least ${minH} hours. Please pick a longer package, or call us.`,
          );
      }
      const rate = resolveCommission(
        rules.map((r) => ({
          vendorId: r.vendorId ?? undefined,
          categoryId: r.categoryId ?? undefined,
          regionId: r.regionId ?? undefined,
          rate: r.rate,
        })),
        {
          vendorId: vendor.id,
          categoryId: listing.categoryId,
          regionId: input.regionId ?? "",
          ownInventory: vendor.ownInventory,
        },
      );
      items.push({
        listingId: listing.id,
        qty: l.qty,
        unitPrice: listing.price,
        lineTotal,
        deliveryFee: fee,
        commissionRate: rate,
        commissionAmount: round(lineTotal * rate),
        profileId,
        approval: listing.bookingMode === "instant" ? ("confirmed" as const) : ("pending" as const),
      });
    }
    // A long route holds every line from that base for staff sign-off (trailers stay held).
    for (const i of items) if (i.profileId && review.has(i.profileId)) i.approval = "pending";

    // 6. Split mode books our items now and files partner items as a separate request.
    const isInstant = (i: { listingId: string }) =>
      byId.get(i.listingId)!.listing.bookingMode === "instant";
    const confirmed = items.filter(isInstant);
    const requested = items.filter((i) => !isInstant(i));
    const groups =
      input.mode === "split" && confirmed.length && requested.length
        ? [
            { items: confirmed, demands: booked },
            { items: requested, demands: [] },
          ]
        : [{ items, demands: booked }];

    // 6b. Bundle savings and the coupon go on the first booking (our items in split mode).
    const first = groups[0]!.items;
    const savings = round(addonPrice?.savings ?? 0);
    const { couponOff, early } = await offers(tx, {
      code: input.coupon,
      coupon: {
        lines: first.map((i) => ({
          listingId: i.listingId,
          categoryId: catOf(i.listingId),
          amount: i.lineTotal,
        })),
        email: input.customer.email,
        now,
      },
      plan: input.plan,
      truck: truckBooking,
      products: round(first.reduce((s, i) => s + i.lineTotal, 0) - savings),
      delivery: round(first.reduce((s, i) => s + i.deliveryFee, 0)),
      taxRate: opts.taxRate,
      rule: opts.earlyPayment,
      eventDate: torontoParts(input.start).date,
      today: torontoParts(now).date,
    });

    // 7. Write bookings, items, reservations. The exclusion constraint is the last guard.
    const [customer] = await tx
      .insert(customers)
      .values(input.customer)
      .returning({ id: customers.id });
    const reviewHold = input.stage === "hold";
    const out = [];
    for (const g of groups) {
      const pending = g.items.some((i) => i.approval === "pending");
      const submit = !reviewHold && (pending || !payNow);
      const holdMs = submit ? opts.requestHoldHours * 60 * MIN : opts.holdMinutes * MIN;
      const isFirst = g.items === first;
      const totals = totalsOf(
        g.items,
        isFirst ? round(savings + couponOff + early) : 0,
        opts.taxRate,
      );
      const [booking] = await tx
        .insert(bookings)
        .values({
          customerId: customer!.id,
          status: !submit ? "held" : pending ? "pending_approval" : "awaiting_payment",
          eventStart: input.start,
          eventEnd: input.end,
          address: `${input.address}, ${input.city}`,
          regionId: input.regionId,
          accessNotes: input.accessNotes,
          holdExpiresAt: new Date(now.getTime() + holdMs),
          source: input.source,
          ...totals,
          ...(isFirst && couponOff > 0 && { couponCode: input.coupon, couponDiscount: couponOff }),
          ...(isFirst && { earlySaving: early }),
          paymentPlan: isFirst ? input.plan : "full",
          depositDue:
            isFirst && input.plan === "deposit"
              ? truckBooking
                ? truckDepositDue(totals.total, deposit)
                : depositSplit(totals.total, deposit, opts.taxRate).dueNow
              : totals.total,
        })
        .returning();
      await tx
        .insert(bookingItems)
        .values(g.items.map(({ profileId: _, ...i }) => ({ ...i, bookingId: booking!.id })));
      if (g.demands.length)
        await tx.insert(reservations).values(
          g.demands.map((d) => {
            const r = resById.get(d.resourceId)!;
            return {
              bookingId: booking!.id,
              resourceId: d.resourceId,
              qty: d.qty,
              blockedFrom: d.start,
              blockedTo: new Date(d.end.getTime() + r.bufferMinutes * MIN),
              exclusive: r.quantity === 1,
              status: "held" as const,
            };
          }),
        );
      if (submit)
        await submitted(
          tx,
          booking!.id,
          input.customer.email,
          g.items.map((i) => ({ approval: i.approval, instant: isInstant(i) })),
          now,
        );
      out.push({
        booking: booking!,
        items: g.items,
        bundleLabel: isFirst
          ? [addonPrice?.label, early > 0 ? "Early full-payment saving" : null]
              .filter(Boolean)
              .join(" + ") || null
          : null,
      });
    }
    return out as [(typeof out)[number], ...typeof out]; // always at least one booking
  });
}

// ---- Review hold lifecycle (trailer checkout): created with stage "hold", then one of these.

const EXPIRED = "This hold has expired. Please check the time again.";

/** Locks a live review hold; expired holds are released first, so they read as gone. */
async function lockHeld(tx: Tx, bookingId: string, now: Date) {
  await releaseExpired(tx, now);
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
  if (!b || b.status !== "held") throw new BookingRefused(EXPIRED);
  return b;
}

/** "Book": the hold becomes a request the team sends a payment link for (or approves first). */
export async function confirmHold(db: Db, bookingId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const b = await lockHeld(tx, bookingId, now);
    const items = await tx
      .select({ approval: bookingItems.approval, mode: listings.bookingMode })
      .from(bookingItems)
      .innerJoin(listings, eq(bookingItems.listingId, listings.id))
      .where(eq(bookingItems.bookingId, b.id));
    const pending = items.some((i) => i.approval === "pending");
    const { requestHoldHours } = await checkoutOptions(tx);
    await submitted(
      tx,
      b.id,
      await customerEmail(tx, b.customerId),
      items.map((i) => ({ approval: i.approval, instant: i.mode === "instant" })),
      now,
    );
    const [updated] = await tx
      .update(bookings)
      .set({
        status: pending ? "pending_approval" : "awaiting_payment",
        holdExpiresAt: new Date(now.getTime() + requestHoldHours * 60 * MIN),
      })
      .where(eq(bookings.id, b.id))
      .returning();
    return updated!;
  });
}

export const retermsInput = z.object({
  bookingId: z.string().uuid(),
  plan: z.enum(["full", "deposit"]),
  coupon: z.string().trim().toUpperCase().min(1).optional(),
});

/** Changes payment plan and/or coupon on a live hold; items and delivery stay as priced. */
export async function retermsHold(db: Db, raw: z.input<typeof retermsInput>, now = new Date()) {
  const input = retermsInput.parse(raw);
  return db.transaction(async (tx) => {
    const b = await lockHeld(tx, input.bookingId, now);
    const items = await tx
      .select({ item: bookingItems, categoryId: listings.categoryId, details: listings.details })
      .from(bookingItems)
      .innerJoin(listings, eq(bookingItems.listingId, listings.id))
      .where(eq(bookingItems.bookingId, b.id));
    const truck = items.some((i) => i.categoryId === TRUCK_PACKAGE_CATEGORY);
    // Other products: the sum of their staff-set minimum deposits (as in createHold).
    const productDeposit = round(
      items.reduce((s, i) => s + (Number(i.details["deposit"]) || 0) * i.item.qty, 0),
    );
    if (input.plan === "deposit" && !truck && !productDeposit)
      throw new BookingRefused("These items need full payment");
    const opts = await checkoutOptions(tx);
    if (input.plan === "deposit" && truck && !opts.depositEnabled)
      throw new BookingRefused("Deposits are turned off. Please pick full payment.");
    const bundle = round(b.discount - b.couponDiscount - b.earlySaving);
    const { couponOff, early } = await offers(tx, {
      code: input.coupon,
      coupon: {
        lines: items.map((i) => ({
          listingId: i.item.listingId,
          categoryId: i.categoryId,
          amount: i.item.lineTotal,
        })),
        email: await customerEmail(tx, b.customerId),
        now,
        exceptBooking: b.id,
      },
      plan: input.plan,
      truck,
      products: round(b.subtotal - bundle),
      delivery: b.delivery,
      taxRate: opts.taxRate,
      rule: opts.earlyPayment,
      eventDate: torontoParts(b.eventStart).date,
      today: torontoParts(now).date,
    });
    const totals = totalsOf(
      items.map((i) => i.item),
      round(bundle + couponOff + early),
      opts.taxRate,
    );
    const deposit =
      input.plan !== "deposit" ? 0 : truck ? (await truckSettings(tx)).deposit : productDeposit;
    const [updated] = await tx
      .update(bookings)
      .set({
        ...totals,
        couponCode: couponOff > 0 ? input.coupon : null,
        couponDiscount: couponOff,
        earlySaving: early,
        paymentPlan: input.plan,
        depositDue:
          input.plan === "deposit"
            ? truck
              ? truckDepositDue(totals.total, deposit)
              : depositSplit(totals.total, deposit, opts.taxRate).dueNow
            : totals.total,
      })
      .where(eq(bookings.id, b.id))
      .returning();
    return updated!;
  });
}

/** Customer went back from the review step: free the time straight away. */
export async function cancelHold(db: Db, bookingId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const b = await lockHeld(tx, bookingId, now);
    await release(tx, [b.id]);
    await tx.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, b.id));
  });
}

class DryRun extends Error {
  constructor(readonly out: Awaited<ReturnType<typeof createHold>>) {
    super("dry run");
  }
}

export type Alternative = {
  start: Date;
  end: Date;
  /** Cart line swapped for another trailer, if any. */
  swap?: { from: string; to: string; name: string };
  delivery: number;
  total: number;
};

/**
 * §10: when a trailer is taken or can't travel in time, offer what WOULD book: the same cart
 * up to 3h earlier/later, or another trailer of the same category at the requested time (with
 * its own delivery price). Each candidate runs the real createHold and is rolled back, so an
 * offer never disagrees with checkout.
 */
// ponytail: up to 6 time + N trailer dry runs, Maps calls memoized per request; add a slot index if refusals get frequent.
export async function suggestAlternatives(
  db: Db,
  raw: HoldInput,
  deps: Parameters<typeof createHold>[2],
  limit = { times: 2, swaps: 2 },
): Promise<Alternative[]> {
  const input = holdInput.parse(raw);
  const memo = <A extends string[], R>(f: (...a: A) => Promise<R>) => {
    const seen = new Map<string, Promise<R>>();
    return (...a: A) => {
      const k = a.join("\n");
      if (!seen.has(k)) seen.set(k, f(...a));
      return seen.get(k)!;
    };
  };
  const d = {
    ...deps,
    kmFrom: memo(deps.kmFrom),
    ...(deps.areasOf && { areasOf: memo(deps.areasOf) }),
    ...(deps.driveMinutes && { driveMinutes: memo(deps.driveMinutes) }),
  };
  const attempt = async (c: HoldInput, swap?: Alternative["swap"]) => {
    try {
      await db.transaction(async (tx) => {
        throw new DryRun(await createHold(tx, c, d));
      });
    } catch (e) {
      if (!(e instanceof DryRun)) {
        if (!(e instanceof BookingConflict || e instanceof BookingRefused))
          console.error("alternative check failed", e);
        return null;
      }
      const sum = (k: "delivery" | "total") => round(e.out.reduce((s, o) => s + o.booking[k], 0));
      return {
        start: c.start as Date,
        end: c.end as Date,
        ...(swap && { swap }),
        delivery: sum("delivery"),
        total: sum("total"),
      };
    }
    return null;
  };

  const out: Alternative[] = [];
  const len = input.end.getTime() - input.start.getTime();
  for (const h of [-1, 1, -2, 2, -3, 3]) {
    if (out.length >= limit.times) break;
    const start = new Date(input.start.getTime() + h * 60 * MIN);
    const alt = await attempt({ ...input, start, end: new Date(start.getTime() + len) });
    if (alt) out.push(alt);
  }

  // Trailer swaps: instant lines with a single-unit resource -> other such listings, same category.
  const exclusive = await db
    .select({ id: listings.id, name: listings.name, categoryId: listings.categoryId })
    .from(listings)
    .innerJoin(listingComponents, eq(listingComponents.listingId, listings.id))
    .innerJoin(resources, eq(resources.id, listingComponents.resourceId))
    .where(
      and(
        eq(listings.status, "published"),
        eq(listings.bookingMode, "instant"),
        eq(resources.quantity, 1),
        eq(resources.active, true),
      ),
    );
  const inCart = new Set(input.lines.map((l) => l.listingId));
  let swaps = 0;
  for (const line of input.lines) {
    const mine = exclusive.find((x) => x.id === line.listingId);
    if (!mine) continue;
    const others = exclusive.filter(
      (x, i, all) =>
        x.categoryId === mine.categoryId &&
        !inCart.has(x.id) &&
        all.findIndex((y) => y.id === x.id) === i,
    );
    for (const o of others) {
      if (swaps >= limit.swaps) break;
      const lines = input.lines.map((l) => (l === line ? { ...l, listingId: o.id } : l));
      const alt = await attempt(
        { ...input, lines },
        { from: line.listingId, to: o.id, name: o.name },
      );
      if (alt) {
        out.push(alt);
        swaps++;
      }
    }
  }
  return out;
}

export const decideInput = z.object({
  itemId: z.string().uuid(),
  approve: z.boolean(),
  /** Partner delivery price confirmed with the supplier, if any. */
  deliveryFee: z.number().nonnegative().optional(),
});

/**
 * Team records a partner's answer for one requested item. Once nothing is pending, the
 * booking moves to awaiting_payment with recomputed totals, or is cancelled if all declined.
 * Caller must have checked the user is staff (no auth exists yet).
 */
export async function decideItem(
  db: Db,
  raw: z.input<typeof decideInput>,
  opts: { now?: Date } = {},
) {
  const input = decideInput.parse(raw);
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    await releaseExpired(tx, now);
    const [ref] = await tx
      .select({ bookingId: bookingItems.bookingId })
      .from(bookingItems)
      .where(eq(bookingItems.id, input.itemId));
    if (!ref) throw new Error("No such booking item");
    // Lock the booking so two staff decisions on it apply one after the other.
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, ref.bookingId))
      .for("update");
    const all = await tx
      .select()
      .from(bookingItems)
      .where(eq(bookingItems.bookingId, ref.bookingId));
    const item = all.find((i) => i.id === input.itemId)!;
    if (booking!.status !== "pending_approval" || item.approval !== "pending")
      throw new Error(`Item already decided or booking is ${booking!.status}`);

    item.approval = input.approve ? "confirmed" : "declined";
    if (input.deliveryFee != null) item.deliveryFee = input.deliveryFee;
    await tx
      .update(bookingItems)
      .set({ approval: item.approval, deliveryFee: item.deliveryFee })
      .where(eq(bookingItems.id, item.id));

    // §10 route review declined: our items share the booking's reservations, so they all go.
    // ponytail: drops every own item, not just the far base's; split per item if mixed-base carts appear.
    const instant = new Set(
      (
        await tx
          .select({ id: listings.id })
          .from(listings)
          .where(
            and(
              inArray(
                listings.id,
                all.map((i) => i.listingId),
              ),
              eq(listings.bookingMode, "instant"),
            ),
          )
      ).map((l) => l.id),
    );
    if (!input.approve && instant.has(item.listingId)) {
      for (const i of all) if (instant.has(i.listingId)) i.approval = "declined";
      await tx
        .update(bookingItems)
        .set({ approval: "declined" })
        .where(
          and(
            eq(bookingItems.bookingId, ref.bookingId),
            inArray(bookingItems.listingId, [...instant]),
          ),
        );
      await release(tx, [ref.bookingId]);
    }

    if (all.some((i) => i.approval === "pending")) return { booking: booking!, items: all };
    const kept = all.filter((i) => i.approval === "confirmed");
    const opts = await checkoutOptions(tx);
    const next = kept.length
      ? {
          status: "awaiting_payment" as const,
          holdExpiresAt: new Date(now.getTime() + opts.requestHoldHours * 60 * MIN),
          ...dueOf(booking!, totalsOf(kept, booking!.discount, opts.taxRate)),
        }
      : { status: "cancelled" as const };
    if (!kept.length) await release(tx, [ref.bookingId]);
    const msgRef = { bookingId: ref.bookingId };
    await cancelMessages(tx, msgRef, APPROVAL_KINDS);
    await enqueue(tx, {
      ...msgRef,
      kind: kept.length ? "payment_request" : "request_declined",
      to: await customerEmail(tx, booking!.customerId),
      sendAt: now,
    });
    const [updated] = await tx
      .update(bookings)
      .set(next)
      .where(eq(bookings.id, ref.bookingId))
      .returning();
    return { booking: updated!, items: all };
  });
}

/**
 * Staff queue of live bookings in one status, soonest expiry first: pending_approval =
 * partner items to confirm; awaiting_payment = the team owes the customer a payment link.
 */
export async function approvalQueue(
  db: Db,
  status: "pending_approval" | "awaiting_payment" | "confirmed" = "pending_approval",
  now = new Date(),
) {
  // Confirmed bookings have no hold; list the ones still to come, soonest first.
  const confirmed = status === "confirmed";
  const rows = await db
    .select({
      booking: bookings,
      customer: customers,
      item: bookingItems,
      name: listings.name,
      mode: listings.bookingMode,
      vendor: vendors.name,
    })
    .from(bookings)
    .innerJoin(customers, eq(bookings.customerId, customers.id))
    .innerJoin(bookingItems, eq(bookingItems.bookingId, bookings.id))
    .innerJoin(listings, eq(bookingItems.listingId, listings.id))
    .innerJoin(vendors, eq(listings.vendorId, vendors.id))
    .where(
      and(
        eq(bookings.status, status),
        confirmed ? gt(bookings.eventEnd, now) : gt(bookings.holdExpiresAt, now),
      ),
    )
    .orderBy(asc(confirmed ? bookings.eventStart : bookings.holdExpiresAt));
  const byBooking = new Map<
    string,
    {
      booking: (typeof rows)[number]["booking"];
      customer: (typeof rows)[number]["customer"];
      items: {
        id: string;
        name: string;
        vendor: string;
        qty: number;
        lineTotal: number;
        approval: string;
        /** Our own item held for a §10 route check, not a partner request. */
        route: boolean;
      }[];
    }
  >();
  for (const r of rows) {
    const b = byBooking.get(r.booking.id) ?? {
      booking: r.booking,
      customer: r.customer,
      items: [],
    };
    b.items.push({
      id: r.item.id,
      name: r.name,
      vendor: r.vendor,
      qty: r.item.qty,
      lineTotal: r.item.lineTotal,
      approval: r.item.approval,
      route: r.mode === "instant",
    });
    byBooking.set(r.booking.id, b);
  }
  return [...byBooking.values()];
}

/** Locks a booking for the rest of the transaction and rejects finished ones. */
async function lockOpen(tx: Tx, bookingId: string) {
  const [booking] = await tx
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .for("update");
  if (!booking) throw new Error("No such booking");
  if (booking.status === "cancelled" || booking.status === "completed")
    throw new Error(`Booking is ${booking.status}`);
  return booking;
}

// ponytail: paid bookings are refused until Stripe is wired, so a refund can never
// succeed while the booking stays confirmed (or the reverse).
export const NEEDS_STRIPE =
  "Already paid: needs a Stripe refund/charge, which is not connected yet";

/**
 * Cancels an unpaid booking and frees its calendar time.
 * Caller must have checked the user owns the booking or is staff (no auth exists yet).
 */
export async function cancelBooking(db: Db, bookingId: string, opts: { now?: Date } = {}) {
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    await releaseExpired(tx, now);
    const booking = await lockOpen(tx, bookingId);
    if (booking.amountPaid > 0) throw new Error(NEEDS_STRIPE);
    await release(tx, [bookingId]);
    // Every pending reminder stops; the customer gets one cancellation notice.
    await cancelMessages(tx, { bookingId });
    await enqueue(tx, {
      bookingId,
      kind: "booking_cancelled",
      to: await customerEmail(tx, booking.customerId),
      sendAt: now,
    });
    const [updated] = await tx
      .update(bookings)
      .set({ status: "cancelled" })
      .where(eq(bookings.id, bookingId))
      .returning();
    return updated!;
  });
}

export const refundInput = z.object({
  bookingId: z.string().uuid(),
  /** 0 = cancel and keep everything paid (e.g. a late cancellation). */
  amount: z.number().min(0),
  reason: z.string().trim().min(3),
});

/** Refunds `cents` of a Stripe payment; returns Stripe's refund id. */
export type RefundStripe = (
  reference: string,
  cents: number,
  idempotencyKey: string,
) => Promise<string>;

/**
 * Cancels a paid booking, gives back `amount` and frees its calendar time. Stripe payments
 * are refunded first (newest first); whatever is left comes off manual payments, which staff
 * pay back by hand — those are only recorded. Stripe is called before the transaction (an
 * HTTP call can't roll back) with an idempotency key per payment and amount, so if the DB
 * write then fails, retrying reuses the same Stripe refund instead of paying twice.
 * Caller must have checked the user is staff.
 */
export async function refundAndCancel(
  db: Db,
  raw: z.input<typeof refundInput>,
  opts: { staffId?: string; now?: Date; refundStripe?: RefundStripe } = {},
) {
  const input = refundInput.parse(raw);
  const now = opts.now ?? new Date();
  const amount = round(input.amount);
  const [b] = await db.select().from(bookings).where(eq(bookings.id, input.bookingId));
  if (!b) throw new Error("No such booking");
  if (b.status === "cancelled" || b.status === "completed")
    throw new Error(`Booking is ${b.status}`);
  if (amount > b.amountPaid)
    throw new Error(`That's more than was paid (${b.amountPaid.toFixed(2)})`);

  const paid = await db
    .select()
    .from(payments)
    .where(eq(payments.bookingId, b.id))
    .orderBy(desc(payments.createdAt));
  const plan: { paymentId: string; amount: number; stripeRefundId?: string }[] = [];
  let left = amount;
  for (const p of [
    ...paid.filter((p) => p.method === "stripe"),
    ...paid.filter((p) => p.method !== "stripe"),
  ]) {
    const take = round(Math.min(left, p.amount));
    if (take <= 0) break;
    left = round(left - take);
    const row: (typeof plan)[number] = { paymentId: p.id, amount: take };
    if (p.method === "stripe") {
      if (!opts.refundStripe) throw new Error("Stripe isn't set up yet");
      const cents = Math.round(take * 100);
      row.stripeRefundId = await opts.refundStripe(p.reference, cents, `refund-${p.id}-${cents}`);
    }
    plan.push(row);
  }
  if (left > 0) throw new Error("Payments don't add up to the amount paid; check the ledger");

  return db.transaction(async (tx) => {
    await releaseExpired(tx, now);
    const booking = await lockOpen(tx, b.id);
    if (plan.length)
      await tx
        .insert(refunds)
        .values(
          plan.map((r) => ({
            ...r,
            bookingId: b.id,
            reason: input.reason,
            recordedBy: opts.staffId,
          })),
        )
        .onConflictDoNothing();
    await release(tx, [b.id]);
    await cancelMessages(tx, { bookingId: b.id });
    await enqueue(tx, {
      bookingId: b.id,
      kind: "booking_cancelled",
      to: await customerEmail(tx, booking.customerId),
      sendAt: now,
    });
    const [updated] = await tx
      .update(bookings)
      .set({ status: "cancelled" })
      .where(eq(bookings.id, b.id))
      .returning();
    return updated!;
  });
}

export const markPaidInput = z.object({
  bookingId: z.string().uuid(),
  amount: z.number().positive(),
  reference: z.string().trim().min(1),
});

/**
 * Records money received: by hand (e-transfer, card terminal) or from the Stripe webhook.
 * Any payment (deposit or full) takes the slot for good (holds become reservations) but the
 * booking waits in pending_approval until staff approve it (V1 master: paid -> staff review
 * -> confirmed), so the customer gets a receipt now and the confirmation only from
 * `approveBooking`. Later payments just reduce the balance. The same reference twice is one
 * payment. Caller must have checked the user is staff.
 */
export async function markBookingPaid(
  db: Db,
  raw: z.input<typeof markPaidInput>,
  opts: { staffId?: string; now?: Date; method?: "manual" | "stripe"; intentId?: string } = {},
) {
  const input = markPaidInput.parse(raw);
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    await releaseExpired(tx, now);
    const booking = await lockOpen(tx, input.bookingId);
    const paying =
      booking.status === "awaiting_payment" ||
      booking.status === "confirmed" ||
      // Paid but not yet approved: the balance can still be topped up.
      (booking.status === "pending_approval" && booking.amountPaid > 0);
    if (!paying)
      throw new Error(
        `Booking is ${booking.status.replace("_", " ")}: it can't take a payment yet`,
      );
    const amount = round(input.amount);
    const due = round(booking.total - booking.amountPaid);
    const [payment] = await tx
      .insert(payments)
      .values({
        bookingId: booking.id,
        amount,
        method: opts.method ?? "manual",
        reference: input.reference,
        recordedBy: opts.staffId,
      })
      .onConflictDoNothing()
      .returning();
    if (!payment) return booking; // already recorded
    if (amount > due) throw new Error(`That's more than the balance due (${due.toFixed(2)})`);

    const [updated] = await tx
      .update(bookings)
      .set({
        status: booking.status === "awaiting_payment" ? "pending_approval" : booking.status,
        amountPaid: round(booking.amountPaid + amount),
        holdExpiresAt: null,
        ...(opts.intentId ? { stripePaymentIntentId: opts.intentId } : {}),
      })
      .where(eq(bookings.id, booking.id))
      .returning();
    if (booking.status === "awaiting_payment") {
      await tx
        .update(reservations)
        .set({ status: "confirmed" })
        .where(and(eq(reservations.bookingId, booking.id), eq(reservations.status, "held")));
      await cancelMessages(tx, { bookingId: booking.id }, ["payment_link_needed"]);
      // Receipt now; the confirmation is a separate message, sent when staff approve.
      await enqueue(tx, {
        bookingId: booking.id,
        kind: "payment_receipt",
        to: await customerEmail(tx, booking.customerId),
        sendAt: now,
        payload: { amount },
      });
    }
    return updated!;
  });
}

/**
 * Staff sign-off on a paid booking: pending_approval -> confirmed, and the customer's
 * confirmation goes out now (the receipt was sent when the money landed).
 * Caller must have checked the user is staff.
 */
export async function approveBooking(db: Db, bookingId: string, opts: { now?: Date } = {}) {
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    const booking = await lockOpen(tx, bookingId);
    if (booking.status !== "pending_approval" || booking.amountPaid <= 0)
      throw new Error(
        booking.status === "pending_approval"
          ? "Nothing paid yet: this booking is still waiting on item approvals"
          : `Booking is ${booking.status.replace("_", " ")}: nothing to approve`,
      );
    await enqueue(tx, {
      bookingId,
      kind: "booking_confirmed",
      to: await customerEmail(tx, booking.customerId),
      sendAt: now,
    });
    const [updated] = await tx
      .update(bookings)
      .set({ status: "confirmed" })
      .where(eq(bookings.id, bookingId))
      .returning();
    return updated!;
  });
}

export const rescheduleInput = z
  .object({ bookingId: z.string().uuid(), start: z.coerce.date(), end: z.coerce.date() })
  .refine((v) => v.start < v.end, "Event must end after it starts");

/**
 * Moves a booking to a new time on the same resources: rechecks availability (ignoring its
 * own slot), notice and hourly prices. Commission rates stay as snapshotted.
 * Caller must have checked the user owns the booking or is staff (no auth exists yet).
 */
export async function rescheduleBooking(
  db: Db,
  raw: z.input<typeof rescheduleInput>,
  opts: { now?: Date; driveMinutes?: DriveMinutes } = {},
) {
  const input = rescheduleInput.parse(raw);
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    await releaseExpired(tx, now);
    const booking = await lockOpen(tx, input.bookingId);
    const rows = await tx
      .select({ item: bookingItems, listing: listings })
      .from(bookingItems)
      .innerJoin(listings, eq(bookingItems.listingId, listings.id))
      .where(eq(bookingItems.bookingId, booking.id));
    const live = rows.filter((r) => r.item.approval !== "declined");
    if (input.end.getTime() - input.start.getTime() >= MULTI_DAY_HOURS * 60 * MIN)
      throw new Error("Our own items can't be booked overnight");
    for (const { listing } of live) {
      // ponytail: partner dates are agreed by hand; rebook instead until that flow exists.
      if (listing.bookingMode !== "instant")
        throw new Error(`${listing.name} is a partner item: its new date must be re-confirmed`);
      if (input.start.getTime() - now.getTime() < listing.minNoticeHours * 60 * MIN)
        throw new Error(`${listing.name} needs ${listing.minNoticeHours}h notice`);
    }

    const held = await tx
      .select()
      .from(reservations)
      .where(
        and(eq(reservations.bookingId, booking.id), inArray(reservations.status, [...ACTIVE])),
      );
    const demands = held.map((r) => ({
      resourceId: r.resourceId,
      qty: r.qty,
      start: input.start,
      end: input.end,
    }));
    // Demands here come from reservations that already name a real trailer, so nothing is
    // reassigned: a reschedule keeps the booking on the trailer it was given.
    const { resById } = await lockAndCheck(
      tx,
      [...new Set(held.map((r) => r.resourceId))].sort(),
      demands,
      booking.id,
    );
    if (opts.driveMinutes)
      await checkRoutes(
        tx,
        [...resById.values()].filter((r) => held.some((h) => h.resourceId === r.id)),
        booking.address,
        input.start,
        input.end,
        opts.driveMinutes,
        booking.id,
      );

    const hours = (input.end.getTime() - input.start.getTime()) / (60 * MIN);
    const items = live.map(({ item, listing }) => {
      // Booked price per hour/event stays as snapshotted; a supplier ladder is read live.
      const lineTotal = round(
        rentalPrice({ ...listing, price: item.unitPrice, ladder: ladderOf(listing) }, hours) *
          item.qty,
      );
      return { ...item, lineTotal, commissionAmount: round(lineTotal * item.commissionRate) };
    });
    const { taxRate } = await checkoutOptions(tx);
    // ponytail: the discount (bundle + off-peak credit) rides along as snapshotted; store the
    // credit in its own column if staff rescheduling off a quiet slot should drop it.
    const totals = dueOf(booking, totalsOf(items, booking.discount, taxRate));
    if (booking.amountPaid > 0 && totals.total !== booking.total) throw new Error(NEEDS_STRIPE);

    for (const r of held)
      await tx
        .update(reservations)
        .set({
          blockedFrom: input.start,
          blockedTo: new Date(input.end.getTime() + resById.get(r.resourceId)!.bufferMinutes * MIN),
        })
        .where(eq(reservations.id, r.id));
    for (const i of items)
      await tx
        .update(bookingItems)
        .set({ lineTotal: i.lineTotal, commissionAmount: i.commissionAmount })
        .where(eq(bookingItems.id, i.id));
    const [updated] = await tx
      .update(bookings)
      .set({ eventStart: input.start, eventEnd: input.end, ...totals })
      .where(eq(bookings.id, booking.id))
      .returning();
    await moveEventMessages(tx, booking.id, input.start);
    await enqueue(tx, {
      bookingId: booking.id,
      kind: "booking_rescheduled",
      to: await customerEmail(tx, booking.customerId),
      sendAt: now,
      dedupeKey: `booking_rescheduled:${booking.id}:${input.start.toISOString()}`,
    });
    return { booking: updated!, items };
  });
}

export const extraGapInput = z.object({
  bookingId: z.string().uuid(),
  minutes: z.number().int().min(0).max(720),
});

/**
 * Staff: extra gap after one booking, on top of the trailer's normal buffer (big setup, far
 * drive). Only the calendar block grows; the customer's event time and price stay the same.
 * Refused if the next booking on that trailer is already too close.
 * ponytail: a later reschedule resets the gap to the normal buffer; set it again after moving.
 */
export async function setExtraGap(db: Db, raw: z.input<typeof extraGapInput>) {
  const v = extraGapInput.parse(raw);
  return db.transaction(async (tx) => {
    const booking = await lockOpen(tx, v.bookingId);
    const held = await tx
      .select()
      .from(reservations)
      .where(
        and(eq(reservations.bookingId, booking.id), inArray(reservations.status, [...ACTIVE])),
      );
    if (!held.length) throw new Error("This booking has no time on the calendar");
    const end = new Date(booking.eventEnd.getTime() + v.minutes * MIN);
    const { resById } = await lockAndCheck(
      tx,
      [...new Set(held.map((r) => r.resourceId))].sort(),
      held.map((r) => ({ resourceId: r.resourceId, qty: r.qty, start: r.blockedFrom, end })),
      booking.id,
    );
    for (const r of held)
      await tx
        .update(reservations)
        .set({
          blockedTo: new Date(end.getTime() + resById.get(r.resourceId)!.bufferMinutes * MIN),
        })
        .where(eq(reservations.id, r.id));
  });
}

export const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Payment ledger: every payment with its booking, customer, rental items and partners.
 * ponytail: newest 500, filtered in the browser; page on the server when it grows past that.
 */
export async function paymentLedger(db: Db, limit = 500) {
  const rows = await db
    .select({ payment: payments, booking: bookings, customer: customers })
    .from(payments)
    .innerJoin(bookings, eq(payments.bookingId, bookings.id))
    .innerJoin(customers, eq(bookings.customerId, customers.id))
    .orderBy(desc(payments.createdAt))
    .limit(limit);
  const ids = [...new Set(rows.map((r) => r.booking.id))];
  const items = ids.length
    ? await db
        .select({
          bookingId: bookingItems.bookingId,
          listingId: listings.id,
          slug: listings.slug,
          name: listings.name,
          vendorId: vendors.id,
          vendorName: vendors.name,
          lineTotal: bookingItems.lineTotal,
          commissionAmount: bookingItems.commissionAmount,
        })
        .from(bookingItems)
        .innerJoin(listings, eq(bookingItems.listingId, listings.id))
        .innerJoin(vendors, eq(listings.vendorId, vendors.id))
        .where(inArray(bookingItems.bookingId, ids))
    : [];
  const by = await db.select({ id: users.id, email: users.email }).from(users);
  return rows.map(({ payment: p, booking: b, customer: c }) => ({
    id: p.id,
    at: p.createdAt.toISOString(),
    amount: p.amount,
    method: p.method,
    reference: p.reference,
    recordedBy: by.find((u) => u.id === p.recordedBy)?.email ?? null,
    booking: {
      id: b.id,
      status: b.status,
      eventStart: b.eventStart.toISOString(),
      total: b.total,
      amountPaid: b.amountPaid,
      tax: b.tax,
      couponCode: b.couponCode,
      paymentPlan: b.paymentPlan,
    },
    customer: { id: c.id, name: c.name, email: c.email, phone: c.phone },
    items: items.filter((i) => i.bookingId === b.id).map(({ bookingId: _, ...i }) => i),
  }));
}

/** §16: booking counts/revenue by utm_source + utm_campaign, for the admin sources report. */
export async function bookingsBySource(db: Db) {
  const rows = await db
    .select({
      source: sql<string>`coalesce(${bookings.source}->>'utm_source', 'direct')`,
      campaign: sql<string | null>`${bookings.source}->>'utm_campaign'`,
      count: sql<number>`count(*)`,
      revenue: sql<number>`coalesce(sum(${bookings.total}), 0)`,
    })
    .from(bookings)
    .where(ne(bookings.status, "cancelled"))
    .groupBy(sql`1, 2`);
  return rows.map((r) => ({ ...r, count: Number(r.count), revenue: Number(r.revenue) }));
}

/** Price-by-duration: the supplier ladder (GRI import) and/or staff-set lengths, if any. */
export const ladderOf = (l: { details: Record<string, unknown> }): PriceLadder | null => {
  const ladder = (l.details["ladder"] as PriceLadder | undefined) ?? null;
  const durations = l.details["durations"] as PriceLadder["durations"];
  return durations?.length ? { hourPrices: [], dayPrice: null, ...ladder, durations } : ladder;
};

/** Staff-set daily window ("HH:MM"), e.g. { open: "10:00", close: "22:00" }; "00:00" close = midnight. */
export const hoursOf = (l: { details: Record<string, unknown> }) =>
  (l.details["hours"] as { open: string; close: string } | undefined) ?? null;
