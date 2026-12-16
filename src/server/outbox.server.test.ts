// @vitest-environment node
// §13: one message per event, reminders stop on cancel/approval and follow a reschedule,
// failed sends retry and then surface as failed. Real migrations on PGlite.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { cancelBooking, createHold, decideItem, rescheduleBooking } from "./booking.server";
import {
  bookingItems,
  categories,
  commissionRules,
  listingComponents,
  listings,
  messages,
  resources,
  storeOrderItems,
  vendors,
} from "./db/schema";
import { dispatchDue, enqueue, failedMessages, MAX_ATTEMPTS, retryMessage } from "./outbox.server";
import { approveQuote, placeOrder, quoteOrder } from "./store.server";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const now = new Date(Date.UTC(2026, 10, 1, 12));
const at = (h: number) => new Date(Date.UTC(2026, 10, 10, h));
const deps = { now, kmFrom: async () => 0 };
const customer = { name: "Ana", email: "ana@example.com" };
const hold = (lines: { listingId: string; qty: number }[], start: number) =>
  createHold(
    db,
    { customer, start: at(start), end: at(start + 3), address: "1 Main", city: "Kitchener", lines },
    deps,
  );

/** kind -> status for one booking or order, sorted for stable comparisons. */
const statusOf = async (ref: { bookingId: string } | { storeOrderId: string }) =>
  Object.fromEntries(
    (
      await db
        .select()
        .from(messages)
        .where(
          "bookingId" in ref
            ? eq(messages.bookingId, ref.bookingId)
            : eq(messages.storeOrderId, ref.storeOrderId),
        )
    )
      .map((m) => [m.kind, m.status])
      .sort(),
  );

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values([
    { id: "gze", name: "Game Zone Events", ownInventory: true },
    { id: "gri", name: "Grand River Inflatables" },
  ]);
  await db.insert(categories).values({ id: "c", name: "All" });
  await db.insert(resources).values({ id: "trailer-1", vendorId: "gze", name: "Trailer 1" });
  const base = { categoryId: "c", status: "published" as const, price: 100, unit: "event" };
  await db.insert(listings).values([
    {
      ...base,
      id: "t1",
      slug: "t1",
      vendorId: "gze",
      kind: "rental",
      bookingMode: "instant",
      name: "t1",
    },
    {
      ...base,
      id: "castle",
      slug: "castle",
      vendorId: "gri",
      kind: "rental",
      bookingMode: "request",
      name: "castle",
    },
    { ...base, id: "shirt", slug: "shirt", vendorId: "gze", kind: "personalized", name: "shirt" },
  ]);
  await db.insert(listingComponents).values({ listingId: "t1", resourceId: "trailer-1" });
  await db.insert(commissionRules).values({ rate: 0.2 });
}, 60_000);

describe("booking messages", () => {
  it("a partner request alerts the team; approval stops the reminders and asks for payment", async () => {
    const [{ booking }] = await hold(
      [
        { listingId: "t1", qty: 1 },
        { listingId: "castle", qty: 1 },
      ],
      14,
    );
    const ref = { bookingId: booking.id };
    expect(await statusOf(ref)).toEqual({
      approval_escalation: "scheduled",
      approval_reminder: "scheduled",
      partner_request: "scheduled",
      request_received: "scheduled",
    });
    const [castle] = await db
      .select()
      .from(bookingItems)
      .where(and(eq(bookingItems.bookingId, booking.id), eq(bookingItems.listingId, "castle")));
    await decideItem(db, { itemId: castle!.id, approve: true }, deps);
    expect(await statusOf(ref)).toMatchObject({
      approval_escalation: "cancelled",
      approval_reminder: "cancelled",
      payment_request: "scheduled",
    });
  });

  it("the same event twice is one message", async () => {
    const [{ booking }] = await hold([{ listingId: "t1", qty: 1 }], 40);
    const m = { bookingId: booking.id, kind: "ping", to: "team", sendAt: now };
    await enqueue(db, m);
    await enqueue(db, m);
    expect(await db.select().from(messages).where(eq(messages.bookingId, booking.id))).toHaveLength(
      1,
    );
  });

  it("rescheduling moves event reminders; cancelling stops them and notifies once", async () => {
    const [{ booking }] = await hold([{ listingId: "t1", qty: 1 }], 64);
    const ref = { bookingId: booking.id };
    const offset = -48 * 60; // 48h before the event
    await enqueue(db, {
      ...ref,
      kind: "event_reminder",
      to: customer.email,
      sendAt: new Date(at(64).getTime() + offset * 60_000),
      eventOffsetMinutes: offset,
    });
    await rescheduleBooking(db, { bookingId: booking.id, start: at(88), end: at(91) }, deps);
    const [reminder] = await db
      .select()
      .from(messages)
      .where(and(eq(messages.bookingId, booking.id), eq(messages.kind, "event_reminder")));
    expect(reminder!.sendAt).toEqual(at(40));

    await cancelBooking(db, booking.id, deps);
    expect(await statusOf(ref)).toEqual({
      booking_cancelled: "scheduled",
      booking_rescheduled: "cancelled", // unsent and now out of date
      event_reminder: "cancelled",
    });
  });
});

