// @vitest-environment node
// Runs createHold against the real migrations on in-process Postgres (PGlite).
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import {
  approvalQueue,
  approveBooking,
  BookingConflict,
  cancelBooking,
  createHold,
  decideItem,
  markBookingPaid,
  quoteDelivery,
  refundAndCancel,
  rescheduleBooking,
  setExtraGap,
  suggestAlternatives,
  type HoldInput,
} from "./booking.server";
import {
  bookingItems,
  bookings,
  categories,
  commissionRules,
  dispatchProfiles,
  listingComponents,
  listings,
  messages,
  refunds,
  reservations,
  resources,
  vendors,
} from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const now = new Date(Date.UTC(2026, 10, 1, 12));
const at = (h: number) => new Date(Date.UTC(2026, 10, 7, h));
const deps = { now, kmFrom: async () => 40 };
const hrs = (h: number) => new Date(now.getTime() + h * 3_600_000);
const order = (lines: HoldInput["lines"], start = 14, end = 17): HoldInput => ({
  customer: { name: "Ana", email: "ana@example.com" },
  start: at(start),
  end: at(end),
  address: "1 Main St",
  city: "Kitchener",
  lines,
});

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values([
    { id: "gze", name: "Game Zone Events", ownInventory: true },
    { id: "gri", name: "Grand River Inflatables" },
  ]);
  await db.insert(categories).values([
    { id: "gaming-trucks", name: "Gaming Trucks" },
    { id: "bouncers", name: "Bouncers" },
  ]);
  await db.insert(dispatchProfiles).values({
    id: "gze-base",
    vendorId: "gze",
    name: "Yard",
    baseAddress: "Yard",
    includedKm: 30,
    perKm: 1,
    trips: 2,
  });
  await db.insert(resources).values([
    { id: "trailer-1", vendorId: "gze", name: "Trailer 1", dispatchProfileId: "gze-base" },
    { id: "trailer-2", vendorId: "gze", name: "Trailer 2", dispatchProfileId: "gze-base" },
    // One driver only: the second trailer can't go out at the same time.
    { id: "drivers", vendorId: "gze", name: "Drivers", quantity: 1 },
  ]);
  const listing = (id: string, extra: Partial<typeof listings.$inferInsert> = {}) => ({
    id,
    slug: id,
    vendorId: "gze",
    categoryId: "gaming-trucks",
    kind: "rental" as const,
    status: "published" as const,
    bookingMode: "instant" as const,
    name: id,
    price: 100,
    unit: "hour",
    ...extra,
  });
  await db.insert(listings).values([
    listing("t1"),
    listing("t2"),
    listing("castle", {
      vendorId: "gri",
      categoryId: "bouncers",
      bookingMode: "request",
      price: 200,
      unit: "event",
    }),
    // Priced like a GRI import: by duration, with day and extra-day rates.
    listing("slide", {
      vendorId: "gri",
      categoryId: "bouncers",
      bookingMode: "request",
      price: 300,
      unit: "event",
      details: {
        ladder: { hourPrices: [300, 300, 300, 300, 350], dayPrice: 500, extraDayPrice: 400 },
      },
    }),
  ]);
  await db.insert(listingComponents).values([
    { listingId: "t1", resourceId: "trailer-1" },
    { listingId: "t1", resourceId: "drivers" },
    { listingId: "t2", resourceId: "trailer-2" },
    { listingId: "t2", resourceId: "drivers" },
  ]);
  await db.insert(commissionRules).values({ rate: 0.2 });
}, 60_000);

describe("quoteDelivery", () => {
  it("quotes what the booking will actually charge for that address", async () => {
    const q = await quoteDelivery(
      db,
      { listingIds: ["t1"], address: "1 Main St", city: "Kitchener" },
      deps.kmFrom,
    );
    expect(q).toEqual({ delivery: 20, km: 40 });
  });
});

