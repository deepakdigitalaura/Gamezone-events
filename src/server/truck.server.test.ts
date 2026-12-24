// @vitest-environment node
// Trailer checkout v2 on the real migrations + seed (PGlite): slots, holds, coupons, blocks.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { torontoTime } from "@/lib/utils";
import {
  BookingConflict,
  BookingRefused,
  cancelHold,
  confirmHold,
  createHold,
  PriceRefused,
  retermsHold,
  round,
  type HoldInput,
} from "./booking.server";
import * as s from "./db/schema";
import { TRUCK_SETTINGS, seed } from "./db/seed";
import { ENQUIRY_ACK, render } from "./email.server";
import { CHECKOUT_DEFAULTS } from "@/lib/truck-pricing";
import {
  addonsTaken,
  blockTime,
  listCoupons,
  saveCoupon,
  saveContactLead,
  saveAddonRules,
  saveCheckout,
  saveGroupLead,
  saveLead,
  setLeadStage,
  setLeadSupplier,
  updateLead,
  saveTruckDetails,
  saveTruckSettings,
  setBuffer,
  slotAvailability,
  truckCatalog,
  unblockTime,
} from "./truck.server";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const now = new Date("2026-11-01T12:00:00Z");
const DAY = "2026-11-07";
const deps = { now, kmFrom: async () => 10, payNow: false };
const order = (
  listingId: string,
  time: string,
  extra: Partial<HoldInput> = {},
  date = DAY,
): HoldInput => {
  const start = torontoTime(date, time);
  return {
    customer: { name: "Ana", email: "ana@example.com" },
    start,
    end: new Date(start.getTime() + 60_000),
    address: "1 Main St",
    city: "Mississauga",
    lines: [{ listingId, qty: 1 }],
    stage: "hold",
    ...extra,
  };
};
const hold = (...a: Parameters<typeof order>) => createHold(db, order(...a), deps);
const slots = (listingId: string, date = DAY, staff = false, at = now) =>
  slotAvailability(db, { date, listingId, staff }, at);
const taken = async (listingId: string, date = DAY) =>
  (await slots(listingId, date)).filter((x) => !x.free).map((x) => x.time);

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await seed(db);
}, 60_000);

// Each test starts from an empty calendar.
beforeEach(async () => {
  await db.update(s.reservations).set({ status: "released" });
  await db.update(s.bookings).set({ status: "cancelled" });
  await db
    .insert(s.settings)
    .values({ key: "truck", value: TRUCK_SETTINGS })
    .onConflictDoUpdate({ target: s.settings.key, set: { value: TRUCK_SETTINGS } });
});