describe("store messages", () => {
  it("quote follow-ups stop once the customer approves", async () => {
    const [order] = await placeOrder(
      db,
      { customer, fulfilment: "pickup", lines: [{ listingId: "shirt", qty: 1, request: "Sam" }] },
      { now },
    );
    const [item] = await db
      .select()
      .from(storeOrderItems)
      .where(eq(storeOrderItems.orderId, order.id));
    await quoteOrder(
      db,
      { orderId: order.id, prices: [{ itemId: item!.id, unitPrice: 30 }], promisedBy: at(0) },
      { now },
    );
    await approveQuote(db, order.id, { now });
    expect(await statusOf({ storeOrderId: order.id })).toEqual({
      quote_followup: "cancelled",
      quote_ready: "scheduled",
      quote_request: "scheduled",
      quote_request_received: "scheduled",
    });
  });
});

describe("dispatchDue", () => {
  it("sends what's due, retries failures with backoff, then marks them failed", async () => {
    await db.update(messages).set({ status: "cancelled" }); // start clean
    const [{ booking }] = await hold([{ listingId: "t1", qty: 1 }], 110);
    const ref = { bookingId: booking.id, to: "team" };
    await enqueue(db, { ...ref, kind: "ok", sendAt: now });
    await enqueue(db, { ...ref, kind: "broken", sendAt: now });
    await enqueue(db, { ...ref, kind: "later", sendAt: at(0) });

    const send = async (m: { kind: string }) => {
      if (m.kind === "broken") throw new Error("provider down");
    };
    expect(await dispatchDue(db, send, { now })).toEqual({ sent: 1, retrying: 1, failed: 0 });
    // Retried after 2 min; on attempt MAX_ATTEMPTS it gives up.
    let t = now.getTime();
    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      t += 2 ** i * 60_000;
      await dispatchDue(db, send, { now: new Date(t) });
    }
    const rows = await db.select().from(messages).where(eq(messages.bookingId, booking.id));
    const byKind = Object.fromEntries(rows.map((r) => [r.kind, r]));
    expect(byKind["ok"]).toMatchObject({ status: "sent", attempts: 1 });
    expect(byKind["broken"]).toMatchObject({
      status: "failed",
      attempts: MAX_ATTEMPTS,
      lastError: "provider down",
    });
    expect(byKind["later"]!.status).toBe("scheduled");

    // Staff list shows it; "try again" requeues it once, then it's no longer failed.
    const broken = byKind["broken"]!;
    expect((await failedMessages(db)).map((m) => m.id)).toContain(broken.id);
    const later = new Date(t + 60_000);
    expect(await retryMessage(db, broken.id, later)).toMatchObject({
      status: "scheduled",
      attempts: 0,
    });
    await expect(retryMessage(db, broken.id, later)).rejects.toThrow(/failed list/);
    expect(await dispatchDue(db, async () => {}, { now: later })).toMatchObject({ sent: 1 });
  });
});
