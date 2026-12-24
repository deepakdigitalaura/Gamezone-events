// Gaming trailer checkout (customer wizard + staff mode) and the staff tools behind it.
// The client sends ids, times, add-on keys, plan and coupon code only; amounts come from here.
// `staff: true` is never trusted: it runs through asStaff, which checks the session server-side.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { quotesForLeads } from "@/server/quotes.server";
import { asStaff, NotStaff } from "@/server/auth.server";
import {
  cancelHold,
  confirmHold,
  createHold,
  holdInput,
  retermsHold,
  retermsInput,
  truckSettings,
  type Db,
} from "@/server/booking.server";
import { emailEnabled, sendEmail } from "@/server/email.server";
import { dispatchDue } from "@/server/outbox.server";
import { withDb } from "@/server/db/client.server";
import { siteOrigin } from "@/server/origin.server";
import { checkoutForBooking, stripeEnabled } from "@/server/stripe.server";
import { dispatchProfiles, resources } from "@/server/db/schema";
import { holdDeps, holdError } from "@/server/hold-deps.server";
import {
  addonRulesInput,
  addonsTaken,
  availabilityLeadInput,
  blockInput,
  blockTime,
  bufferInput,
  checkoutInput,
  couponInput,
  groupLeadInput,
  leadInput,
  leadUpdate,
  listCoupons,
  listLeads,
  setLeadStage,
  setLeadSupplier,
  rentalInquiryInput,
  saveAddonRules,
  saveAvailabilityLead,
  saveCheckout,
  saveCoupon,
  saveGroupLead,
  saveContactLead,
  contactInput,
  saveLead,
  saveRentalInquiry,
  saveTruckDetails,
  saveTruckSettings,
  setBuffer,
  slotAvailability,
  truckCatalog,
  truckDetailsInput,
  truckListingDetails,
  truckSettingsInput,
  unblockTime,
  upcomingBlocks,
  updateLead,
} from "@/server/truck.server";
import { checkoutOf, LEAD_STAGES, SUPPLIER_STATUSES } from "@/lib/truck-pricing";
import { torontoTime } from "@/lib/utils";

type Fail = { ok: false; error: string };
const headers = () => new Headers(getRequestHeaders() as HeadersInit);
/** Public by default; staff mode only for a signed-in admin. */
const run = <T>(staff: boolean, fn: (db: Db) => Promise<T>) =>
  staff ? asStaff(headers(), (db) => fn(db)) : withDb(fn);
const fail = (e: unknown): Fail =>
  e instanceof NotStaff
    ? { ok: false, error: "Please sign in as staff again." }
    : { ok: false, error: holdError(e).error };
const staffFlag = { staff: z.boolean().default(false) };

/**
 * Sends the acknowledgement and staff notice just queued, instead of waiting for the daily
 * cron. Best effort: the lead is already saved, so a send failure only leaves the messages
 * in the queue for the cron / admin retry.
 * ponytail: dispatches whatever is due, not just this lead's two; fine at this volume.
 */
const sendNow =
  (db: Parameters<Parameters<typeof withDb>[0]>[0]) =>
  async <T>(saved: T) => {
    if (emailEnabled())
      await dispatchDue(db, (m) => sendEmail(db, m), { limit: 5 }).catch((e) =>
        console.error("[outbox] immediate send failed", e),
      );
    return saved;
  };

export const getTruckCatalog = createServerFn({ method: "GET" })
  .validator((v: unknown) => z.object(staffFlag).parse(v ?? {}))
  .handler(async ({ data }) => {
    try {
      return {
        ok: true as const,
        ...(await run(data.staff, (db) => truckCatalog(db, data.staff))),
      };
    } catch (e) {
      return fail(e);
    }
  });

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hm = z.string().regex(/^\d{2}:\d{2}$/);

