// Server-only: secure customer and crew links (§15). A link is a random token; only its
// SHA-256 is stored. Views are explicit projections, so commission, supplier costs,
// reservations and internal notes can't leak by adding a column.
import { and, eq, gt, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { TASK_NAMES, type TaskTicks } from "../lib/event-tasks";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  accessLinks,
  bookingItems,
  bookings,
  crewCheckins,
  customers,
  listings,
  reservations,
  resources,
  storeOrderItems,
  storeOrders,
} from "./db/schema";
import { round } from "./booking.server";
import { enqueue } from "./outbox.server";
import { flagMaintenance, type Severity } from "./maintenance.server";
import { FLEET_POOLS } from "./db/seed";

type Db = PgDatabase<PgQueryResultHKT>;
type Target = { bookingId: string } | { storeOrderId: string };
const DAY = 86_400_000;

// Placeholders until the client decides (docs/client-checklist.html).
export const CUSTOMER_LINK_DAYS_AFTER = 30; // after the event, or after ordering
export const CREW_LINK_DAYS_AFTER = 1; // after the event

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const hash = async (s: string) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

/** 43-char url-safe random token; store only its hash. */
export const newToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** Creates a link and returns the raw token (shown once, e.g. put in an email). */
export async function issueLink(
  db: Db,
  target: Target,
  audience: "customer" | "crew",
  opts: { now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  let from = now;
  if ("bookingId" in target) {
    const [b] = await db.select().from(bookings).where(eq(bookings.id, target.bookingId));
    if (!b) throw new Error("No such booking");
    from = b.eventEnd;
  } else if (audience === "crew") throw new Error("Crew links are for bookings");
  const days = audience === "crew" ? CREW_LINK_DAYS_AFTER : CUSTOMER_LINK_DAYS_AFTER;
  const token = newToken();
  await db.insert(accessLinks).values({
    ...target,
    tokenHash: await hash(token),
    audience,
    expiresAt: new Date(from.getTime() + days * DAY),
  });
  return token;
}

async function resolve(db: Db, token: string, audience: "customer" | "crew", now: Date) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [link] = await db
    .select()
    .from(accessLinks)
    .where(
      and(
        eq(accessLinks.tokenHash, await hash(token)),
        eq(accessLinks.audience, audience),
        isNull(accessLinks.revokedAt),
        gt(accessLinks.expiresAt, now),
      ),
    );
  return link ?? null;
}

/** The booking a customer link points at, or null if the link is dead/an order link. */
export async function bookingIdForToken(db: Db, token: string, opts: { now?: Date } = {}) {
  const link = await resolve(db, token, "customer", opts.now ?? new Date());
  return link?.bookingId ?? null;
}

/** What the customer sees: items with Confirmed/Pending/Declined, totals and balance. */
export async function customerView(db: Db, token: string, opts: { now?: Date } = {}) {
  const link = await resolve(db, token, "customer", opts.now ?? new Date());
  if (!link) return null;

  if (link.bookingId) {
    const [b] = await db.select().from(bookings).where(eq(bookings.id, link.bookingId));
    const items = await db
      .select({
        name: listings.name,
        qty: bookingItems.qty,
        lineTotal: bookingItems.lineTotal,
        deliveryFee: bookingItems.deliveryFee,
        approval: bookingItems.approval,
      })
      .from(bookingItems)
      .innerJoin(listings, eq(listings.id, bookingItems.listingId))
      .where(eq(bookingItems.bookingId, b!.id));
    return {
      kind: "booking" as const,
      ref: `GZE-${b!.id.slice(0, 8).toUpperCase()}`,
      status: b!.status,
      eventStart: b!.eventStart,
      eventEnd: b!.eventEnd,
      address: b!.address,
      accessNotes: b!.accessNotes,
      agreementSigned: !!b!.agreementSignedAt,
      items,
      subtotal: b!.subtotal,
      discount: b!.discount,
      delivery: b!.delivery,
      tax: b!.tax,
      total: b!.total,
      amountPaid: b!.amountPaid,
      balance: round(b!.total - b!.amountPaid),
    };
  }

  const [o] = await db.select().from(storeOrders).where(eq(storeOrders.id, link.storeOrderId!));
  const items = await db
    .select({
      name: listings.name,
      qty: storeOrderItems.qty,
      request: storeOrderItems.request,
      lineTotal: storeOrderItems.lineTotal,
    })
    .from(storeOrderItems)
    .innerJoin(listings, eq(listings.id, storeOrderItems.listingId))
    .where(eq(storeOrderItems.orderId, o!.id));
  return {
    kind: "order" as const,
    status: o!.status,
    fulfilment: o!.fulfilment,
    promisedBy: o!.promisedBy,
    proofUrl: o!.proofUrl,
    items,
    subtotal: o!.subtotal,
    shipping: o!.shipping,
    tax: o!.tax,
    total: o!.total,
    amountPaid: o!.amountPaid,
    balance: round(o!.total - o!.amountPaid),
  };
}

