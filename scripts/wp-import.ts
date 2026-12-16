// Usage: bun scripts/wp-import.ts            dry run: prints the reconciliation report, writes nothing
//        bun scripts/wp-import.ts --apply    writes it (one transaction). Safe to rerun.
//        bun scripts/wp-import.ts --selftest asserts the money/timezone/status logic, no DB, no dump
//
// Input: material/wp-export.json from scripts/wp-extract.ts.
//
// Stage 2 of the WordPress -> Neon migration. The old site runs WooCommerce (HPOS tables) plus a
// custom "GTB" plugin that owns the trailer calendar in its own wp_gtb_bookings/wp_gtb_leads
// tables. Money is NOT recomputed: every total is the figure the customer actually paid, copied
// across as a snapshot (booking-logic rule: never recompute historic bookings from live rates).
//
// Rerunning is the sync mechanism. Bookings keep taking place on the old site until the new one
// goes live, so this runs again from a fresh dump at cutover; `legacy_id` makes already-imported
// rows a no-op, and only new ones land.
import { readFileSync } from "node:fs";
import { eq, inArray, or } from "drizzle-orm";
import { assignUnits, type Demand } from "@/lib/booking-rules";
import { torontoTime } from "@/lib/utils";
import { withDb } from "@/server/db/client.server";
import {
  bookingItems,
  bookings,
  coupons,
  customers,
  leads,
  listingComponents,
  payments,
  reservations,
  resources,
} from "@/server/db/schema";

const apply = process.argv.includes("--apply");
const MIN = 60_000;

type Row = Record<string, string | null>;
type Snapshot = Record<string, Row[]>;

/** WooCommerce product id -> our package listing. The old site sold the trailer by duration. */
const PACKAGE: Record<string, string> = {
  "1168": "truck-pkg-1-5h",
  "1169": "truck-pkg-2h",
  "1170": "truck-pkg-3h",
  "1171": "truck-pkg-4h",
};

/** GTB add-on meta key -> our add-on listing. The meta value is the price charged (0 = not taken). */
const ADDON: Record<string, string> = {
  _gtb_addon_players: "addon-players",
  _gtb_addon_vr: "addon-vr",
  _gtb_addon_vr_extra: "addon-vr-extra",
  _gtb_addon_soccer_dart: "addon-soccer-dart",
  _gtb_addon_basketball: "addon-basketball",
  _gtb_addon_driveway: "addon-driveway",
};

/** WooCommerce order status -> ours. A failed payment leaves no calendar block, so: cancelled. */
export const STATUS: Record<string, "confirmed" | "completed" | "cancelled"> = {
  "wc-processing": "confirmed",
  "wc-on-hold": "confirmed",
  "wc-completed": "completed",
  "wc-cancelled": "cancelled",
  "wc-refunded": "cancelled",
  "wc-failed": "cancelled",
  "wc-pending": "cancelled",
};

/** GTB checkout step -> ours. */
const STEP: Record<string, string> = {
  step1: "contact",
  step4: "details",
  step6: "payment",
  completed: "completed",
};

const num = (v: string | null | undefined) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
/** Money stays at 2dp: the old site's figures are dollars, and cents must not drift on re-import. */
export const money = (n: number) => Math.round(n * 100) / 100;
const str = (v: string | null | undefined) => (v ?? "").trim();

/** Group rows by a column, keeping insertion order. */
function groupBy(rows: Row[], key: string) {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const k = str(r[key]);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}

export type Plan = {
  customers: { legacyId: string; name: string; email: string; phone: string | null }[];
  bookings: (typeof bookings.$inferInsert & { legacyId: string })[];
  items: (typeof bookingItems.$inferInsert & { legacyId: string })[];
  payments: { bookingLegacyId: string; amount: number; method: string; reference: string }[];
  leads: (typeof leads.$inferInsert & { legacyId: string })[];
  /** Codes the old site charged against, so the bookings' foreign key has something to point at. */
  coupons: { code: string; amount: number }[];
  /** Calendar blocks: the booking's own, plus GTB's manual blocks that have no order. */
  blocks: { bookingLegacyId: string | null; start: Date; end: Date; note: string | null }[];
  warnings: string[];
  /** Totals the report reconciles against the old site. */
  totals: {
    paid: number;
    grand: number;
    mismatched: { order: string; ours: number; wp: number }[];
  };
};

