// @vitest-environment node
// §18 store acceptance: stock limits, order confirmation, custom-order approval,
// fulfilment deadlines, shipping vs event delivery. Real migrations on PGlite.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import {
  bookings,
  categories,
  customers,
  listings,
  settings,
  storeOrderItems,
  vendors,
} from "./db/schema";
import {
  advanceOrder,
  approveQuote,
  cancelOrder,
  markOrderPaid,
  OutOfStock,
  placeOrder,
  quoteOrder,
  SHIPPING_FLAT,
  type OrderInput,
} from "./store.server";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const now = new Date(Date.UTC(2026, 10, 1, 12));
const days = (d: number) => new Date(now.getTime() + d * 86_400_000);
const opts = { now };
let eventId = "";

const order = (lines: OrderInput["lines"], extra: Partial<OrderInput> = {}): OrderInput => ({
  customer: { name: "Ana", email: "ana@example.com" },
  fulfilment: "pickup",
  lines,
  ...extra,
});
const stockOf = async (id: string) =>
  (await db.select().from(listings).where(eq(listings.id, id)))[0]!.stock;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values({ id: "gze", name: "Game Zone Events", ownInventory: true });
  await db.insert(categories).values({ id: "store", name: "Holiday store" });
  const product = (id: string, extra: Partial<typeof listings.$inferInsert>) => ({
    id,
    slug: id,
    vendorId: "gze",
    categoryId: "store",
    kind: "retail" as const,
    status: "published" as const,
    name: id,
    price: 40,
    unit: "item",
    ...extra,
  });
  await db
    .insert(listings)
    .values([
      product("loot-bag", { stock: 2 }),
      product("kit", { stock: 10, leadDays: 5 }),
      product("gift-card", { stock: null }),
      product("shirt", { kind: "personalized", price: 35 }),
      product("draft", { status: "draft" }),
    ]);
  const [c] = await db
    .insert(customers)
    .values({ name: "Ana", email: "ana@example.com" })
    .returning();
  const [b] = await db
    .insert(bookings)
    .values({
      customerId: c!.id,
      status: "confirmed",
      eventStart: days(3),
      eventEnd: days(3.2),
      address: "1 Main St, Kitchener",
      subtotal: 0,
      tax: 0,
      total: 0,
    })
    .returning();
  eventId = b!.id;
}, 60_000);

describe("stock limits", () => {
  it("sells the last units once; the next buyer is refused and nothing is half-taken", async () => {
    const [o] = await placeOrder(db, order([{ listingId: "loot-bag", qty: 2 }]), opts);
    expect(o).toMatchObject({ status: "awaiting_payment", subtotal: 80, tax: 10.4, total: 90.4 });
    expect(await stockOf("loot-bag")).toBe(0);
    await expect(
      placeOrder(
        db,
        order([
          { listingId: "kit", qty: 1 },
          { listingId: "loot-bag", qty: 1 },
        ]),
        opts,
      ),
    ).rejects.toThrow(OutOfStock);
    expect(await stockOf("kit")).toBe(10); // rolled back with the failed order
  });

  it("an unpaid hold expires and returns its stock; cancelling does too", async () => {
    await placeOrder(db, order([{ listingId: "loot-bag", qty: 1 }]), {
      now: new Date(now.getTime() + 20 * 60_000),
    });
    expect(await stockOf("loot-bag")).toBe(1); // 2 returned by expiry, 1 taken
    const [o] = await placeOrder(db, order([{ listingId: "kit", qty: 3 }]), opts);
    await cancelOrder(db, o.id);
    expect(await stockOf("kit")).toBe(10);
    await expect(cancelOrder(db, o.id)).rejects.toThrow(/cancelled/);
  });

  it("unlimited items never run out; drafts and rentals aren't sold here", async () => {
    await placeOrder(db, order([{ listingId: "gift-card", qty: 500 }]), opts);
    expect(await stockOf("gift-card")).toBeNull();
    await expect(placeOrder(db, order([{ listingId: "draft", qty: 1 }]), opts)).rejects.toThrow(
      /Not sold/,
    );
  });
});

describe("order confirmation", () => {
  it("confirms only the exact amount, once per PaymentIntent", async () => {
    const [o] = await placeOrder(db, order([{ listingId: "kit", qty: 1 }]), opts);
    await expect(
      markOrderPaid(db, { orderId: o.id, paymentIntentId: "pi_1", amount: 1 }),
    ).rejects.toThrow(/expected 45.2/);
    const paid = await markOrderPaid(db, { orderId: o.id, paymentIntentId: "pi_1", amount: 45.2 });
    expect(paid).toMatchObject({ status: "paid", amountPaid: 45.2 });
    // Stripe retries the webhook: no change, no error.
    expect(
      await markOrderPaid(db, { orderId: o.id, paymentIntentId: "pi_1", amount: 45.2 }),
    ).toEqual(paid);
    await expect(cancelOrder(db, o.id)).rejects.toThrow(/Stripe/);
  });
});