describe("createHold", () => {
  it("prices server-side and holds trailer + driver with the trailing buffer", async () => {
    const [{ booking, items }] = await createHold(db, order([{ listingId: "t1", qty: 1 }]), deps);
    // 3h x $100 + (40-30) km x $1 x 2 trips = 300 + 20, HST 13%
    expect(booking).toMatchObject({
      status: "held",
      subtotal: 300,
      delivery: 20,
      tax: 41.6,
      total: 361.6,
    });
    expect(items[0]).toMatchObject({
      approval: "confirmed",
      commissionRate: 0,
      commissionAmount: 0,
    });
    const held = await db.select().from(reservations).where(eq(reservations.bookingId, booking.id));
    expect(held.map((r) => [r.resourceId, r.blockedTo.getTime()]).sort()).toEqual([
      ["drivers", at(18).getTime()],
      ["trailer-1", at(18).getTime()],
    ]);
  });

  it("rejects the same trailer, and another trailer when no driver is free", async () => {
    await expect(createHold(db, order([{ listingId: "t1", qty: 1 }]), deps)).rejects.toThrow(
      BookingConflict,
    );
    await expect(createHold(db, order([{ listingId: "t2", qty: 1 }]), deps)).rejects.toMatchObject({
      resourceIds: ["drivers"],
    });
  });

  it("respects the buffer: 30 min after the first event is too soon, 60 is fine", async () => {
    const late = (s: number) => ({
      ...order([{ listingId: "t2", qty: 1 }]),
      start: new Date(at(17).getTime() + s * 60_000),
      end: at(21),
    });
    await expect(createHold(db, late(30), deps)).rejects.toThrow(BookingConflict);
    await createHold(db, late(60), deps);
  });

  it("two customers racing the same trailer: FOR UPDATE serializes them, exactly one wins", async () => {
    const race = () => createHold(db, order([{ listingId: "t2", qty: 1 }], 2, 5), deps);
    const results = await Promise.allSettled([race(), race()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(BookingConflict);
  });

  it("expired holds release their slot", async () => {
    const later = { ...deps, now: new Date(now.getTime() + 20 * 60_000) };
    const [{ booking }] = await createHold(db, order([{ listingId: "t1", qty: 1 }]), later);
    expect(booking.status).toBe("held");
  });

  it("without card payment: waits 24h for the team's payment link and still blocks the slot", async () => {
    const t1 = [{ listingId: "t1", qty: 1 }];
    const [{ booking }] = await createHold(db, order(t1, 300, 303), { ...deps, payNow: false });
    expect(booking.status).toBe("awaiting_payment");
    expect(booking.holdExpiresAt).toEqual(hrs(24));
    const queued = await db.select().from(messages).where(eq(messages.bookingId, booking.id));
    expect(queued.map((m) => m.kind).sort()).toEqual(["payment_link_needed", "request_received"]);
    // Staff see it in the payment-link queue, not the partner-approval one.
    const ids = async (s?: "awaiting_payment") =>
      (await approvalQueue(db, s, now)).map((q) => q.booking.id);
    expect(await ids("awaiting_payment")).toContain(booking.id);
    expect(await ids()).not.toContain(booking.id);
    // An hour later (past the 15-min checkout hold) the slot is still taken.
    await expect(createHold(db, order(t1, 300, 303), { ...deps, now: hrs(1) })).rejects.toThrow(
      BookingConflict,
    );
  });

  it("partner items are pending, take commission, and reserve nothing", async () => {
    const [{ booking, items }] = await createHold(
      db,
      order([{ listingId: "castle", qty: 1 }], 9, 12),
      deps,
    );
    expect(booking).toMatchObject({
      status: "pending_approval",
      holdExpiresAt: hrs(24),
      delivery: 0,
    });
    expect(items[0]).toMatchObject({
      approval: "pending",
      commissionRate: 0.2,
      commissionAmount: 40,
    });
    expect(
      await db.select().from(reservations).where(eq(reservations.bookingId, booking.id)),
    ).toEqual([]);
  });

  it("prices a supplier ladder by duration and takes multi-day partner rentals", async () => {
    const priced = async (start: number, end: number) =>
      (await createHold(db, order([{ listingId: "slide", qty: 1 }], start, end), deps))[0].items[0]!
        .lineTotal;
    expect(await priced(9, 12)).toBe(300);
    expect(await priced(9, 14)).toBe(350);
    expect(await priced(9, 9 + 48)).toBe(900); // 2 days: 500 + 400
  });

  it("refuses our own trailers overnight or for several days", async () => {
    await expect(
      createHold(db, order([{ listingId: "t1", qty: 1 }], 9, 9 + 24), deps),
    ).rejects.toThrow(/overnight/);
  });

  it("rejects short notice, unknown listings and backwards times", async () => {
    const soon = { ...deps, now: new Date(at(0).getTime()) };
    await expect(
      createHold(db, order([{ listingId: "t1", qty: 1 }], 20, 22), soon),
    ).rejects.toThrow(/notice/);
    await expect(createHold(db, order([{ listingId: "nope", qty: 1 }]), deps)).rejects.toThrow(
      /Not bookable/,
    );
    await expect(
      createHold(db, order([{ listingId: "t1", qty: 1 }], 17, 14), deps),
    ).rejects.toThrow();
  });
});

describe("request availability (mixed carts)", () => {
  const mixed = [
    { listingId: "t1", qty: 1 },
    { listingId: "castle", qty: 1 },
  ];
  const castleOf = (items: { listingId: string; id?: string }[]) =>
    items.find((i) => i.listingId === "castle")!;
  const itemsOf = async (bookingId: string) =>
    db.select().from(bookingItems).where(eq(bookingItems.bookingId, bookingId));

  it("together: one request; approval with partner delivery moves it to awaiting payment", async () => {
    const res = await createHold(db, order(mixed, 38, 41), deps);
    expect(res).toHaveLength(1);
    const { booking } = res[0]!;
    expect(booking).toMatchObject({ status: "pending_approval", holdExpiresAt: hrs(24) });
    // Our trailer is held while the partner answers.
    expect(
      await db.select().from(reservations).where(eq(reservations.bookingId, booking.id)),
    ).toHaveLength(2);

    const castle = castleOf(await itemsOf(booking.id));
    const later = { now: hrs(2) };
    const done = await decideItem(
      db,
      { itemId: castle.id!, approve: true, deliveryFee: 15 },
      later,
    );
    // 300 + 200 subtotal, 20 + 15 delivery, 13% HST
    expect(done.booking).toMatchObject({
      status: "awaiting_payment",
      subtotal: 500,
      delivery: 35,
      tax: 69.55,
      total: 604.55,
      holdExpiresAt: hrs(26),
    });
    await expect(decideItem(db, { itemId: castle.id!, approve: true }, later)).rejects.toThrow(
      /already decided/,
    );
  });

  it("together: a declined partner item drops out of the total", async () => {
    const [{ booking }] = await createHold(db, order(mixed, 86, 89), deps);
    const castle = castleOf(await itemsOf(booking.id));
    const done = await decideItem(db, { itemId: castle.id!, approve: false }, deps);
    expect(done.booking).toMatchObject({ status: "awaiting_payment", total: 361.6 });
  });

  it("split: trailer booked now, partner request separate; declining it cancels only that", async () => {
    const res = await createHold(db, { ...order(mixed, 62, 65), mode: "split" }, deps);
    expect(res.map((r) => r.booking.status)).toEqual(["held", "pending_approval"]);
    const request = res[1]!;
    const done = await decideItem(
      db,
      { itemId: castleOf(await itemsOf(request.booking.id)).id!, approve: false },
      deps,
    );
    expect(done.booking.status).toBe("cancelled");
  });

  it("an unanswered request expires and frees the trailer", async () => {
    await createHold(db, order(mixed, 110, 113), deps);
    await expect(
      createHold(db, order([{ listingId: "t1", qty: 1 }], 110, 113), deps),
    ).rejects.toThrow(BookingConflict);
    const [{ booking }] = await createHold(db, order([{ listingId: "t1", qty: 1 }], 110, 113), {
      ...deps,
      now: hrs(25),
    });
    expect(booking.status).toBe("held");
  });
});

describe("travel between events (§10)", () => {
  // 60 min drive -> 30 teardown + 69 (15% contingency) + 30 setup = 129 min needed.
  const drive = { ...deps, driveMinutes: async () => 60 };
  const t1 = [{ listingId: "t1", qty: 1 }];

  it("checks the trailer's previous and next events, not just the buffer", async () => {
    await createHold(db, order(t1, 362, 365), drive);
    // 60 min gap passes the buffer but not the drive.
    await expect(createHold(db, order(t1, 366, 368), drive)).rejects.toThrow("previous event");
    await expect(createHold(db, order(t1, 358, 360), drive)).rejects.toThrow("next event");
    // 180 min gap fits; without a drive-time lookup only the buffer applies.
    await createHold(db, order(t1, 368, 370), drive);
    await createHold(db, order(t1, 358, 360), deps);
  });

  it("a far address needs the long-trip minimum length; staff can override", async () => {
    // Fixture travel at 40 km = $20, so a $20 threshold makes this a long trip.
    await db.update(dispatchProfiles).set({ longTripFee: 20, longTripMinHours: 3 });
    try {
      await expect(createHold(db, order(t1, 700, 702), deps)).rejects.toThrow("at least 3 hours");
      await createHold(db, order(t1, 700, 703), deps);
      await createHold(db, order(t1, 710, 712), { ...deps, staff: true });
    } finally {
      await db.update(dispatchProfiles).set({ longTripFee: null, longTripMinHours: null });
    }
  });

  it("long deliveries wait for a staff route check, still holding the trailer", async () => {
    const far = { ...deps, kmFrom: async () => 60 };
    const mixed = [...t1, { listingId: "castle", qty: 1 }];
    await db.update(dispatchProfiles).set({ reviewOverKm: 50 });
    try {
      // Within the limit: books as usual.
      const [near] = await createHold(db, order(t1, 600, 602), deps);
      expect(near.booking.status).toBe("held");

      const [{ booking, items }] = await createHold(db, order(mixed, 610, 612), far);
      expect(booking.status).toBe("pending_approval");
      expect(items.map((i) => i.approval)).toEqual(["pending", "pending"]);
      const kinds = (
        await db.select().from(messages).where(eq(messages.bookingId, booking.id))
      ).map((m) => m.kind);
      expect(kinds).toEqual(expect.arrayContaining(["route_review", "partner_request"]));
      const queued = (await approvalQueue(db, "pending_approval", now)).find(
        (q) => q.booking.id === booking.id,
      )!;
      expect(queued.items.map((i) => i.route)).toEqual([true, false]);
      await expect(createHold(db, order(t1, 610, 612), deps)).rejects.toThrow(BookingConflict);

      // "Can't deliver" frees the trailer; the confirmed partner item can still go ahead.
      const [truck, castle] = queued.items;
      await decideItem(db, { itemId: castle!.id, approve: true }, deps);
      const done = await decideItem(db, { itemId: truck!.id, approve: false }, deps);
      expect(done.booking).toMatchObject({ status: "awaiting_payment", subtotal: 200 });
      await createHold(db, order(t1, 610, 612), deps);

      // Split mode: the trailer booking itself waits for the check, with its slot held.
      const split = await createHold(db, { ...order(mixed, 620, 622), mode: "split" }, far);
      expect(split.map((r) => r.booking.status)).toEqual(["pending_approval", "pending_approval"]);
      expect(
        await db
          .select()
          .from(reservations)
          .where(eq(reservations.bookingId, split[0]!.booking.id)),
      ).toHaveLength(2);
    } finally {
      await db.update(dispatchProfiles).set({ reviewOverKm: null });
    }
  });
});

describe("alternatives when a trailer is taken (§10)", () => {
  const t1 = [{ listingId: "t1", qty: 1 }];

  it("offers nearby free times, nearest first, and another trailer at the asked time", async () => {
    // Day 20: t1 busy 14-17 (+60 min buffer). The shared driver blocks t2 too.
    await createHold(db, order(t1, 470, 473), deps);
    const times = await suggestAlternatives(db, order(t1, 471, 474), deps);
    // Every shift up to 3h clashes with the event or a buffer, except starting at its buffer's end.
    expect(times.map((a) => a.start.getTime())).toEqual([at(474).getTime()]);
    expect(times[0]).toMatchObject({ delivery: 20, total: 361.6 });
    // Nothing was written by the dry runs.
    expect(
      await db
        .select()
        .from(bookings)
        .where(eq(bookings.eventStart, at(474))),
    ).toEqual([]);

    // Trailer 1 blocked by hand (no driver used) -> trailer 2 can go at the asked time.
    await db.insert(reservations).values({
      resourceId: "trailer-1",
      qty: 1,
      blockedFrom: at(500),
      blockedTo: at(520),
      exclusive: true,
      status: "blocked",
    });
    const alts = await suggestAlternatives(db, order(t1, 505, 508), deps);
    expect(alts).toEqual([
      expect.objectContaining({
        start: at(505),
        swap: { from: "t1", to: "t2", name: "t2" },
        total: 361.6,
      }),
    ]);
  });
});

describe("payments taken by hand (before Stripe)", () => {
  const t1 = [{ listingId: "t1", qty: 1 }];
  const pay = (bookingId: string, amount: number, reference: string, h = 1) =>
    markBookingPaid(db, { bookingId, amount, reference }, { now: hrs(h) });

  it("a deposit confirms the booking for good; the balance can follow; no overpaying", async () => {
    const [{ booking }] = await createHold(db, order(t1, 400, 403), { ...deps, payNow: false });
    expect(booking.total).toBe(361.6); // 3h x $100 + $20 delivery, 13% HST
    await expect(pay(booking.id, 400, "ET-0")).rejects.toThrow(/balance due/);

    // V1 master: money landing takes the slot but waits for staff sign-off.
    expect(await pay(booking.id, 100, "ET-1")).toMatchObject({
      status: "pending_approval",
      amountPaid: 100,
      holdExpiresAt: null,
    });
    expect((await pay(booking.id, 100, "ET-1")).amountPaid).toBe(100); // same reference = once
    const held = await db.select().from(reservations).where(eq(reservations.bookingId, booking.id));
    expect(held.every((r) => r.status === "confirmed")).toBe(true);
    // Two days later, long past the 24h payment hold, the slot is still taken.
    await expect(createHold(db, order(t1, 400, 403), { ...deps, now: hrs(48) })).rejects.toThrow(
      BookingConflict,
    );
    // Receipt now, confirmation only after approval: two separate messages.
    const kinds = async () =>
      Object.fromEntries(
        (await db.select().from(messages).where(eq(messages.bookingId, booking.id))).map((m) => [
          m.kind,
          m.status,
        ]),
      );
    expect(await kinds()).toMatchObject({
      payment_link_needed: "cancelled",
      payment_receipt: "scheduled",
    });
    expect(await kinds()).not.toHaveProperty("booking_confirmed");
    expect(await approveBooking(db, booking.id, { now: hrs(2) })).toMatchObject({
      status: "confirmed",
    });
    expect(await kinds()).toMatchObject({ booking_confirmed: "scheduled" });
    await expect(approveBooking(db, booking.id)).rejects.toThrow(/nothing to approve/);
    // Staff find it in the upcoming-confirmed list (to record the balance) until it's over.
    const upcoming = async (t: Date) =>
      (await approvalQueue(db, "confirmed", t)).map((q) => q.booking.id);
    expect(await upcoming(hrs(48))).toContain(booking.id);
    expect(await upcoming(at(404))).not.toContain(booking.id);

    expect((await pay(booking.id, 261.6, "ET-2")).amountPaid).toBe(361.6);
    await expect(pay(booking.id, 1, "ET-3")).rejects.toThrow(/balance due/);
  });

  it("refuses bookings that aren't ready for payment or have lapsed", async () => {
    const mixed = [...t1, { listingId: "castle", qty: 1 }];
    const [{ booking: pending }] = await createHold(db, order(mixed, 420, 423), deps);
    await expect(pay(pending.id, 50, "ET-4")).rejects.toThrow(/pending approval/);
    const [{ booking: late }] = await createHold(db, order(t1, 440, 443), {
      ...deps,
      payNow: false,
    });
    await expect(pay(late.id, 50, "ET-5", 25)).rejects.toThrow(/cancelled/);
  });
});

describe("cancellation and rescheduling", () => {
  const t1 = [{ listingId: "t1", qty: 1 }];
  const markPaid = (id: string) =>
    db.update(bookings).set({ amountPaid: 50 }).where(eq(bookings.id, id));

  it("cancelling frees the slot; a cancelled booking can't be cancelled again", async () => {
    const [{ booking }] = await createHold(db, order(t1, 134, 137), deps);
    await expect(createHold(db, order(t1, 134, 137), deps)).rejects.toThrow(BookingConflict);
    expect((await cancelBooking(db, booking.id, deps)).status).toBe("cancelled");
    await createHold(db, order(t1, 134, 137), deps);
    await expect(cancelBooking(db, booking.id, deps)).rejects.toThrow(/cancelled/);
  });

  it("paid bookings are refused until Stripe refunds exist", async () => {
    const [{ booking }] = await createHold(db, order(t1, 146, 149), deps);
    await markPaid(booking.id);
    await expect(cancelBooking(db, booking.id, deps)).rejects.toThrow(/Stripe/);
    await expect(
      rescheduleBooking(db, { bookingId: booking.id, start: at(146), end: at(150) }, deps),
    ).rejects.toThrow(/Stripe/);
  });

  it("refund & cancel: Stripe first with a stable key, rest recorded, slot freed", async () => {
    const [{ booking }] = await createHold(db, order(t1, 950, 953), deps);
    await db
      .update(bookings)
      .set({ status: "awaiting_payment" })
      .where(eq(bookings.id, booking.id));
    await markBookingPaid(db, { bookingId: booking.id, amount: 100, reference: "etr-1" }, deps);
    await markBookingPaid(
      db,
      { bookingId: booking.id, amount: 50, reference: "pi_abc" },
      { ...deps, method: "stripe" },
    );
    const calls: string[] = [];
    const refundStripe = async (ref: string, cents: number, key: string) => {
      calls.push(`${ref}:${cents}:${key.startsWith("refund-")}`);
      return `re_${cents}`;
    };
    await expect(
      refundAndCancel(db, { bookingId: booking.id, amount: 151, reason: "rain" }, deps),
    ).rejects.toThrow(/more than was paid/);
    const done = await refundAndCancel(
      db,
      { bookingId: booking.id, amount: 120, reason: "rain" },
      { ...deps, refundStripe },
    );
    expect(done.status).toBe("cancelled");
    expect(calls).toEqual(["pi_abc:5000:true"]);
    const rows = await db.select().from(refunds).where(eq(refunds.bookingId, booking.id));
    expect(rows.map((r) => [r.amount, r.stripeRefundId]).sort()).toEqual([
      [50, "re_5000"],
      [70, null],
    ]);
    await createHold(db, order(t1, 950, 953), deps); // time is free again
  });

  it("moves to a free time (even overlapping its own), reprices hours, moves the buffer", async () => {
    const [{ booking }] = await createHold(db, order(t1, 158, 161), deps);
    // Trailer 2 takes the only driver at 182-185.
    await createHold(db, order([{ listingId: "t2", qty: 1 }], 182, 185), deps);
    await expect(
      rescheduleBooking(db, { bookingId: booking.id, start: at(182), end: at(185) }, deps),
    ).rejects.toMatchObject({ resourceIds: ["drivers"] });

    const moved = await rescheduleBooking(
      db,
      { bookingId: booking.id, start: at(159), end: at(163) },
      deps,
    );
    // 4h x $100 + same $20 delivery, 13% HST
    expect(moved.booking).toMatchObject({ subtotal: 400, delivery: 20, total: 474.6 });
    const held = await db.select().from(reservations).where(eq(reservations.bookingId, booking.id));
    expect(held.map((r) => [r.blockedFrom.getTime(), r.blockedTo.getTime()])).toEqual([
      [at(159).getTime(), at(164).getTime()],
      [at(159).getTime(), at(164).getTime()],
    ]);
    // 154-158 (+1h buffer) would have hit the old 158 start; now it fits before 159.
    await createHold(db, order(t1, 154, 158), deps);
  });

  it("extra gap after one booking keeps the trailer free longer, refused if it hits the next", async () => {
    const [{ booking }] = await createHold(db, order(t1, 900, 903), deps);
    await setExtraGap(db, { bookingId: booking.id, minutes: 120 });
    // 903 + 2h gap + 1h buffer = 906.
    await expect(createHold(db, order(t1, 905, 907), deps)).rejects.toThrow(BookingConflict);
    await createHold(db, order(t1, 906, 908), deps);
    await expect(setExtraGap(db, { bookingId: booking.id, minutes: 180 })).rejects.toThrow(
      BookingConflict,
    );
    expect(
      (await db.select().from(bookings).where(eq(bookings.id, booking.id)))[0]!.eventEnd,
    ).toEqual(at(903));
  });

  it("refuses partner items and short notice", async () => {
    const mixed = [...t1, { listingId: "castle", qty: 1 }];
    const [{ booking }] = await createHold(db, order(mixed, 206, 209), deps);
    await expect(
      rescheduleBooking(db, { bookingId: booking.id, start: at(230), end: at(233) }, deps),
    ).rejects.toThrow(/re-confirmed/);
    const [solo] = await createHold(db, order(t1, 254, 257), deps);
    await expect(
      rescheduleBooking(db, { bookingId: solo.booking.id, start: hrs(2), end: hrs(5) }, deps),
    ).rejects.toThrow(/notice/);
  });
});