describe("slots", () => {
  it("a free day: every configured start time is free, end from the package", async () => {
    const all = await slots("truck-pkg-2h");
    expect(all.map((x) => x.time)).toEqual(TRUCK_SETTINGS.startSlots);
    expect(all.every((x) => x.free)).toBe(true);
    expect(all.find((x) => x.time === "13:30")!.end).toBe("15:30");
  });

  it("pool of 2: one booking leaves the slot free, two take it plus the buffer neighbours", async () => {
    await hold("truck-pkg-2h", "13:30");
    expect(await taken("truck-pkg-2h")).toEqual([]);
    await hold("truck-pkg-2h", "13:30");
    // 11:00-13:00 runs into 13:30's 60-min buffer; 10:30-12:30 and 16:30 are back-to-back.
    expect(await taken("truck-pkg-2h")).toEqual(["11:00", "13:30", "14:00"]);
    await expect(hold("truck-pkg-2h", "14:00")).rejects.toBeInstanceOf(BookingConflict);
  });

  it("§10: a start the trailer can't drive to in time is offered as unreachable", async () => {
    // Both trailers are out 13:30-15:30 somewhere two hours' drive away.
    await hold("truck-pkg-2h", "13:30");
    await hold("truck-pkg-2h", "13:30");
    const drive = async () => 120;
    const withRoute = () =>
      slotAvailability(
        db,
        { date: DAY, listingId: "truck-pkg-2h", staff: false, address: "9 Far Rd, Ottawa" },
        now,
        { driveMinutes: drive },
      );
    const at = async (time: string) => (await withRoute()).find((x) => x.time === time)!;
    // 16:30 is free on the calendar (buffer has passed) but 2 h of driving plus setup
    // and teardown does not fit into the hour after the previous event.
    expect((await slots("truck-pkg-2h")).find((x) => x.time === "16:30")!.free).toBe(true);
    expect(await at("16:30")).toMatchObject({ free: false, reason: "route" });
    // A start far enough after the previous event stays bookable.
    expect((await at("19:30")).free).toBe(true);
    // Without an address nothing is ruled out, and Maps failing never empties the day.
    expect((await slots("truck-pkg-2h")).find((x) => x.time === "16:30")!.free).toBe(true);
    const broken = await slotAvailability(
      db,
      { date: DAY, listingId: "truck-pkg-2h", staff: false, address: "9 Far Rd, Ottawa" },
      now,
      {
        driveMinutes: () => Promise.reject(new Error("maps down")),
      },
    );
    expect(broken.find((x) => x.time === "16:30")!.free).toBe(true);
  });

  it("§10: only the trailer actually assigned is route-checked; the free one still books", async () => {
    // One trailer is out 13:30-15:30 two hours' drive away; the other is free all day.
    await hold("truck-pkg-2h", "13:30");
    const far = { ...deps, driveMinutes: async () => 120 };
    const [b] = await createHold(db, order("truck-pkg-2h", "16:30"), far);
    expect(b.booking.status).toBe("held");
    // With both trailers out, the same start is refused for the route, as before.
    await hold("truck-pkg-2h", "13:30", {}, "2026-11-08");
    await hold("truck-pkg-2h", "13:30", {}, "2026-11-08");
    await expect(
      createHold(db, order("truck-pkg-2h", "16:30", {}, "2026-11-08"), far),
    ).rejects.toThrow(/previous event/);
  });

  it("1.5 h fits before a 19:30 booking, 3 h does not", async () => {
    await hold("truck-pkg-2h", "19:30");
    await hold("truck-pkg-2h", "19:30");
    expect(await taken("truck-pkg-1-5h")).not.toContain("16:30");
    expect(await taken("truck-pkg-3h")).toContain("16:30");
  });

  it("opening hours: a 30-min grid fitted to the package; length + buffer hide the neighbours", async () => {
    const hours = { open: "10:00", close: "22:00", step: 30 };
    await saveTruckSettings(db, { ...TRUCK_SETTINGS, hours }, now);
    const grid = (await slots("truck-pkg-2h")).map((x) => x.time);
    expect(grid[0]).toBe("10:00");
    expect(grid.at(-1)).toBe("20:00"); // 2 h must end by 22:00
    expect((await slots("truck-pkg-1-5h")).map((x) => x.time).at(-1)).toBe("20:30");
    // Both trailers 13:00-14:30, 60-min buffer: free again from 15:30, not 15:00.
    await hold("truck-pkg-1-5h", "13:00");
    await hold("truck-pkg-1-5h", "13:00");
    const t = await taken("truck-pkg-1-5h");
    expect(t).toEqual([
      "11:00",
      "11:30",
      "12:00",
      "12:30",
      "13:00",
      "13:30",
      "14:00",
      "14:30",
      "15:00",
    ]);
    await expect(hold("truck-pkg-1-5h", "15:00")).rejects.toBeInstanceOf(BookingConflict);
    expect(await hold("truck-pkg-1-5h", "15:30")).toHaveLength(1);
    await expect(hold("truck-pkg-2h", "21:00")).rejects.toBeInstanceOf(BookingRefused);
    // 12 AM close = midnight: a 2 h party can start at 22:00.
    await saveTruckSettings(db, { ...TRUCK_SETTINGS, hours: { ...hours, close: "00:00" } }, now);
    expect((await slots("truck-pkg-2h")).map((x) => x.time).at(-1)).toBe("22:00");
  });

  it("an extra slot shows only on its date", async () => {
    await saveTruckSettings(
      db,
      { ...TRUCK_SETTINGS, extraSlots: { [DAY]: ["15:00"], "2026-10-01": ["09:00"] } },
      now,
    );
    expect((await slots("truck-pkg-2h")).map((x) => x.time)).toContain("15:00");
    expect((await slots("truck-pkg-2h", "2026-11-08")).map((x) => x.time)).not.toContain("15:00");
    // Past dates are dropped on save.
    const [row] = await db.select().from(s.settings).where(eq(s.settings.key, "truck"));
    expect(Object.keys((row!.value as typeof TRUCK_SETTINGS).extraSlots)).toEqual([DAY]);
    expect(await hold("truck-pkg-2h", "15:00")).toHaveLength(1);
  });

  it("a package with its own start times offers only those; others keep the daily ones", async () => {
    await saveTruckSettings(
      db,
      { ...TRUCK_SETTINGS, packageSlots: { "truck-pkg-2h": ["12:00"], "truck-pkg-3h": [] } },
      now,
    );
    expect((await slots("truck-pkg-2h")).map((x) => x.time)).toEqual(["12:00"]);
    expect((await slots("truck-pkg-3h")).map((x) => x.time)).toEqual(TRUCK_SETTINGS.startSlots);
    await expect(hold("truck-pkg-2h", "10:30")).rejects.toBeInstanceOf(BookingRefused);
    expect(await hold("truck-pkg-2h", "12:00")).toHaveLength(1);
  });

  it("minimum notice greys tomorrow morning for customers, not for staff", async () => {
    const evening = new Date("2026-11-01T20:00:00Z");
    const c = await slots("truck-pkg-2h", "2026-11-02", false, evening);
    expect(c.find((x) => x.time === "10:30")).toMatchObject({ free: false, reason: "notice" });
    expect(c.find((x) => x.time === "19:30")!.free).toBe(true);
    const st = await slots("truck-pkg-2h", "2026-11-02", true, evening);
    expect(st.find((x) => x.time === "10:30")!.free).toBe(true);
  });

  it("the admin-only package is hidden from customers", async () => {
    await expect(slots("truck-pkg-4h")).rejects.toBeInstanceOf(BookingRefused);
    expect((await truckCatalog(db, false)).packages.map((p) => p.id)).not.toContain("truck-pkg-4h");
    expect((await truckCatalog(db, true)).packages.map((p) => p.id)).toContain("truck-pkg-4h");
  });
});