export function buildPlan(snap: Snapshot, now = new Date()): Plan {
  const orders = (snap["wp_wc_orders"] ?? []).filter((o) => str(o["type"]) === "shop_order");
  const addrByOrder = groupBy(snap["wp_wc_order_addresses"] ?? [], "order_id");
  const itemsByOrder = groupBy(snap["wp_woocommerce_order_items"] ?? [], "order_id");
  const metaByItem = groupBy(snap["wp_woocommerce_order_itemmeta"] ?? [], "order_item_id");
  const orderMeta = groupBy(snap["wp_wc_orders_meta"] ?? [], "order_id");
  const opByOrder = new Map(
    (snap["wp_wc_order_operational_data"] ?? []).map((r) => [str(r["order_id"]), r]),
  );
  const gtbByOrder = new Map(
    (snap["wp_gtb_bookings"] ?? [])
      .filter((b) => str(b["order_id"]) && str(b["order_id"]) !== "0")
      .map((b) => [str(b["order_id"]), b]),
  );

  const meta = (itemId: string) => {
    const m: Record<string, string> = {};
    for (const r of metaByItem.get(itemId) ?? []) m[str(r["meta_key"])] = str(r["meta_value"]);
    return m;
  };
  const metaOf = (orderId: string, key: string) =>
    str((orderMeta.get(orderId) ?? []).find((r) => str(r["meta_key"]) === key)?.["meta_value"]);

  const plan: Plan = {
    customers: [],
    bookings: [],
    items: [],
    payments: [],
    leads: [],
    coupons: [],
    blocks: [],
    warnings: [],
    totals: { paid: 0, grand: 0, mismatched: [] },
  };
  const seenCustomer = new Set<string>();

  for (const order of orders) {
    const id = str(order["id"]);
    const wpStatus = str(order["status"]);
    const status = STATUS[wpStatus];
    if (!status) {
      plan.warnings.push(`order ${id}: unknown WooCommerce status "${wpStatus}", skipped`);
      continue;
    }

    const billing = (addrByOrder.get(id) ?? []).find((a) => str(a["address_type"]) === "billing");
    const email = (str(order["billing_email"]) || str(billing?.["email"])).toLowerCase();
    if (!email) {
      plan.warnings.push(`order ${id}: no email, skipped (a customer row needs one)`);
      continue;
    }
    const name =
      `${str(billing?.["first_name"])} ${str(billing?.["last_name"])}`.trim() ||
      email.split("@")[0]!;
    if (!seenCustomer.has(email)) {
      seenCustomer.add(email);
      plan.customers.push({
        legacyId: `wp-cust-${email}`,
        name,
        email,
        phone: str(billing?.["phone"]) || null,
      });
    }

    // Walk the order's lines: one package line_item, a "Tax (13%)" fee, a surcharge fee, a coupon.
    const lines = itemsByOrder.get(id) ?? [];
    const pkgLine = lines.find((l) => str(l["order_item_type"]) === "line_item");
    if (!pkgLine) {
      plan.warnings.push(`order ${id}: no line item, skipped`);
      continue;
    }
    const pm = meta(str(pkgLine["order_item_id"]));
    const listingId = PACKAGE[str(pm["_product_id"])];
    if (!listingId) {
      plan.warnings.push(
        `order ${id} (${email}): "${str(pkgLine["order_item_name"])}" (product ${str(pm["_product_id"])}) is not a bookable package here, skipped`,
      );
      continue;
    }

    let feeTax = 0;
    let delivery = 0;
    for (const l of lines.filter((l) => str(l["order_item_type"]) === "fee")) {
      const amount = num(meta(str(l["order_item_id"]))["_fee_amount"]);
      if (/^tax/i.test(str(l["order_item_name"]))) feeTax += amount;
      else delivery += amount;
    }
    // The surcharge fee line is often absent (or titled with an empty city) while the GTB meta
    // has the figure; the meta is the one the checkout computed, so it wins.
    delivery = num(pm["_gtb_surcharge"]) || delivery;

    const couponLine = lines.find((l) => str(l["order_item_type"]) === "coupon");
    // Codes are stored uppercase here (the existing GZE50 row sets the convention).
    const couponCode = couponLine ? str(couponLine["order_item_name"]).toUpperCase() : null;
    const couponDiscount = couponLine
      ? num(meta(str(couponLine["order_item_id"]))["discount_amount"])
      : 0;
    if (couponCode && !plan.coupons.some((c) => c.code === couponCode))
      plan.coupons.push({ code: couponCode, amount: couponDiscount });
    const discount = num(opByOrder.get(id)?.["discount_total_amount"]);

    // `_line_subtotal` already includes the add-ons: GTB sold one line priced package+add-ons.
    const addonTotal = Object.keys(ADDON).reduce((t, k) => t + num(pm[k]), 0);
    const plan_ = /deposit/i.test(pm["Payment Type"] ?? "") ? "deposit" : "full";

    // On a deposit order WooCommerce's total is only the deposit, and the line item is the
    // deposit itself (e.g. $150), not the package. The rest of the event was charged on the day,
    // so the booking's real total is deposit + the event-day balance.
    const charged = money(num(order["total_amount"]));
    const subtotal = money(
      plan_ === "deposit"
        ? num(pm["_line_subtotal"]) + num(pm["_gtb_remaining_balance"])
        : num(pm["_line_subtotal"]),
    );
    const tax = money(
      plan_ === "deposit" ? num(pm["_gtb_deposit_tax"]) + num(pm["_gtb_remaining_tax"]) : feeTax,
    );
    const total = plan_ === "deposit" ? money(subtotal - discount + delivery + tax) : charged;
    const amountPaid = status === "cancelled" ? 0 : money(Math.min(charged, total));
    const pkgPrice = money(subtotal - addonTotal);

    const recomputed = money(subtotal - discount + delivery + tax);
    if (Math.abs(recomputed - total) > 0.02)
      plan.totals.mismatched.push({ order: id, ours: recomputed, wp: total });

    // Event time: GTB's row is the calendar's own record, so it wins over the display meta.
    const gtb = gtbByOrder.get(id);
    const date = str(gtb?.["booking_date"]) || str(pm["Date"]);
    const from = str(gtb?.["start_time"]) || `${str(pm["_gtb_start_24h"])}:00`;
    const to = str(gtb?.["end_time"]) || `${str(pm["_gtb_end_24h"])}:00`;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !/^\d{2}:\d{2}/.test(from) ||
      !/^\d{2}:\d{2}/.test(to)
    ) {
      plan.warnings.push(
        `order ${id} (${email}): no usable event date/time (${date} ${from}-${to}), skipped`,
      );
      continue;
    }
    const eventStart = torontoTime(date, from);
    let eventEnd = torontoTime(date, to);
    // GTB stores wall-clock times, so an event running past midnight ends the next day.
    if (eventEnd <= eventStart) eventEnd = new Date(eventEnd.getTime() + 24 * 60 * MIN);

    const legacyId = `wp-order-${id}`;
    const createdAt = new Date(`${str(order["date_created_gmt"])}Z`);
    plan.bookings.push({
      legacyId,
      customerId: email, // swapped for the real uuid at write time
      status,
      eventStart,
      eventEnd,
      address: str(pm["_gtb_event_address"]) || str(billing?.["address_1"]) || "—",
      subtotal,
      discount: money(discount),
      delivery: money(delivery),
      tax: money(tax),
      total,
      amountPaid,
      couponCode,
      couponDiscount: money(couponDiscount),
      paymentPlan: plan_,
      depositDue: plan_ === "deposit" ? charged : total,
      accessNotes: str(order["customer_note"]) || null,
      stripePaymentIntentId: metaOf(id, "_stripe_intent_id") || null,
      source: { import: "wordpress", wpOrder: id, wpStatus },
      createdAt: Number.isNaN(createdAt.getTime()) ? undefined : createdAt,
    });

    // Commission is 0: the trailer is Game Zone's own inventory and keeps 100% of revenue.
    const line = (suffix: string, lid: string, price: number) => ({
      legacyId: `wp-item-${pkgLine["order_item_id"]}${suffix}`,
      bookingId: legacyId, // swapped at write time
      listingId: lid,
      qty: 1,
      unitPrice: money(price),
      lineTotal: money(price),
      deliveryFee: 0,
      commissionRate: 0,
      commissionAmount: 0,
      approval: "confirmed" as const,
    });
    plan.items.push({ ...line("", listingId, pkgPrice), deliveryFee: money(delivery) });
    for (const [key, lid] of Object.entries(ADDON)) {
      const price = num(pm[key]);
      if (price > 0) plan.items.push(line(`-${lid}`, lid, price));
    }

    if (amountPaid > 0)
      plan.payments.push({
        bookingLegacyId: legacyId,
        amount: amountPaid,
        method: str(order["payment_method"]) || "manual",
        reference: metaOf(id, "_stripe_intent_id") || str(order["transaction_id"]) || legacyId,
      });
    plan.totals.paid += amountPaid;
    plan.totals.grand += total;

    // Only future events need the new site's calendar blocked; past ones would be dead rows.
    if (status !== "cancelled" && eventEnd >= now)
      plan.blocks.push({ bookingLegacyId: legacyId, start: eventStart, end: eventEnd, note: null });
  }

  // GTB blocks with no order are staff holding the trailer by hand (maintenance, private events).
  for (const b of snap["wp_gtb_bookings"] ?? []) {
    const orderId = str(b["order_id"]);
    if (orderId && orderId !== "0" && gtbByOrder.has(orderId)) continue;
    const date = str(b["booking_date"]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const start = torontoTime(date, str(b["start_time"]));
    let end = torontoTime(date, str(b["end_time"]));
    if (end <= start) end = new Date(end.getTime() + 24 * 60 * MIN);
    if (end < now) continue;
    plan.blocks.push({
      bookingLegacyId: null,
      start,
      end,
      note: str(b["notes"]) || `WordPress manual block (gtb #${str(b["id"])})`,
    });
  }

  for (const l of snap["wp_gtb_leads"] ?? []) {
    const email = str(l["email"]).toLowerCase();
    const name = `${str(l["first_name"])} ${str(l["last_name"])}`.trim();
    if (!email && !str(l["phone"])) continue; // nothing to contact them with
    plan.leads.push({
      legacyId: `wp-lead-${str(l["id"])}`,
      name: name || email.split("@")[0] || "—",
      email,
      phone: str(l["phone"]),
      city: str(l["city"]),
      step: STEP[str(l["step_reached"])] ?? str(l["step_reached"]),
      data: {
        import: "wordpress",
        wpStatus: str(l["status"]),
        wpStep: str(l["step_reached"]),
        wpOrder: str(l["order_id"]) || null,
        packageId: str(l["package_id"]) || null,
        duration: str(l["duration"]) || null,
        bookingDate: str(l["booking_date"]) || null,
        startTime: str(l["start_time"]) || null,
        eventAddress: str(l["event_address"]) || null,
        surcharge: str(l["surcharge"]) || null,
        addons: str(l["addons_summary"]) || null,
        paymentType: str(l["payment_type"]) || null,
      },
      createdAt: new Date(`${str(l["created_at"])}Z`),
    });
  }

  plan.totals.paid = money(plan.totals.paid);
  plan.totals.grand = money(plan.totals.grand);
  return plan;
}