export const getTruckSlots = createServerFn({ method: "GET" })
  .validator((v: unknown) =>
    z
      .object({
        date: ymd,
        listingId: z.string(),
        /** Other products: the length picked (trailer packages have their own). */
        minutes: z
          .number()
          .int()
          .min(30)
          .max(24 * 60)
          .optional(),
        /** Party address once the wizard has it, so unreachable starts show as taken. */
        address: z.string().trim().max(200).optional(),
        ...staffFlag,
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    try {
      const slots = await run(data.staff, (db) =>
        slotAvailability(db, data, new Date(), { driveMinutes: holdDeps.driveMinutes }),
      );
      return { ok: true as const, slots };
    } catch (e) {
      return fail(e);
    }
  });

/** Add-ons with no unit left for this package at this start time. */
export const getAddonsTaken = createServerFn({ method: "GET" })
  .validator((v: unknown) =>
    z
      .object({
        date: ymd,
        time: hm,
        minutes: z
          .number()
          .int()
          .positive()
          .max(24 * 60),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    try {
      const start = torontoTime(data.date, data.time);
      const end = new Date(start.getTime() + data.minutes * 60_000);
      return { ok: true as const, taken: await withDb((db) => addonsTaken(db, start, end)) };
    } catch (e) {
      return fail(e);
    }
  });

export const saveTruckLead = createServerFn({ method: "POST" })
  .validator((v: unknown) => leadInput.parse(v))
  .handler(async ({ data }) => {
    try {
      return { ok: true as const, ...(await withDb((db) => saveLead(db, data))) };
    } catch (e) {
      return fail(e);
    }
  });

/** A /groups quote request; shows up in Admin → Leads. */
export const saveGroupQuote = createServerFn({ method: "POST" })
  .validator((v: unknown) => groupLeadInput.parse(v))
  .handler(async ({ data }) => {
    try {
      return {
        ok: true as const,
        ...(await withDb((db) => saveGroupLead(db, data).then(sendNow(db)))),
      };
    } catch (e) {
      return fail(e);
    }
  });

/** Homepage "Check Availability" wizard; shows up in Admin → Leads as "availability check". */
export const saveAvailabilityQuote = createServerFn({ method: "POST" })
  .validator((v: unknown) => availabilityLeadInput.parse(v))
  .handler(async ({ data }) => {
    try {
      return {
        ok: true as const,
        ...(await withDb((db) => saveAvailabilityLead(db, data).then(sendNow(db)))),
      };
    } catch (e) {
      return fail(e);
    }
  });

/** /locations: the yard's fixed city travel fees + the rule for unlisted addresses (display only;
 * checkout recomputes the fee for the real address). */
export const getTravelZones = createServerFn({ method: "GET" }).handler(() =>
  withDb(async (db) => {
    const [p] = await db.select().from(dispatchProfiles).where(eq(dispatchProfiles.id, "gze-yard"));
    return {
      flatByCity: p?.flatByCity ?? {},
      perKm: p?.perKm ?? 2.5,
      minimumFee: p?.minimumFee ?? 75,
      longTripFee: p?.longTripFee ?? 250,
      longTripMinHours: p?.longTripMinHours ?? 2,
    };
  }),
);

/** The /contact form; shows up in Admin → Leads as "contact message". */
export const saveContactMessage = createServerFn({ method: "POST" })
  .validator((v: unknown) => contactInput.parse(v))
  .handler(async ({ data }) => {
    try {
      return {
        ok: true as const,
        ...(await withDb((db) => saveContactLead(db, data).then(sendNow(db)))),
      };
    } catch (e) {
      return fail(e);
    }
  });

export const saveInquiry = createServerFn({ method: "POST" })
  .validator((v: unknown) => rentalInquiryInput.parse(v))
  .handler(async ({ data }) => {
    try {
      return {
        ok: true as const,
        ...(await withDb((db) => saveRentalInquiry(db, data).then(sendNow(db)))),
      };
    } catch (e) {
      return fail(e);
    }
  });

/** Best effort: a lead that fails to update never blocks the checkout. */
export const updateTruckLead = createServerFn({ method: "POST" })
  .validator((v: unknown) => leadUpdate.parse(v))
  .handler(async ({ data }) => {
    try {
      await withDb((db) => updateLead(db, data));
    } catch (e) {
      console.error("updateTruckLead failed", e);
    }
    return { ok: true as const };
  });

type Summary = {
  id: string;
  status: string;
  subtotal: number;
  discount: number;
  couponCode: string | null;
  couponDiscount: number;
  /** Pre-tax part of `discount` that is the early full-payment saving (full payment only). */
  earlySaving: number;
  delivery: number;
  tax: number;
  total: number;
  paymentPlan: string;
  depositDue: number;
  eventStart: string;
  eventEnd: string;
  holdExpiresAt: string | null;
  /** Server clock, so the countdown doesn't trust the device's clock. */
  now: string;
};
const summary = (b: Awaited<ReturnType<typeof retermsHold>>): Summary => ({
  id: b.id,
  status: b.status,
  subtotal: b.subtotal,
  discount: b.discount,
  couponCode: b.couponCode,
  couponDiscount: b.couponDiscount,
  earlySaving: b.earlySaving,
  delivery: b.delivery,
  tax: b.tax,
  total: b.total,
  paymentPlan: b.paymentPlan,
  depositDue: b.depositDue,
  eventStart: b.eventStart.toISOString(),
  eventEnd: b.eventEnd.toISOString(),
  holdExpiresAt: b.holdExpiresAt?.toISOString() ?? null,
  now: new Date().toISOString(),
});

export type TruckHold = Summary & {
  bundleLabel: string | null;
  lines: {
    listingId: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
    approval: string;
  }[];
};

/** Review step: a real 10-minute hold priced by the server. */
export const holdTruck = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object(staffFlag).passthrough().parse(v))
  .handler(async ({ data }): Promise<({ ok: true } & TruckHold) | Fail> => {
    try {
      const input = holdInput.parse({ ...data, stage: "hold" });
      const [first] = await run(data.staff, (db) =>
        createHold(db, input, { ...holdDeps, staff: data.staff }),
      );
      return {
        ok: true,
        ...summary(first.booking),
        bundleLabel: first.bundleLabel,
        lines: first.items.map((i) => ({
          listingId: i.listingId,
          qty: i.qty,
          unitPrice: i.unitPrice,
          lineTotal: i.lineTotal,
          approval: i.approval,
        })),
      };
    } catch (e) {
      return fail(e);
    }
  });

export const retermsTruckHold = createServerFn({ method: "POST" })
  .validator((v: unknown) => retermsInput.parse(v))
  .handler(async ({ data }) => {
    try {
      return { ok: true as const, ...summary(await withDb((db) => retermsHold(db, data))) };
    } catch (e) {
      return fail(e);
    }
  });

const holdRef = z.object({ bookingId: z.string().uuid(), leadId: z.string().uuid().optional() });

export const confirmTruckHold = createServerFn({ method: "POST" })
  .validator((v: unknown) => holdRef.parse(v))
  .handler(async ({ data }) => {
    try {
      const b = await withDb(async (db) => {
        const done = await confirmHold(db, data.bookingId);
        if (data.leadId)
          await updateLead(db, { id: data.leadId, step: "booked", bookingId: done.id }).catch(
            (e: unknown) => console.error("lead update failed", e),
          );
        return done;
      });
      return { ok: true as const, ...summary(b), payUrl: await payUrlFor(b) };
    } catch (e) {
      return fail(e);
    }
  });

/**
 * Master p11/p16: the customer pays at the end of the booking, not from an emailed link.
 * Null whenever Stripe is off or the booking still needs staff approval first — the caller
 * then falls back to the "we'll send you a payment link" confirmation.
 */
async function payUrlFor(b: { id: string; status: string }): Promise<string | null> {
  if (b.status !== "awaiting_payment" || !stripeEnabled()) return null;
  const origin = siteOrigin();
  if (!origin) return null;
  try {
    const r = await withDb((db) => checkoutForBooking(db, b.id, origin));
    if ("url" in r) return r.url;
    console.error("checkoutForBooking refused", r.error);
  } catch (e) {
    // A failed Checkout must not lose a booking that is already written.
    console.error("checkoutForBooking failed", e);
  }
  return null;
}

/** Customer went back from review: frees the time now instead of in 10 minutes. */
export const cancelTruckHold = createServerFn({ method: "POST" })
  .validator((v: unknown) => holdRef.parse(v))
  .handler(async ({ data }) => {
    try {
      await withDb((db) => cancelHold(db, data.bookingId));
    } catch {
      // Already expired or cancelled: nothing left to free.
    }
    return { ok: true as const };
  });

// ---- Staff tools (admin panels).

async function leadsWithQuotes(db: Db) {
  const ls = await listLeads(db);
  const qs = await quotesForLeads(
    db,
    ls.map((l) => l.id),
  );
  return {
    leads: ls.map((l) => ({
      ...l,
      data: JSON.stringify(l.data),
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt.toISOString(),
      holdExpiresAt: l.holdExpiresAt?.toISOString() ?? null,
      quotes: qs
        .filter((q) => q.leadId === l.id)
        .map((q) => ({
          ...q,
          createdAt: q.createdAt.toISOString(),
          acceptedAt: q.acceptedAt?.toISOString() ?? null,
        })),
    })),
  };
}

const staffOnly = <T>(fn: (db: Db) => Promise<T>) =>
  asStaff(headers(), (db) => fn(db)).then(
    (v) => ({ ok: true as const, data: v }),
    (e: unknown) => fail(e),
  );

export const getTruckAdmin = createServerFn({ method: "GET" }).handler(() =>
  staffOnly(async (db) => {
    const settings = await truckSettings(db);
    return {
      settings,
      checkout: checkoutOf(settings),
      listings: await truckListingDetails(db),
      ...(await leadsWithQuotes(db)),
      coupons: (await listCoupons(db)).map((c) => ({
        ...c,
        startsAt: c.startsAt?.toISOString() ?? null,
        endsAt: c.endsAt?.toISOString() ?? null,
        createdAt: c.createdAt.toISOString(),
      })),
      blocks: (await upcomingBlocks(db)).map((b) => ({
        ...b,
        from: b.from.toISOString(),
        // Show the end staff entered, without the automatic buffer.
        to: new Date(b.to.getTime() - b.buffer * 60_000).toISOString(),
      })),
      resources: await db
        .select({
          id: resources.id,
          name: resources.name,
          quantity: resources.quantity,
          bufferMinutes: resources.bufferMinutes,
        })
        .from(resources)
        .orderBy(resources.name),
      packages: (await truckCatalog(db, true)).packages.map((p) => ({ id: p.id, name: p.name })),
    };
  }),
);

export const saveTruckCheckout = createServerFn({ method: "POST" })
  .validator((v: unknown) => checkoutInput.parse(v))
  .handler(({ data }) => staffOnly((db) => saveCheckout(db, data).then(() => null)));

export const saveTruckAddonRules = createServerFn({ method: "POST" })
  .validator((v: unknown) => addonRulesInput.parse(v))
  .handler(({ data }) => staffOnly((db) => saveAddonRules(db, data).then(() => null)));

export const saveTruckListingDetails = createServerFn({ method: "POST" })
  .validator((v: unknown) => truckDetailsInput.parse(v))
  .handler(({ data }) => staffOnly((db) => saveTruckDetails(db, data).then(() => null)));

export const saveTruckCoupon = createServerFn({ method: "POST" })
  .validator((v: unknown) => couponInput.parse(v))
  .handler(({ data }) => staffOnly((db) => saveCoupon(db, data).then(() => null)));

export const saveTruckSlots = createServerFn({ method: "POST" })
  .validator((v: unknown) => truckSettingsInput.parse(v))
  .handler(({ data }) => staffOnly((db) => saveTruckSettings(db, data)));

export const saveTruckBuffer = createServerFn({ method: "POST" })
  .validator((v: unknown) => bufferInput.parse(v))
  .handler(({ data }) => staffOnly((db) => setBuffer(db, data).then(() => null)));

export const blockTruckTime = createServerFn({ method: "POST" })
  .validator((v: unknown) => blockInput.parse(v))
  .handler(({ data }) => staffOnly((db) => blockTime(db, data).then(() => null)));

export const unblockTruckTime = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(({ data }) => staffOnly((db) => unblockTime(db, data.id).then(() => null)));

export const saveLeadStage = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    z.object({ id: z.string().uuid(), stage: z.enum(LEAD_STAGES) }).parse(v),
  )
  .handler(({ data }) => staffOnly((db) => setLeadStage(db, data.id, data.stage).then(() => null)));

export const saveLeadSupplier = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        supplierStatus: z.enum(SUPPLIER_STATUSES),
        holdExpiresAt: z.string().datetime({ offset: true }).nullable(),
        supplierCost: z.number().nonnegative().max(100_000).nullable(),
      })
      .parse(v),
  )
  .handler(({ data }) =>
    staffOnly((db) =>
      setLeadSupplier(db, data.id, {
        supplierStatus: data.supplierStatus,
        holdExpiresAt: data.holdExpiresAt ? new Date(data.holdExpiresAt) : null,
        supplierCost: data.supplierCost,
      }).then(() => null),
    ),
  );