describe("product slots (any non-trailer product)", () => {
  it("every 30 min inside its hours for the picked length; its inventory and buffer fill it", async () => {
    await db.insert(s.listings).values({
      id: "slot-bouncer",
      slug: "slot-bouncer",
      vendorId: "gze",
      categoryId: "inflatables",
      kind: "rental",
      status: "published",
      bookingMode: "instant",
      name: "Slot bouncer",
      price: 100,
      unit: "event",
      minNoticeHours: 0,
      details: { hours: { open: "10:00", close: "14:00" } },
    });
    await db.insert(s.resources).values({
      id: "item-slot-bouncer",
      vendorId: "gze",
      name: "Slot bouncer",
      bufferMinutes: 60,
    });
    await db
      .insert(s.listingComponents)
      .values({ listingId: "slot-bouncer", resourceId: "item-slot-bouncer" });
    const grid = () =>
      slotAvailability(
        db,
        { date: DAY, listingId: "slot-bouncer", staff: false, minutes: 120 },
        now,
      );
    expect((await grid()).map((x) => x.time)).toEqual([
      "10:00",
      "10:30",
      "11:00",
      "11:30",
      "12:00",
    ]);
    const at = (time: string, end: string) => ({
      ...order("slot-bouncer", time),
      end: torontoTime(DAY, end),
    });
    // Outside the product's hours is refused before anything is reserved.
    await expect(createHold(db, at("13:00", "15:00"), deps)).rejects.toThrow(/available/);
    // Its 1 unit is out 10:00-12:00, plus 60 min buffer: nothing else fits before 14:00.
    await createHold(db, at("10:00", "12:00"), deps);
    expect((await grid()).filter((x) => x.free)).toEqual([]);
  });
});