function report(plan: Plan) {
  console.log("\n=== Reconciliation ===");
  console.log(`Customers (unique emails): ${plan.customers.length}`);
  console.log(`Bookings:                  ${plan.bookings.length}`);
  for (const s of ["confirmed", "completed", "cancelled"])
    console.log(`  ${s.padEnd(24)} ${plan.bookings.filter((b) => b.status === s).length}`);
  const dep = plan.bookings.filter((b) => b.paymentPlan === "deposit").length;
  console.log(`  deposit plan             ${dep}`);
  console.log(`Booking items:             ${plan.items.length}`);
  console.log(`Payments:                  ${plan.payments.length}`);
  console.log(`Leads:                     ${plan.leads.length}`);
  console.log(
    `Historic coupons:          ${plan.coupons.map((c) => `${c.code} $${c.amount}`).join(", ") || "none"}`,
  );
  console.log(
    `Calendar blocks (future):  ${plan.blocks.length} (${plan.blocks.filter((b) => !b.bookingLegacyId).length} staff blocks with no order)`,
  );
  console.log(`\nMoney (copied, never recomputed):`);
  console.log(`  order totals  $${plan.totals.grand.toFixed(2)}`);
  console.log(`  received      $${plan.totals.paid.toFixed(2)}`);
  console.log(
    `  outstanding   $${money(plan.totals.grand - plan.totals.paid).toFixed(2)} (deposit balances + cancellations)`,
  );

  if (plan.totals.mismatched.length) {
    console.log(
      `\n⚠ ${plan.totals.mismatched.length} orders where subtotal-discount+delivery+tax != the total WooCommerce stored.`,
    );
    console.log(`  The stored total is what we import; this is only a flag for the books.`);
    for (const m of plan.totals.mismatched.slice(0, 15))
      console.log(`  order ${m.order}: parts $${m.ours.toFixed(2)} vs total $${m.wp.toFixed(2)}`);
    if (plan.totals.mismatched.length > 15)
      console.log(`  ... and ${plan.totals.mismatched.length - 15} more`);
  }
  if (plan.warnings.length) {
    console.log(`\n⚠ ${plan.warnings.length} rows skipped:`);
    for (const w of plan.warnings.slice(0, 25)) console.log(`  ${w}`);
    if (plan.warnings.length > 25) console.log(`  ... and ${plan.warnings.length - 25} more`);
  }
}

