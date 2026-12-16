// Server-only: holiday store orders (Track B). Retail stock is decremented atomically in SQL;
// personalized items go through quote -> customer approval -> payment before production.
import { and, eq, inArray, isNotNull, lt, ne, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { z } from "zod";
import { checkoutOptions, HOLD_MINUTES, NEEDS_STRIPE, round } from "./booking.server";
import { bookings, customers, listings, storeOrderItems, storeOrders } from "./db/schema";
import {
  cancelMessages,
  customerEmail,
  enqueue,
  hoursFrom,
  QUOTE_FOLLOWUP_HOURS,
} from "./outbox.server";

// Placeholder until the client confirms shipping rates (docs/client-checklist.html).
export const SHIPPING_FLAT = 15;
const DAY = 86_400_000;

type Db = PgDatabase<PgQueryResultHKT>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Order = typeof storeOrders.$inferSelect;

export class OutOfStock extends Error {
  constructor(readonly listingId: string) {
    super(`Not enough stock: ${listingId}`);
  }
}

export const orderInput = z
  .object({
    customer: z.object({
      name: z.string().trim().min(1),
      email: z.string().trim().email(),
      phone: z.string().trim().optional(),
    }),
    fulfilment: z.enum(["shipping", "pickup", "event_delivery"]),
    shippingAddress: z.string().trim().min(1).optional(),
    bookingId: z.string().uuid().optional(),
    lines: z
      .array(
        z.object({
          listingId: z.string(),
          qty: z.number().int().positive(),
          request: z.string().trim().min(1).optional(),
        }),
      )
      .min(1),
    /** §16: utm_source/medium/campaign captured client-side, snapshotted onto the order. */
    source: z.record(z.string(), z.string()).optional(),
  })
  .refine((v) => v.fulfilment !== "shipping" || v.shippingAddress, "Shipping needs an address")
  .refine(
    (v) => v.fulfilment !== "event_delivery" || v.bookingId,
    "Event delivery needs a booking",
  );
export type OrderInput = z.input<typeof orderInput>;

/** Tax rate is the one staff set in Admin -> Checkout options (shared with rentals). */
const totalsOf = async (
  tx: Tx,
  lines: { lineTotal: number }[],
  fulfilment: Order["fulfilment"],
) => {
  const { taxRate } = await checkoutOptions(tx);
  const subtotal = round(lines.reduce((s, l) => s + l.lineTotal, 0));
  const shipping = fulfilment === "shipping" ? SHIPPING_FLAT : 0;
  const tax = round((subtotal + shipping) * taxRate);
  return { subtotal, shipping, tax, total: round(subtotal + shipping + tax) };
};

/** Event delivery rides with the rental crew, so the order must be ready before the event. */
async function checkEventDeadline(tx: Tx, bookingId: string | null, promisedBy: Date) {
  if (!bookingId) return;
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b || b.status === "cancelled") throw new Error("No active booking to deliver with");
  if (promisedBy > b.eventStart) throw new Error("Won't be ready before the event");
}

/** Puts retail stock back for unpaid orders being cancelled (personalized never took any). */
async function restock(tx: Tx, orderIds: string[]) {
  const items = await tx
    .select()
    .from(storeOrderItems)
    .where(inArray(storeOrderItems.orderId, orderIds));
  for (const i of items)
    await tx
      .update(listings)
      .set({ stock: sql`${listings.stock} + ${i.qty}` })
      .where(
        and(eq(listings.id, i.listingId), eq(listings.kind, "retail"), isNotNull(listings.stock)),
      );
}

/** Cancels unpaid retail orders past their hold and returns their stock. Cron-safe. */
export async function releaseExpiredOrders(tx: Tx, now: Date) {
  const expired = await tx
    .update(storeOrders)
    .set({ status: "cancelled" })
    .where(and(eq(storeOrders.status, "awaiting_payment"), lt(storeOrders.holdExpiresAt, now)))
    .returning({ id: storeOrders.id });
  if (expired.length) {
    const ids = expired.map((o) => o.id);
    await restock(tx, ids);
    await cancelMessages(tx, { storeOrderIds: ids });
  }
}

async function lockOrder(tx: Tx, orderId: string) {
  const [order] = await tx
    .select()
    .from(storeOrders)
    .where(eq(storeOrders.id, orderId))
    .for("update");
  if (!order) throw new Error("No such order");
  return order;
}

/**
 * Places a store order. Retail lines take stock now and wait for payment for HOLD_MINUTES;
 * personalized lines become a separate quote request (no price until the team confirms).
 */