describe("truck holds", () => {
  it("2 h + GZE50, full payment: tax after the $50, 10-minute hold, no messages yet", async () => {
    const [{ booking }] = await hold("truck-pkg-2h", "13:30", { coupon: "gze50" });
    expect(booking).toMatchObject({
      status: "held",
      subtotal: 575,
      discount: 50,
      couponCode: "GZE50",
      couponDiscount: 50,
      tax: 74.75,
      total: 649.75,
      depositDue: 649.75,
    });
    expect(booking.holdExpiresAt!.getTime() - now.getTime()).toBe(10 * 60_000);
    const msgs = await db.select().from(s.messages).where(eq(s.messages.bookingId, booking.id));
    expect(msgs).toHaveLength(0);
  });

  it("deposit plan: 50% of the total now; GZE50 refused on deposit", async () => {
    const [{ booking }] = await hold("truck-pkg-1-5h", "13:30", { plan: "deposit" });
    expect(booking).toMatchObject({ total: 620.37, depositDue: 310.19, paymentPlan: "deposit" });
    await expect(
      hold("truck-pkg-1-5h", "13:30", { plan: "deposit", coupon: "GZE50" }),
    ).rejects.toThrow(/full payment only/);
  });

  it("Dec 23 (Ismail rules): no pair discount; 3 h includes one of VR/Soccer/Basketball; bundles", async () => {
    const both = ["addon-soccer-dart", "addon-basketball"];
    const [a] = await hold("truck-pkg-2h", "13:30", {
      lines: [
        { listingId: "truck-pkg-2h", qty: 1 },
        ...both.map((listingId) => ({ listingId, qty: 1 })),
      ],
    });
    expect(a.booking).toMatchObject({ subtotal: 575 + 298, discount: 0 });

    // 3 h: first pick free, a second eligible pick at $149.
    const [b] = await hold("truck-pkg-3h", "16:30", {
      upgrades: ["addon-vr", "addon-soccer-dart"],
    });
    expect(b.booking).toMatchObject({ subtotal: 699 + 149 });

    // Yard Games bundle: 3 x $49 -> $99.
    const yard = ["addon-cornhole", "addon-connect4", "addon-axe"];
    const [c] = await hold("truck-pkg-1-5h", "10:30", {
      lines: [
        { listingId: "truck-pkg-1-5h", qty: 1 },
        ...yard.map((listingId) => ({ listingId, qty: 1 })),
      ],
    });
    expect(c.booking.subtotal - c.booking.discount).toBe(499 + 99);
  });

  it("an inflatable already out at that time can't be booked twice", async () => {
    const bball = {
      lines: [
        { listingId: "truck-pkg-2h", qty: 1 },
        { listingId: "addon-basketball", qty: 1 },
      ],
    };
    await hold("truck-pkg-2h", "13:30", bball);
    const start = torontoTime(DAY, "13:30");
    expect(await addonsTaken(db, start, new Date(start.getTime() + 2 * 3_600_000))).toEqual([
      "addon-basketball",
    ]);
    await expect(hold("truck-pkg-2h", "14:00", bball)).rejects.toBeInstanceOf(BookingConflict);
  });

  it("the server sets the end time; an extra gaming hour adds 60 minutes, from 3 h only", async () => {
    const [a] = await hold("truck-pkg-2h", "10:30", { end: torontoTime(DAY, "22:00") });
    expect(a.booking.eventEnd).toEqual(torontoTime(DAY, "12:30"));
    const withHour = (pkg: string) => ({
      lines: [
        { listingId: pkg, qty: 1 },
        { listingId: "addon-players", qty: 1 },
      ],
    });
    await expect(hold("truck-pkg-2h", "16:30", withHour("truck-pkg-2h"))).rejects.toThrow(
      /3-hour package/,
    );
    const [b] = await hold("truck-pkg-3h", "16:30", withHour("truck-pkg-3h"));
    expect(b.booking.eventEnd).toEqual(torontoTime(DAY, "20:30"));
  });

  it("refuses off-slot times, the admin package and add-ons alone (staff may do the first two)", async () => {
    await expect(hold("truck-pkg-2h", "13:45")).rejects.toThrow(/listed start times/);
    await expect(hold("truck-pkg-4h", "10:30")).rejects.toBeInstanceOf(BookingRefused);
    await expect(hold("addon-vr", "10:30")).rejects.toThrow(/package/);
    const staff = { ...deps, staff: true };
    expect(await createHold(db, order("truck-pkg-4h", "13:45"), staff)).toHaveLength(1);
  });

  it("early full payment: exactly $50 off the total at 28+ days, deposit and 27 days get none", async () => {
    const at = (date: string, extra: Partial<HoldInput> = {}) =>
      createHold(db, order("truck-pkg-2h", "13:30", extra, date), deps).then(([b]) => b);
    const late = await at("2026-11-28"); // 27 days out
    const early = await at("2026-11-29"); // 28 days out
    expect(late.booking.earlySaving).toBe(0);
    expect(early.booking.earlySaving).toBeGreaterThan(0);
    expect(early.bundleLabel).toBe("Early full-payment saving");
    expect(round(late.booking.total - early.booking.total)).toBe(50);
    const dep = await at("2026-11-30", { plan: "deposit" });
    expect(dep.booking.earlySaving).toBe(0);
    // Switching that early full-payment hold to the deposit drops the saving again.
    const back = await retermsHold(db, { bookingId: early.booking.id, plan: "deposit" }, now);
    expect(back).toMatchObject({ earlySaving: 0, total: late.booking.total });
  });

  it("coupons don't stack with the early saving unless marked so; the bigger one wins", async () => {
    await saveCoupon(db, { code: "SMALL10", kind: "fixed", amount: 10 });
    await saveCoupon(db, { code: "STACK10", kind: "fixed", amount: 10, stacksWithEarly: true });
    const at = (coupon: string) =>
      createHold(db, order("truck-pkg-2h", "13:30", { coupon }, "2026-12-03"), deps);
    await expect(at("SMALL10")).rejects.toThrow(/can't be combined/);
    const [{ booking: both }] = await at("STACK10");
    expect(both.couponDiscount).toBe(10);
    expect(both.earlySaving).toBeGreaterThan(0);
    const [{ booking: gze }] = await at("GZE50"); // $50 before tax beats the saving
    expect(gze).toMatchObject({ couponDiscount: 50, earlySaving: 0 });
  });

  it("a Mon–Thu code checks the event day", async () => {
    await saveCoupon(db, { code: "WEEKDAY", kind: "fixed", amount: 20, weekdays: [1, 2, 3, 4] });
    const at = (date: string) =>
      createHold(
        db,
        order("truck-pkg-2h", "13:30", { coupon: "WEEKDAY", plan: "deposit" }, date),
        deps,
      );
    await expect(at("2026-11-06")).rejects.toThrow(/Mon, Tue, Wed, Thu only/); // Friday
    const [{ booking }] = await at("2026-11-05"); // Thursday
    expect(booking.couponDiscount).toBe(20);
  });

  it("a client can't send prices: unknown keys are dropped", async () => {
    const tampered = { ...order("truck-pkg-2h", "10:30"), total: 1, price: 1 } as HoldInput;
    const [{ booking }] = await createHold(db, tampered, deps);
    expect(booking.subtotal).toBe(575);
  });

  it("confirm submits the hold; re-terms re-prices it; expired holds say so", async () => {
    const [{ booking }] = await hold("truck-pkg-2h", "13:30", { coupon: "GZE50" });
    const dep = await retermsHold(db, { bookingId: booking.id, plan: "deposit" }, now);
    expect(dep).toMatchObject({
      couponCode: null,
      couponDiscount: 0,
      total: 706.25,
      depositDue: 353.13,
    });
    await expect(
      retermsHold(db, { bookingId: booking.id, plan: "deposit", coupon: "GZE50" }, now),
    ).rejects.toBeInstanceOf(PriceRefused);
    const back = await retermsHold(
      db,
      { bookingId: booking.id, plan: "full", coupon: "GZE50" },
      now,
    );
    expect(back).toMatchObject({ total: 649.75, couponDiscount: 50 });

    const done = await confirmHold(db, booking.id, now);
    expect(done.status).toBe("awaiting_payment");
    const kinds = (
      await db.select().from(s.messages).where(eq(s.messages.bookingId, booking.id))
    ).map((m) => m.kind);
    expect(kinds.sort()).toEqual(["payment_link_needed", "request_received"]);

    const [{ booking: late }] = await hold("truck-pkg-2h", "16:30");
    const later = new Date(now.getTime() + 11 * 60_000);
    await expect(confirmHold(db, late.id, later)).rejects.toThrow(/expired/);
  });

  it("going back cancels the hold and frees the slot", async () => {
    await hold("truck-pkg-2h", "13:30");
    const [{ booking }] = await hold("truck-pkg-2h", "13:30");
    expect(await taken("truck-pkg-2h")).toContain("13:30");
    await cancelHold(db, booking.id, now);
    expect(await taken("truck-pkg-2h")).not.toContain("13:30");
  });

  it("coupons: last use can't be taken twice; per-customer limit; uses are reported", async () => {
    await saveCoupon(db, { code: "once", kind: "percent", amount: 10, usageLimit: 1 });
    const two = await Promise.allSettled([
      hold("truck-pkg-2h", "10:30", { coupon: "ONCE" }),
      hold("truck-pkg-2h", "16:30", { coupon: "ONCE" }),
    ]);
    expect(two.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(two.find((r) => r.status === "rejected")).toMatchObject({
      reason: expect.any(PriceRefused),
    });
    const once = (await listCoupons(db)).find((c) => c.code === "ONCE")!;
    expect(once).toMatchObject({ uses: 1, discountGiven: 57.5 });

    await saveCoupon(db, { code: "ONEEACH", kind: "fixed", amount: 20, perCustomerLimit: 1 });
    await hold("truck-pkg-2h", "13:30", { coupon: "ONEEACH" });
    await expect(hold("truck-pkg-2h", "19:30", { coupon: "ONEEACH" })).rejects.toThrow(
      /this email/,
    );
    await expect(hold("truck-pkg-2h", "19:30", { coupon: "NOPE" })).rejects.toThrow(/isn't valid/);
  });
});

describe("staff blocks and leads", () => {
  it("a block greys the slots it covers (plus buffer) and can be removed", async () => {
    const block = await blockTime(db, {
      resourceId: "trailers",
      qty: 2,
      start: torontoTime(DAY, "14:00"),
      end: torontoTime(DAY, "17:00"),
      reason: "Maintenance",
    });
    expect(await taken("truck-pkg-2h")).toEqual(["13:30", "14:00", "16:30", "17:00"]);
    await unblockTime(db, block.id);
    expect(await taken("truck-pkg-2h")).toEqual([]);
  });

  it("a block over existing bookings is refused", async () => {
    await hold("truck-pkg-2h", "13:30");
    await expect(
      blockTime(db, {
        resourceId: "trailers",
        qty: 2,
        start: torontoTime(DAY, "13:00"),
        end: torontoTime(DAY, "14:00"),
        reason: "Day off",
      }),
    ).rejects.toBeInstanceOf(BookingConflict);
  });

  it("buffer edits move upcoming bookings; one that would make them overlap is refused", async () => {
    await hold("truck-pkg-2h", "13:30");
    await hold("truck-pkg-2h", "13:30");
    await setBuffer(db, { resourceId: "trailers", minutes: 0 }, now);
    expect(await taken("truck-pkg-2h")).toEqual(["13:30", "14:00"]);
    await setBuffer(db, { resourceId: "trailers", minutes: 60 }, now);
    expect(await taken("truck-pkg-2h")).toEqual(["11:00", "13:30", "14:00"]);
    // 13:30-15:30 then 16:30: fits a 60-minute buffer, not a 90-minute one.
    await hold("truck-pkg-2h", "16:30");
    await hold("truck-pkg-2h", "16:30");
    await expect(
      setBuffer(db, { resourceId: "trailers", minutes: 90 }, now),
    ).rejects.toBeInstanceOf(BookingRefused);
    expect(await taken("truck-pkg-2h")).toContain("17:00");
  });

  it("leads are saved; the honeypot looks accepted but stores nothing", async () => {
    const lead = { name: "Jane", phone: "4375551234", email: "jane@example.com", city: "Toronto" };
    await saveLead(db, lead);
    await saveLead(db, { ...lead, hp: "bot" });
    expect(await db.select().from(s.leads)).toHaveLength(1);
  });

  it("staff stage survives the visitor's next step", async () => {
    const lead = { name: "Ann", phone: "4375551234", email: "ann@example.com", city: "Toronto" };
    const { id } = await saveLead(db, lead);
    await setLeadStage(db, id!, "contacted");
    await updateLead(db, { id: id!, step: "date", data: { guests: 10 } });
    const [row] = await db.select().from(s.leads).where(eq(s.leads.id, id!));
    expect(row!.stage).toBe("contacted");
    await expect(setLeadStage(db, crypto.randomUUID(), "won")).rejects.toThrow();
  });

  it("partner request fields save on the lead and can be cleared", async () => {
    const { id } = await saveLead(db, {
      name: "Bo",
      phone: "4375551235",
      email: "bo@example.com",
      city: "Toronto",
    });
    const hold = new Date("2026-11-05T17:00:00Z");
    await setLeadSupplier(db, id!, {
      supplierStatus: "accepted",
      holdExpiresAt: hold,
      supplierCost: 180.5,
    });
    let [row] = await db.select().from(s.leads).where(eq(s.leads.id, id!));
    expect(row).toMatchObject({
      supplierStatus: "accepted",
      holdExpiresAt: hold,
      supplierCost: 180.5,
    });
    await setLeadSupplier(db, id!, {
      supplierStatus: "declined",
      holdExpiresAt: null,
      supplierCost: null,
    });
    [row] = await db.select().from(s.leads).where(eq(s.leads.id, id!));
    expect(row).toMatchObject({
      supplierStatus: "declined",
      holdExpiresAt: null,
      supplierCost: null,
    });
  });

  it("group quote requests are saved as leads with their details", async () => {
    const q = {
      orgType: "School",
      org: "Maple PS",
      name: "Sam",
      email: "sam@example.com",
      guests: "60",
    };
    await saveGroupLead(db, q);
    await saveGroupLead(db, { ...q, hp: "bot" });
    await expect(saveGroupLead(db, { ...q, email: "nope" })).rejects.toThrow();
    const rows = (await db.select().from(s.leads)).filter((l) => l.step === "group quote");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Sam", step: "group quote", phone: "" });
    expect(rows[0]!.data).toMatchObject({ orgType: "School", org: "Maple PS", guests: "60" });
  });

  it("one enquiry = one lead + acknowledgement + one staff notice; info@ only for larger events", async () => {
    const msgs = async (leadId: string) =>
      db.select().from(s.messages).where(eq(s.messages.leadId, leadId));
    const school = await saveGroupLead(db, {
      orgType: "School",
      name: "Sam",
      email: "sam@example.com",
    });
    expect((await msgs(school.id)).map((m) => [m.kind, m.to]).sort()).toEqual([
      ["enquiry_ack", "sam@example.com"],
      ["enquiry_team", "team+info"],
    ]);
    const small = await saveContactLead(db, {
      name: "Ann",
      email: "ann@example.com",
      message: "Is May 3 free for a birthday?",
    });
    const sm = await msgs(small.id);
    expect(sm.find((m) => m.kind === "enquiry_team")!.to).toBe("team");
    const ack = await render(
      db,
      sm.find((m) => m.kind === "enquiry_ack")!,
    );
    expect(ack.text).toBe(ENQUIRY_ACK);
    const bot = await saveContactLead(db, {
      ...{ name: "x", email: "b@b.co", message: "spam spam spam" },
      hp: "y",
    });
    expect(await msgs(bot.id)).toHaveLength(0);
  });
});

describe("checkout options (admin)", () => {
  const options = (o: Partial<typeof CHECKOUT_DEFAULTS>) =>
    saveCheckout(db, { ...CHECKOUT_DEFAULTS, ...o }, now);

  it("closed weekday and closed date: no slots and no hold for customers; staff still book", async () => {
    await options({ closedWeekdays: [6], closedDates: ["2026-11-09", "2026-10-01"] });
    expect(await slots("truck-pkg-2h")).toEqual([]); // DAY is a Saturday
    expect(await slots("truck-pkg-2h", "2026-11-09")).toEqual([]);
    expect((await slots("truck-pkg-2h", "2026-11-08")).length).toBeGreaterThan(0);
    expect((await slots("truck-pkg-2h", DAY, true)).length).toBeGreaterThan(0);
    await expect(hold("truck-pkg-2h", "13:30")).rejects.toThrow("closed");
    expect(
      await createHold(db, order("truck-pkg-2h", "13:30"), { ...deps, staff: true }),
    ).toHaveLength(1);
    // Past closed dates are dropped on save.
    const [row] = await db.select().from(s.settings).where(eq(s.settings.key, "truck"));
    expect((row!.value as typeof TRUCK_SETTINGS).checkout!.closedDates).toEqual(["2026-11-09"]);
  });

  it("corporate rates: default to the Dec 2 brief, saved sorted, bad hours refused", async () => {
    expect(CHECKOUT_DEFAULTS.corporateRates.map((r) => r.price)).toEqual([799, 1299, 1799, 2299]);
    expect(CHECKOUT_DEFAULTS.corporateExtraHour).toBe(250);
    const saved = await options({
      corporateRates: [
        { hours: 4, price: 1099 },
        { hours: 2, price: 799 },
      ],
    });
    expect(saved.checkout!.corporateRates!.map((r) => r.hours)).toEqual([2, 4]);
    await expect(options({ corporateRates: [{ hours: 0, price: 799 }] })).rejects.toThrow();
  });

  it("booking window: further ahead than allowed is refused", async () => {
    await options({ maxDaysAhead: 5 });
    await expect(hold("truck-pkg-2h", "13:30")).rejects.toThrow("5 days ahead");
    expect(await slots("truck-pkg-2h", "2026-11-05")).not.toEqual([]);
  });

  it("tax rate, hold length and deposit switch come from the options", async () => {
    await options({ taxRate: 0.05, holdMinutes: 15, depositEnabled: false });
    const [{ booking }] = await hold("truck-pkg-1-5h", "13:30");
    expect(booking).toMatchObject({ tax: 27.45, total: 576.45 });
    expect(booking.holdExpiresAt!.getTime() - now.getTime()).toBe(15 * 60_000);
    await expect(hold("truck-pkg-1-5h", "13:30", { plan: "deposit" })).rejects.toThrow(
      "Deposits are turned off",
    );
    await expect(retermsHold(db, { bookingId: booking.id, plan: "deposit" }, now)).rejects.toThrow(
      "Deposits are turned off",
    );
  });

  it("add-on rules: unknown add-ons are refused; saved rules price the next hold", async () => {
    const rules = {
      ...TRUCK_SETTINGS.addons,
      upgradeHours: 3,
      upgradeKeys: ["addon-vr", "addon-soccer-dart", "addon-basketball"],
      upgradePrices: [0, 0, 0],
    };
    await expect(saveAddonRules(db, { ...rules, upgradeKeys: ["addon-nope"] })).rejects.toThrow(
      "Unknown add-on: addon-nope",
    );
    await saveAddonRules(db, rules);
    const [{ items }] = await hold("truck-pkg-3h", "10:30", {
      upgrades: ["addon-vr", "addon-soccer-dart"],
    });
    expect(items.filter((i) => i.listingId.startsWith("addon")).map((i) => i.lineTotal)).toEqual([
      0, 0,
    ]);
  });

  it("package details: perks, badge and staff-only flag reach the catalogue", async () => {
    await saveTruckDetails(db, {
      id: "truck-pkg-2h",
      label: "Best value",
      blurb: "Two hours of play",
      perks: ["Coach included"],
      adminOnly: true,
      extraMinutes: 0,
    });
    expect((await truckCatalog(db, false)).packages.map((p) => p.id)).not.toContain("truck-pkg-2h");
    const staffPkg = (await truckCatalog(db, true)).packages.find((p) => p.id === "truck-pkg-2h");
    expect(staffPkg).toMatchObject({ label: "Best value", perks: ["Coach included"] });
    await saveTruckDetails(db, {
      id: "truck-pkg-2h",
      label: "",
      blurb: "",
      perks: [],
      adminOnly: false,
      extraMinutes: 0,
    });
  });
});