/** Crew event brief: schedule, address, access, contact, what to bring. No prices. */
export async function crewBrief(db: Db, token: string, opts: { now?: Date } = {}) {
  const link = await resolve(db, token, "crew", opts.now ?? new Date());
  if (!link) return null;
  const [row] = await db
    .select({ b: bookings, c: customers })
    .from(bookings)
    .innerJoin(customers, eq(customers.id, bookings.customerId))
    .where(eq(bookings.id, link.bookingId!));
  const { b, c } = row!;
  if (b.status === "cancelled") return null;

  const equipment = await db
    .select({ name: listings.name, qty: bookingItems.qty })
    .from(bookingItems)
    .innerJoin(listings, eq(listings.id, bookingItems.listingId))
    .where(and(eq(bookingItems.bookingId, b.id), ne(bookingItems.approval, "declined")));
  // Store products riding along with this crew (fulfilment = event_delivery).
  const deliveries = await db
    .select({ name: listings.name, qty: storeOrderItems.qty })
    .from(storeOrderItems)
    .innerJoin(storeOrders, eq(storeOrders.id, storeOrderItems.orderId))
    .innerJoin(listings, eq(listings.id, storeOrderItems.listingId))
    .where(
      and(
        eq(storeOrders.bookingId, b.id),
        eq(storeOrders.fulfilment, "event_delivery"),
        inArray(storeOrders.status, ["paid", "in_production", "ready"]),
      ),
    );
  const [ci] = await db.select().from(crewCheckins).where(eq(crewCheckins.bookingId, b.id));
  return {
    units: await bookingUnits(db, b.id),
    eventStart: b.eventStart,
    eventEnd: b.eventEnd,
    address: b.address,
    accessNotes: b.accessNotes,
    contact: { name: c.name, phone: c.phone },
    equipment,
    deliveries,
    checkin: {
      arrivedAt: ci?.arrivedAt?.toISOString() ?? null,
      departedAt: ci?.departedAt?.toISOString() ?? null,
      checklist: ci?.checklist ?? {},
      tasks: ci?.tasks ?? {},
    },
  };
}

/** The calendars (trailers, units) this booking holds; crew can report problems on these. */
const bookingUnits = (db: Db, bookingId: string) =>
  db
    .selectDistinct({ id: resources.id, name: resources.name })
    .from(reservations)
    .innerJoin(resources, eq(resources.id, reservations.resourceId))
    .where(
      and(
        eq(reservations.bookingId, bookingId),
        inArray(reservations.status, ["held", "confirmed"]),
        notInArray(reservations.resourceId, FLEET_POOLS),
      ),
    );