export async function placeOrder(db: Db, raw: OrderInput, opts: { now?: Date } = {}) {
  const input = orderInput.parse(raw);
  const now = opts.now ?? new Date();
  const ids = [...new Set(input.lines.map((l) => l.listingId))];

  return db.transaction(async (tx) => {
    await releaseExpiredOrders(tx, now);
    const rows = await tx
      .select()
      .from(listings)
      .where(
        and(
          inArray(listings.id, ids),
          eq(listings.status, "published"),
          inArray(listings.kind, ["retail", "personalized"]),
        ),
      );
    const byId = new Map(rows.map((l) => [l.id, l]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) throw new Error(`Not sold in the store: ${missing.join(", ")}`);

    const retail = input.lines.filter((l) => byId.get(l.listingId)!.kind === "retail");
    const custom = input.lines.filter((l) => byId.get(l.listingId)!.kind === "personalized");
    const noRequest = custom.find((l) => !l.request);
    if (noRequest) throw new Error(`Tell us what to personalize: ${noRequest.listingId}`);

    const [customer] = await tx
      .insert(customers)
      .values(input.customer)
      .returning({ id: customers.id });
    const base = {
      customerId: customer!.id,
      fulfilment: input.fulfilment,
      shippingAddress: input.shippingAddress,
      bookingId: input.bookingId,
      source: input.source,
    };
    const out = [];

    if (retail.length) {
      // ponytail: calendar days; switch to working days if the client counts them that way.
      const lead = Math.max(...retail.map((l) => byId.get(l.listingId)!.leadDays));
      const promisedBy = new Date(now.getTime() + lead * DAY);
      await checkEventDeadline(tx, input.bookingId ?? null, promisedBy);
      // Conditional decrement: two buyers of the last unit can't both succeed.
      for (const l of retail) {
        const [ok] = await tx
          .update(listings)
          .set({ stock: sql`${listings.stock} - ${l.qty}` })
          .where(
            and(
              eq(listings.id, l.listingId),
              sql`(${listings.stock} is null or ${listings.stock} >= ${l.qty})`,
            ),
          )
          .returning({ id: listings.id });
        if (!ok) throw new OutOfStock(l.listingId);
      }
      const lines = retail.map((l) => {
        const price = byId.get(l.listingId)!.price;
        return { ...l, unitPrice: price, lineTotal: round(price * l.qty) };
      });
      const [order] = await tx
        .insert(storeOrders)
        .values({
          ...base,
          status: "awaiting_payment",
          promisedBy,
          holdExpiresAt: new Date(now.getTime() + HOLD_MINUTES * 60_000),
          ...(await totalsOf(tx, lines, input.fulfilment)),
        })
        .returning();
      await tx.insert(storeOrderItems).values(lines.map((l) => ({ ...l, orderId: order!.id })));
      out.push(order!);
    }

    if (custom.length) {
      const [order] = await tx
        .insert(storeOrders)
        .values({ ...base, status: "quote_requested" })
        .returning();
      await tx
        .insert(storeOrderItems)
        .values(custom.map((l) => ({ ...l, orderId: order!.id, unitPrice: 0, lineTotal: 0 })));
      const ref = { storeOrderId: order!.id };
      await enqueue(tx, {
        ...ref,
        kind: "quote_request_received",
        to: input.customer.email,
        sendAt: now,
      });
      await enqueue(tx, { ...ref, kind: "quote_request", to: "team", sendAt: now });
      out.push(order!);
    }
    return out as [Order, ...Order[]];
  });
}

export const quoteInput = z.object({
  orderId: z.string().uuid(),
  prices: z.array(z.object({ itemId: z.string().uuid(), unitPrice: z.number().positive() })),
  promisedBy: z.coerce.date(),
  proofUrl: z.string().url().optional(),
});

/**
 * Team confirms supplier price and deadline (and attaches a proof) for a personalized order.
 * Caller must have checked the user is staff (no auth exists yet).
 */
export async function quoteOrder(
  db: Db,
  raw: z.input<typeof quoteInput>,
  opts: { now?: Date } = {},
) {
  const input = quoteInput.parse(raw);
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, input.orderId);
    if (order.status !== "quote_requested") throw new Error(`Order is ${order.status}`);
    await checkEventDeadline(tx, order.bookingId, input.promisedBy);
    const items = await tx
      .select()
      .from(storeOrderItems)
      .where(eq(storeOrderItems.orderId, order.id));
    const priced = items.map((i) => {
      const p = input.prices.find((x) => x.itemId === i.id);
      if (!p) throw new Error(`No price for item ${i.id}`);
      return { ...i, unitPrice: p.unitPrice, lineTotal: round(p.unitPrice * i.qty) };
    });
    for (const i of priced)
      await tx
        .update(storeOrderItems)
        .set({ unitPrice: i.unitPrice, lineTotal: i.lineTotal })
        .where(eq(storeOrderItems.id, i.id));
    const [updated] = await tx
      .update(storeOrders)
      .set({
        status: "quoted",
        promisedBy: input.promisedBy,
        proofUrl: input.proofUrl,
        ...(await totalsOf(tx, priced, order.fulfilment)),
      })
      .where(eq(storeOrders.id, order.id))
      .returning();
    const ref = { storeOrderId: order.id };
    const to = await customerEmail(tx, order.customerId);
    await enqueue(tx, { ...ref, kind: "quote_ready", to, sendAt: now });
    // Stopped when the customer approves, or the order is cancelled.
    await enqueue(tx, {
      ...ref,
      kind: "quote_followup",
      to,
      sendAt: hoursFrom(now, QUOTE_FOLLOWUP_HOURS),
    });
    return updated!;
  });
}