async function main() {
  const snap: Snapshot = JSON.parse(readFileSync("material/wp-export.json", "utf8"));
  const plan = buildPlan(snap);
  report(plan);

  if (!apply) return console.log("\nDry run: nothing written. Rerun with --apply to write.");

  await withDb(async (db) => {
    const written = await db.transaction(async (tx) => {
      // Customers first: a rerun re-reads the ids rather than inserting duplicates.
      if (plan.customers.length)
        await tx.insert(customers).values(plan.customers).onConflictDoNothing();
      const custIds = new Map(
        (
          await tx
            .select({ id: customers.id, legacyId: customers.legacyId })
            .from(customers)
            .where(
              inArray(
                customers.legacyId,
                plan.customers.map((c) => c.legacyId),
              ),
            )
        ).map((c) => [c.legacyId!, c.id]),
      );

      // Old codes the new site never offered (gze100, mel120) go in switched off: the booking
      // history needs something to point at, but nobody can redeem them here.
      if (plan.coupons.length) {
        const have = new Map(
          (await tx.select({ code: coupons.code }).from(coupons)).map((c) => [
            c.code.toUpperCase(),
            c.code,
          ]),
        );
        const missing = plan.coupons.filter((c) => !have.has(c.code));
        if (missing.length)
          await tx
            .insert(coupons)
            .values(
              missing.map((c) => ({
                code: c.code,
                kind: "fixed",
                amount: c.amount,
                active: false,
              })),
            )
            .onConflictDoNothing();
        // Point each booking at the row that actually exists, whatever its casing.
        for (const b of plan.bookings)
          if (b.couponCode) b.couponCode = have.get(b.couponCode) ?? b.couponCode;
      }

      const bookingRows = plan.bookings.flatMap((b) => {
        const customerId = custIds.get(`wp-cust-${b.customerId}`);
        return customerId ? [{ ...b, customerId }] : [];
      });
      if (bookingRows.length) await tx.insert(bookings).values(bookingRows).onConflictDoNothing();
      const bookingIds = new Map(
        (
          await tx
            .select({ id: bookings.id, legacyId: bookings.legacyId })
            .from(bookings)
            .where(
              inArray(
                bookings.legacyId,
                plan.bookings.map((b) => b.legacyId),
              ),
            )
        ).map((b) => [b.legacyId!, b.id]),
      );

      const itemRows = plan.items.flatMap((i) => {
        const bookingId = bookingIds.get(String(i.bookingId));
        return bookingId ? [{ ...i, bookingId }] : [];
      });
      if (itemRows.length) await tx.insert(bookingItems).values(itemRows).onConflictDoNothing();

      const payRows = plan.payments.flatMap((p) => {
        const bookingId = bookingIds.get(p.bookingLegacyId);
        return bookingId
          ? [{ bookingId, amount: p.amount, method: p.method, reference: p.reference }]
          : [];
      });
      // (booking_id, reference) is unique, so a rerun re-inserts nothing.
      if (payRows.length) await tx.insert(payments).values(payRows).onConflictDoNothing();

      if (plan.leads.length) await tx.insert(leads).values(plan.leads).onConflictDoNothing();

      // Calendar blocks. Which resources a package takes is data (listing_components), not a
      // hardcoded "trailers" — same lookup the live booking path uses.
      const pkgIds = [...new Set(plan.items.map((i) => i.listingId))];
      const comps = await tx
        .select({
          listingId: listingComponents.listingId,
          resourceId: listingComponents.resourceId,
        })
        .from(listingComponents)
        .where(inArray(listingComponents.listingId, pkgIds));
      const resIds = [...new Set(comps.map((c) => c.resourceId))];
      const resRows = resIds.length
        ? await tx
            .select({
              id: resources.id,
              quantity: resources.quantity,
              buffer: resources.bufferMinutes,
              memberOf: resources.memberOf,
            })
            .from(resources)
            .where(or(inArray(resources.id, resIds), inArray(resources.memberOf, resIds)))
        : [];
      const resById = new Map(resRows.map((r) => [r.id, r]));
      const packageResources = (listingId: string) =>
        comps.filter((c) => c.listingId === listingId).map((c) => c.resourceId);

      // Only block for bookings that had no reservation yet, so a rerun doesn't stack blocks.
      const bookingIdList = [...bookingIds.values()];
      const alreadyBlocked = new Set(
        bookingIdList.length
          ? (
              await tx
                .select({ bookingId: reservations.bookingId })
                .from(reservations)
                .where(inArray(reservations.bookingId, bookingIdList))
            ).map((r) => r.bookingId)
          : [],
      );
      const existingNotes = new Set(
        (
          await tx
            .select({ note: reservations.note })
            .from(reservations)
            .where(eq(reservations.status, "blocked"))
        )
          .map((r) => r.note)
          .filter(Boolean),
      );

      // The old site ran a single trailer with no buffer, so it sold back-to-back parties. Here
      // each trailer has its own calendar, so each block is assigned to a real trailer the same
      // way a live booking is -- earliest first, preferred trailer first, nobody's time changed.
      // A day that genuinely needs both trailers gets both; one that cannot fit is reported.
      const membersOf: Record<string, string[]> = {};
      for (const r of resRows) if (r.memberOf) (membersOf[r.memberOf] ??= []).push(r.id);
      for (const ids of Object.values(membersOf)) ids.sort();

      const resvRows: (typeof reservations.$inferInsert)[] = [];
      const placed: Demand[] = [];
      const overflow: string[] = [];
      for (const block of [...plan.blocks].sort((a, b) => +a.start - +b.start)) {
        const bookingId = block.bookingLegacyId ? bookingIds.get(block.bookingLegacyId) : null;
        if (block.bookingLegacyId && (!bookingId || alreadyBlocked.has(bookingId))) continue;
        if (!block.bookingLegacyId && existingNotes.has(block.note)) continue;
        const item = block.bookingLegacyId
          ? plan.items.find((i) => i.bookingId === block.bookingLegacyId)
          : null;
        // A staff block with no order still takes a trailer: use the 2h package's resources.
        const taken = packageResources(item?.listingId ?? "truck-pkg-2h");
        const units = [...resById.values()].map((r) => ({
          id: r.id,
          quantity: r.quantity,
          bufferMinutes: r.buffer,
        }));
        for (const resourceId of taken) {
          const demand = { resourceId, qty: 1, start: block.start, end: block.end };
          const [assigned] = assignUnits(units, membersOf, [demand], placed);
          const r = resById.get(assigned!.resourceId);
          if (!r) continue;
          // Does the trailer it landed on actually have room, or is the day genuinely full?
          const clash = placed.some(
            (p) =>
              p.resourceId === assigned!.resourceId &&
              p.start < new Date(block.end.getTime() + r.buffer * MIN) &&
              new Date(p.end.getTime() + r.buffer * MIN) > block.start,
          );
          if (clash && membersOf[resourceId]?.length)
            overflow.push(
              `${block.bookingLegacyId ?? block.note}: ${block.start.toISOString()} has no free trailer`,
            );
          placed.push({ ...demand, resourceId: assigned!.resourceId });
          resvRows.push({
            bookingId,
            resourceId: assigned!.resourceId,
            qty: 1,
            blockedFrom: block.start,
            blockedTo: new Date(block.end.getTime() + r.buffer * MIN),
            exclusive: r.quantity === 1,
            status: bookingId ? "confirmed" : "blocked",
            note: block.note,
          });
        }
      }
      if (resvRows.length) await tx.insert(reservations).values(resvRows);
      if (overflow.length) {
        console.log(`\n\u26a0 ${overflow.length} bookings could not get their own trailer:`);
        for (const o of overflow) console.log(`  ${o}`);
        console.log("  These need sir to review and reassign -- no time was changed.");
      }
      const perTrailer: Record<string, number> = {};
      for (const r of resvRows) perTrailer[r.resourceId] = (perTrailer[r.resourceId] ?? 0) + 1;
      console.log("\nCalendar blocks per resource:", perTrailer);

      return {
        coupons: plan.coupons.length,
        customers: custIds.size,
        bookings: bookingRows.length,
        items: itemRows.length,
        payments: payRows.length,
        leads: plan.leads.length,
        reservations: resvRows.length,
      };
    });
    console.log("\nRows offered (already-imported ones were skipped, so a rerun changes nothing):");
    console.log(written);
  });
}