/** Crew reports a problem on one of this booking's units (§ maintenance). */
export async function reportProblem(
  db: Db,
  token: string,
  report: { resourceId: string; severity: Severity; description: string },
  opts: { now?: Date } = {},
) {
  const brief = await crewBrief(db, token, opts);
  if (!brief) return false;
  if (!brief.units.some((u) => u.id === report.resourceId))
    throw new Error("That item isn't on this booking");
  await flagMaintenance(db, report.resourceId, report.severity, report.description, "crew");
  return true;
}

type CheckinPatch = { arrived: true } | { departed: true } | { checklist: Record<string, boolean> };

/** Crew ticks and arrival/departure for this link's booking. Arrived/departed are set once. */
export async function setCheckin(
  db: Db,
  token: string,
  patch: CheckinPatch,
  opts: { now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  if (!(await crewBrief(db, token, { now }))) return false; // expired, revoked or cancelled
  const link = (await resolve(db, token, "crew", now))!;
  const bookingId = link.bookingId!;
  const [old] = await db.select().from(crewCheckins).where(eq(crewCheckins.bookingId, bookingId));
  const next = {
    bookingId,
    arrivedAt: old?.arrivedAt ?? null,
    departedAt: old?.departedAt ?? null,
    checklist: old?.checklist ?? {},
  };
  if ("arrived" in patch) next.arrivedAt ??= now;
  if ("departed" in patch) next.departedAt ??= now;
  if ("checklist" in patch) next.checklist = { ...next.checklist, ...patch.checklist };
  await db
    .insert(crewCheckins)
    .values(next)
    .onConflictDoUpdate({ target: crewCheckins.bookingId, set: next });
  return true;
}

/** Event-day task ticks for a booking (staff view). */
export async function eventTasks(db: Db, bookingId: string): Promise<TaskTicks> {
  const [ci] = await db
    .select({ tasks: crewCheckins.tasks })
    .from(crewCheckins)
    .where(eq(crewCheckins.bookingId, bookingId));
  return ci?.tasks ?? {};
}

/** Ticks (by = who) or unticks (by = null) one event task; a jsonb merge, so two phones can't clobber each other. */
export async function tickTask(
  db: Db,
  bookingId: string,
  task: string,
  by: string | null,
  now = new Date(),
) {
  if (!TASK_NAMES.includes(task)) throw new Error("Unknown task");
  const who = by?.trim().slice(0, 80);
  if (by !== null && !who) throw new Error("Add your name first");
  const tick = who ? { [task]: { by: who, at: now.toISOString() } } : {};
  const json = JSON.stringify(tick);
  await db
    .insert(crewCheckins)
    .values({ bookingId, tasks: tick })
    .onConflictDoUpdate({
      target: crewCheckins.bookingId,
      set: {
        tasks: who
          ? sql`${crewCheckins.tasks} || ${json}::jsonb`
          : sql`${crewCheckins.tasks} - ${task}::text`,
      },
    });
}

/** Crew ticks an event task from their link. */
export async function crewTickTask(
  db: Db,
  token: string,
  task: string,
  by: string | null,
  opts: { now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  if (!(await crewBrief(db, token, { now }))) return false;
  const link = (await resolve(db, token, "crew", now))!;
  await tickTask(db, link.bookingId!, task, by, now);
  return true;
}

/** Customer change request from their link: goes to the team through the outbox. */
export async function requestChange(
  db: Db,
  token: string,
  message: string,
  opts: { now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  const text = message.trim();
  if (!text) throw new Error("Tell us what to change");
  if (text.length > 2000) throw new Error("Please keep it under 2000 characters");
  const link = await resolve(db, token, "customer", now);
  if (!link) return false;
  const target: Target = link.bookingId
    ? { bookingId: link.bookingId }
    : { storeOrderId: link.storeOrderId! };
  const textHash = await hash(text);
  await db.transaction((tx) =>
    enqueue(tx, {
      ...target,
      kind: "change_request",
      to: "team",
      sendAt: now,
      payload: { message: text },
      // Same text twice (double click) = one message.
      dedupeKey: `change_request:${Object.values(target)[0]}:${textHash}`,
    }),
  );
  return true;
}