/** Customer approves the quoted price, deadline and proof; only then can they pay. */
export async function approveQuote(db: Db, orderId: string, opts: { now?: Date } = {}) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status !== "quoted") throw new Error(`Order is ${order.status}`);
    const [updated] = await tx
      .update(storeOrders)
      .set({ status: "awaiting_payment", approvedAt: opts.now ?? new Date() })
      .where(eq(storeOrders.id, orderId))
      .returning();
    await cancelMessages(tx, { storeOrderId: orderId }, ["quote_followup"]);
    return updated!;
  });
}

/**
 * Records a payment. Call ONLY from a Stripe webhook after verifying its signature.
 * Idempotent per PaymentIntent: a retried event returns the order unchanged.
 */
export async function markOrderPaid(
  db: Db,
  p: { orderId: string; paymentIntentId: string; amount: number; now?: Date },
) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, p.orderId);
    if (order.stripePaymentIntentId === p.paymentIntentId) return order;
    // A payment landing on a cancelled/expired order must be refunded by staff, not lost.
    if (order.status !== "awaiting_payment") throw new Error(`Payment for ${order.status} order`);
    if (p.amount !== order.total) throw new Error(`Paid ${p.amount}, expected ${order.total}`);
    const [updated] = await tx
      .update(storeOrders)
      .set({ status: "paid", amountPaid: p.amount, stripePaymentIntentId: p.paymentIntentId })
      .where(eq(storeOrders.id, order.id))
      .returning();
    // Only a verified payment confirms an order, so this is the one confirmation message.
    await enqueue(tx, {
      storeOrderId: order.id,
      kind: "order_confirmed",
      to: await customerEmail(tx, order.customerId),
      sendAt: p.now ?? new Date(),
    });
    return updated!;
  });
}

// Production only ever starts from "paid", and custom orders reach "paid" only after approval.
const NEXT: Partial<Record<Order["status"], Order["status"][]>> = {
  paid: ["in_production", "ready"],
  in_production: ["ready"],
  ready: ["fulfilled"],
};

/** Staff moves a paid order through production and fulfilment. */
export async function advanceOrder(db: Db, orderId: string, to: Order["status"]) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (!NEXT[order.status]?.includes(to))
      throw new Error(`Can't go from ${order.status} to ${to}`);
    const [updated] = await tx
      .update(storeOrders)
      .set({ status: to })
      .where(eq(storeOrders.id, orderId))
      .returning();
    return updated!;
  });
}

/** Cancels an unpaid order and returns its stock. Paid orders need a Stripe refund first. */
export async function cancelOrder(db: Db, orderId: string, opts: { now?: Date } = {}) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.amountPaid > 0) throw new Error(NEEDS_STRIPE);
    if (order.status === "cancelled") throw new Error("Order is cancelled");
    await restock(tx, [orderId]);
    await cancelMessages(tx, { storeOrderId: orderId });
    await enqueue(tx, {
      storeOrderId: orderId,
      kind: "order_cancelled",
      to: await customerEmail(tx, order.customerId),
      sendAt: opts.now ?? new Date(),
    });
    const [updated] = await tx
      .update(storeOrders)
      .set({ status: "cancelled" })
      .where(eq(storeOrders.id, orderId))
      .returning();
    return updated!;
  });
}

/** §16: order counts/revenue by utm_source + utm_campaign, for the admin sources report. */
export async function ordersBySource(db: Db) {
  const rows = await db
    .select({
      source: sql<string>`coalesce(${storeOrders.source}->>'utm_source', 'direct')`,
      campaign: sql<string | null>`${storeOrders.source}->>'utm_campaign'`,
      count: sql<number>`count(*)`,
      revenue: sql<number>`coalesce(sum(${storeOrders.total}), 0)`,
    })
    .from(storeOrders)
    .where(ne(storeOrders.status, "cancelled"))
    .groupBy(sql`1, 2`);
  return rows.map((r) => ({ ...r, count: Number(r.count), revenue: Number(r.revenue) }));
}