function selftest() {
  const ok = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`selftest: ${msg}`);
  };
  // Timezone: Ontario is -04:00 in July (EDT) and -05:00 in January (EST).
  ok(torontoTime("2026-07-01", "14:00:00").toISOString() === "2026-07-01T18:00:00.000Z", "EDT");
  ok(torontoTime("2026-01-01", "14:00:00").toISOString() === "2026-01-01T19:00:00.000Z", "EST");
  ok(money(0.1 + 0.2) === 0.3, "money rounds to cents");
  ok(money(429 - 50 + 50 + 62.27) === 491.27, "money adds up");
  ok(STATUS["wc-failed"] === "cancelled", "a failed payment blocks no calendar");

  // Two real order shapes from the dump.
  // Order 5209, paid in full: $429 package + $150 VR add-on sold as one $579 line, gze50 coupon,
  // $75 surcharge, $85.02 tax, total $689.02.
  // Order 7136, deposit: WooCommerce's total is only the $169.50 deposit ($150 + $19.50 tax); the
  // package balance and the $150 surcharge were settled on the event day.
  const snap: Snapshot = {
    wp_wc_orders: [
      {
        id: "1",
        type: "shop_order",
        status: "wc-processing",
        total_amount: "689.02000000",
        billing_email: "A@B.com",
        date_created_gmt: "2026-11-24 22:28:06",
        payment_method: "stripe",
        transaction_id: "ch_1",
        customer_note: "gate code 1234",
      },
      {
        id: "2",
        type: "shop_order",
        status: "wc-processing",
        total_amount: "169.50000000",
        billing_email: "a@b.com",
        date_created_gmt: "2026-11-25 16:42:16",
        payment_method: "stripe",
      },
    ],
    wp_wc_order_addresses: [
      {
        id: "1",
        order_id: "1",
        address_type: "billing",
        first_name: "Ann",
        last_name: "Lee",
        phone: "555",
        address_1: "1 Main St",
        email: "a@b.com",
      },
    ],
    wp_wc_order_operational_data: [{ order_id: "1", discount_total_amount: "50.00000000" }],
    wp_wc_orders_meta: [{ order_id: "1", meta_key: "_stripe_intent_id", meta_value: "pi_1" }],
    wp_woocommerce_order_items: [
      {
        order_item_id: "10",
        order_id: "1",
        order_item_type: "line_item",
        order_item_name: "1.5 Hours - $429",
      },
      { order_item_id: "11", order_id: "1", order_item_type: "coupon", order_item_name: "gze50" },
      { order_item_id: "12", order_id: "1", order_item_type: "fee", order_item_name: "Tax (13%)" },
      {
        order_item_id: "13",
        order_id: "1",
        order_item_type: "fee",
        order_item_name: "Distance Mileage Surcharge (Toronto)",
      },
      {
        order_item_id: "20",
        order_id: "2",
        order_item_type: "line_item",
        order_item_name: "1.5 Hours - $429",
      },
      { order_item_id: "21", order_id: "2", order_item_type: "fee", order_item_name: "Tax (13%)" },
    ],
    wp_woocommerce_order_itemmeta: [
      { order_item_id: "10", meta_key: "_product_id", meta_value: "1168" },
      { order_item_id: "10", meta_key: "_line_subtotal", meta_value: "579" },
      { order_item_id: "10", meta_key: "_gtb_surcharge", meta_value: "75" },
      { order_item_id: "10", meta_key: "_gtb_addon_vr", meta_value: "150" },
      {
        order_item_id: "10",
        meta_key: "_gtb_event_address",
        meta_value: "502 Main Street, Toronto",
      },
      { order_item_id: "10", meta_key: "Payment Type", meta_value: "Full Payment" },
      { order_item_id: "11", meta_key: "discount_amount", meta_value: "50" },
      { order_item_id: "12", meta_key: "_fee_amount", meta_value: "85.02" },
      { order_item_id: "13", meta_key: "_fee_amount", meta_value: "75" },
      { order_item_id: "20", meta_key: "_product_id", meta_value: "1168" },
      { order_item_id: "20", meta_key: "_line_subtotal", meta_value: "150" },
      { order_item_id: "20", meta_key: "_gtb_surcharge", meta_value: "150" },
      { order_item_id: "20", meta_key: "_gtb_deposit_tax", meta_value: "19.5" },
      { order_item_id: "20", meta_key: "_gtb_remaining_balance", meta_value: "279" },
      { order_item_id: "20", meta_key: "_gtb_remaining_tax", meta_value: "55.77" },
      { order_item_id: "20", meta_key: "_gtb_event_day_total", meta_value: "484.77" },
      {
        order_item_id: "20",
        meta_key: "_gtb_event_address",
        meta_value: "16 Fawcett Avenue, Whitby",
      },
      { order_item_id: "20", meta_key: "Payment Type", meta_value: "Deposit Only" },
      { order_item_id: "21", meta_key: "_fee_amount", meta_value: "19.5" },
    ],
    wp_gtb_bookings: [
      {
        id: "1",
        order_id: "1",
        product_id: "1168",
        booking_date: "2026-12-27",
        start_time: "19:30:00",
        end_time: "21:00:00",
        status: "blocked",
      },
      {
        id: "2",
        order_id: "2",
        product_id: "1168",
        booking_date: "2026-12-27",
        start_time: "14:00:00",
        end_time: "15:30:00",
        status: "blocked",
      },
      // A staff block with no order, in the future: must still block the calendar.
      {
        id: "3",
        order_id: null,
        product_id: "0",
        booking_date: "2026-12-28",
        start_time: "10:00:00",
        end_time: "12:00:00",
        status: "blocked",
        notes: "maintenance",
      },
    ],
    wp_gtb_leads: [
      {
        id: "7",
        first_name: "Bo",
        last_name: "",
        email: "bo@x.com",
        phone: "1",
        city: "Ajax",
        status: "started",
        step_reached: "step1",
        created_at: "2026-11-01 10:00:00",
      },
    ],
  };
  const p = buildPlan(snap, new Date("2026-11-26T00:00:00Z"));
  ok(p.warnings.length === 0, `no warnings, got ${JSON.stringify(p.warnings)}`);
  ok(
    p.customers.length === 1 && p.customers[0]!.email === "a@b.com",
    "one customer, email lowercased",
  );
  ok(p.bookings.length === 2, `two bookings, got ${p.bookings.length}`);
  ok(
    p.totals.mismatched.length === 0,
    `money reconciles, off on ${JSON.stringify(p.totals.mismatched)}`,
  );

  const full = p.bookings.find((b) => b.legacyId === "wp-order-1")!;
  ok(full.subtotal === 579, `add-ons are already inside the line subtotal, got ${full.subtotal}`);
  ok(full.tax === 85.02 && full.delivery === 75 && full.discount === 50, "fees split by line name");
  ok(full.total === 689.02 && full.amountPaid === 689.02, "paid in full");
  ok(full.couponCode === "GZE50" && full.couponDiscount === 50, "coupon captured, uppercased");
  ok(
    p.coupons.length === 1 && p.coupons[0]!.code === "GZE50" && p.coupons[0]!.amount === 50,
    "the coupon is collected so the booking's foreign key resolves",
  );
  ok(full.address === "502 Main Street, Toronto", "event address, not billing");
  ok(full.stripePaymentIntentId === "pi_1", "stripe intent carried over");
  ok(
    full.eventStart.toISOString() === "2026-12-28T00:30:00.000Z",
    `EST event start, got ${full.eventStart.toISOString()}`,
  );

  const dep = p.bookings.find((b) => b.legacyId === "wp-order-2")!;
  ok(dep.paymentPlan === "deposit", "deposit plan detected");
  ok(dep.subtotal === 429, `deposit line + event-day balance = the package, got ${dep.subtotal}`);
  ok(dep.tax === 75.27, `both halves of the tax, got ${dep.tax}`);
  ok(dep.total === 654.27, `the full event total, not just the deposit, got ${dep.total}`);
  ok(
    dep.amountPaid === 169.5 && dep.depositDue === 169.5,
    `only the deposit was taken, got ${dep.amountPaid}`,
  );

  const lines = p.items.filter((i) => i.bookingId === "wp-order-1");
  ok(lines.length === 2, `package + add-on lines, got ${lines.length}`);
  ok(
    lines.find((i) => i.listingId === "truck-pkg-1-5h")!.unitPrice === 429,
    "add-on split off the package price",
  );
  ok(
    lines.find((i) => i.listingId === "addon-vr")!.unitPrice === 150,
    "add-on priced from its own meta",
  );
  ok(
    p.items.every((i) => i.commissionAmount === 0),
    "no commission on own inventory",
  );
  ok(
    p.payments.length === 2 && p.payments.some((x) => x.reference === "pi_1"),
    "payment keyed on the intent",
  );
  ok(p.blocks.length === 3, `two future bookings + the staff block, got ${p.blocks.length}`);
  ok(
    p.blocks.some((x) => x.bookingLegacyId === null),
    "staff block kept",
  );
  ok(p.leads.length === 1 && p.leads[0]!.step === "contact", "lead step mapped");

  // A cancelled order keeps its money history but takes no calendar slot.
  const cancelled: Snapshot = {
    ...snap,
    wp_wc_orders: [{ ...snap["wp_wc_orders"]![0]! }],
  };
  cancelled["wp_wc_orders"]![0]!["status"] = "wc-cancelled";
  const c = buildPlan(cancelled, new Date("2026-11-26T00:00:00Z"));
  ok(c.bookings[0]!.amountPaid === 0, "a cancelled order is not counted as paid");
  ok(
    c.blocks.every((b) => b.bookingLegacyId !== "wp-order-1"),
    "a cancelled order blocks nothing",
  );

  // Rerunning the same snapshot must produce the same legacy ids: that is what makes it a no-op.
  const again = buildPlan(snap, new Date("2026-11-26T00:00:00Z"));
  ok(again.bookings[0]!.legacyId === full.legacyId, "legacy id is stable across runs");

  // A past event needs no calendar block.
  const past = buildPlan(snap, new Date("2027-01-01T00:00:00Z"));
  ok(past.blocks.length === 0, "past events are not blocked");

  console.log("selftest: all checks passed");
}

if (process.argv.includes("--selftest")) selftest();
else await main();