describe("custom orders", () => {
  it("can't be paid or produced before the quote is approved", async () => {
    const [o] = await placeOrder(
      db,
      order([{ listingId: "shirt", qty: 2, request: "Sam, 8, blue" }]),
      opts,
    );
    expect(o).toMatchObject({ status: "quote_requested", total: 0 });
    await expect(advanceOrder(db, o.id, "in_production")).rejects.toThrow();
    await expect(
      markOrderPaid(db, { orderId: o.id, paymentIntentId: "pi_2", amount: 0 }),
    ).rejects.toThrow(/quote_requested/);

    const [item] = await db.select().from(storeOrderItems).where(eq(storeOrderItems.orderId, o.id));
    const quoted = await quoteOrder(db, {
      orderId: o.id,
      prices: [{ itemId: item!.id, unitPrice: 30 }],
      promisedBy: days(10),
      proofUrl: "https://example.com/proof.png",
    });
    expect(quoted).toMatchObject({ status: "quoted", subtotal: 60, total: 67.8 });
    await expect(advanceOrder(db, o.id, "in_production")).rejects.toThrow();

    await approveQuote(db, o.id, opts);
    await markOrderPaid(db, { orderId: o.id, paymentIntentId: "pi_2", amount: 67.8 });
    await advanceOrder(db, o.id, "in_production");
    await advanceOrder(db, o.id, "ready");
    expect((await advanceOrder(db, o.id, "fulfilled")).status).toBe("fulfilled");
  });

  it("needs to know what to personalize; a mixed cart splits into order + quote request", async () => {
    await expect(placeOrder(db, order([{ listingId: "shirt", qty: 1 }]), opts)).rejects.toThrow(
      /personalize/,
    );
    const res = await placeOrder(
      db,
      order([
        { listingId: "gift-card", qty: 1 },
        { listingId: "shirt", qty: 1, request: "Mia" },
      ]),
      opts,
    );
    expect(res.map((o) => o.status)).toEqual(["awaiting_payment", "quote_requested"]);
  });
});

describe("fulfilment: shipping vs event delivery, deadlines", () => {
  it("shipping needs an address and adds shipping; pickup doesn't", async () => {
    await expect(
      placeOrder(db, order([{ listingId: "gift-card", qty: 1 }], { fulfilment: "shipping" }), opts),
    ).rejects.toThrow(/address/);
    const [o] = await placeOrder(
      db,
      order([{ listingId: "gift-card", qty: 1 }], {
        fulfilment: "shipping",
        shippingAddress: "2 King St, Waterloo",
      }),
      opts,
    );
    expect(o).toMatchObject({ shipping: SHIPPING_FLAT, subtotal: 40 });
  });

  it("taxes at the rate staff set in Admin -> Checkout options", async () => {
    await db.insert(settings).values({ key: "truck", value: { checkout: { taxRate: 0.05 } } });
    try {
      const [o] = await placeOrder(db, order([{ listingId: "gift-card", qty: 1 }]), opts);
      expect(o).toMatchObject({ subtotal: 40, tax: 2, total: 42 });
    } finally {
      await db.delete(settings).where(eq(settings.key, "truck"));
    }
  });

  it("event delivery must be ready before the event", async () => {
    const withEvent = { fulfilment: "event_delivery" as const, bookingId: eventId };
    // Kit takes 5 days; the event is in 3.
    await expect(
      placeOrder(db, order([{ listingId: "kit", qty: 1 }], withEvent), opts),
    ).rejects.toThrow(/before the event/);
    const [o] = await placeOrder(db, order([{ listingId: "gift-card", qty: 1 }], withEvent), opts);
    expect(o).toMatchObject({ shipping: 0, promisedBy: now });

    const [req] = await placeOrder(
      db,
      order([{ listingId: "shirt", qty: 1, request: "Leo" }], withEvent),
      opts,
    );
    const [item] = await db
      .select()
      .from(storeOrderItems)
      .where(eq(storeOrderItems.orderId, req.id));
    await expect(
      quoteOrder(db, {
        orderId: req.id,
        prices: [{ itemId: item!.id, unitPrice: 30 }],
        promisedBy: days(4),
      }),
    ).rejects.toThrow(/before the event/);
  });
});
