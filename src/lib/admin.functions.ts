// Staff-only server functions. Every handler goes through asStaff, which checks the
// Better Auth session and role on the server; the client is never trusted for this.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { eventTasks, issueLink, tickTask } from "@/server/links.server";
import type { TaskTicks } from "@/lib/event-tasks";
import { siteOrigin } from "@/server/origin.server";
import { createQuote, quoteBlocksPayment, quoteInput } from "@/server/quotes.server";
import { z } from "zod";
import { NotStaff, asStaff } from "@/server/auth.server";
import {
  approvalQueue,
  approveBooking,
  bookingsBySource,
  cancelBooking,
  refundAndCancel,
  refundInput,
  markBookingPaid,
  paymentLedger,
  markPaidInput,
  decideInput,
  decideItem,
  rescheduleBooking,
  rescheduleInput,
  extraGapInput,
  setExtraGap,
} from "@/server/booking.server";
import { refundStripe } from "@/server/stripe.server";
import { ordersBySource } from "@/server/store.server";
import {
  categoryInput,
  createListing,
  listingChoices,
  listingInput,
  itemResourceId,
  listingResources,
  listingRows,
  newListingInput,
  partnerInput,
  recentEdits,
  saveCategory,
  savePartner,
  updateListing,
} from "@/server/catalog.server";
import { NotConnected } from "@/server/db/client.server";
import {
  allVendors,
  basedResources,
  createDispatchBase,
  deleteBaseInput,
  deleteDispatchBase,
  dispatchBases,
  dispatchInput,
  newDispatchInput,
  resourceBaseInput,
  setResourceBase,
  updateDispatchBase,
} from "@/server/dispatch.server";
import { drive, driveMinutes } from "@/server/maps.server";
import { dispatchProfiles } from "@/server/db/schema";
import { TRAILER_CATEGORIES } from "@/server/booking.server";
import { failedMessages, retryMessage } from "@/server/outbox.server";
import { PhotoRefused, photosConnected, putPhoto } from "@/server/r2.server";
import { decideDraft, pendingDrafts } from "@/server/admin-drafts.server";
import {
  flagMaintenance,
  maintenanceItems,
  openMaintenanceLogs,
  recentReleases,
  resolveMaintenance,
} from "@/server/maintenance.server";
import { leadPipeline, revenueByMonth } from "@/server/reports.server";
import { addTask, deleteTask, listTasks, setTaskDone } from "@/server/tasks.server";

type Db = Parameters<Parameters<typeof asStaff>[1]>[0];

const headers = () => new Headers(getRequestHeaders() as HeadersInit);

const queueOf = async (db: Db, status: Parameters<typeof approvalQueue>[1]) =>
  (await approvalQueue(db, status)).map(({ booking: b, customer: c, items }) => ({
    id: b.id,
    status: b.status,
    eventStart: b.eventStart.toISOString(),
    eventEnd: b.eventEnd.toISOString(),
    address: b.address,
    holdExpiresAt: b.holdExpiresAt?.toISOString() ?? null,
    total: b.total,
    amountPaid: b.amountPaid,
    customer: { name: c.name, email: c.email, phone: c.phone },
    items,
  }));

/** Products with their booking settings; `booking` is null for trailer packages (own panels). */
async function listingsForAdmin(db: Db) {
  const cals = await listingResources(db);
  const bases = await db.select().from(dispatchProfiles);
  return (await listingRows(db)).map((l) => {
    const mine = cals.filter((c) => c.listingId === l.id);
    const cal = mine.find((c) => c.id === itemResourceId(l.id));
    const base = bases.find((b) => b.id === cal?.dispatchProfileId);
    const d = l.details;
    const hours = d["hours"] as { open: string; close: string } | undefined;
    return {
      id: l.id,
      kind: l.kind,
      name: l.name,
      description: l.description,
      price: l.price,
      unit: l.unit,
      status: l.status,
      minNoticeHours: l.minNoticeHours,
      stock: l.stock,
      leadDays: l.leadDays,
      images: l.images,
      vendorId: l.vendorId,
      categoryId: l.categoryId,
      booking:
        TRAILER_CATEGORIES.includes(l.categoryId) || mine.some((c) => c.id !== itemResourceId(l.id))
          ? null
          : {
              /** False until the first save makes the product's calendar. */
              hasCalendar: !!cal,
              inventory: cal?.quantity ?? 1,
              bufferMinutes: cal?.bufferMinutes ?? 60,
              openTime: hours?.open ?? "",
              closeTime: hours?.close ?? "",
              durations: (d["durations"] as { minutes: number; price: number }[]) ?? [],
              deposit: typeof d["deposit"] === "number" ? d["deposit"] : null,
              location: base
                ? {
                    /** False = a shared base (e.g. the supplier's), not this product's own. */
                    own: base.id === itemResourceId(l.id),
                    name: base.name,
                    address: base.baseAddress,
                    lat: base.lat,
                    lng: base.lng,
                    includedKm: base.includedKm,
                    perKm: base.perKm,
                    minimumFee: base.minimumFee,
                  }
                : null,
              autoConfirm: l.bookingMode === "instant",
              quoteOnly: l.bookingMode === "quote",
            },
    };
  });
}

/** §16: merges booking + store-order source breakdowns into one source/campaign report. */
async function sourceReport(db: Db) {
  const rows = [...(await bookingsBySource(db)), ...(await ordersBySource(db))];
  const by = new Map<
    string,
    { source: string; campaign: string | null; count: number; revenue: number }
  >();
  for (const r of rows) {
    const key = `${r.source}::${r.campaign ?? ""}`;
    const prev = by.get(key);
    by.set(key, {
      source: r.source,
      campaign: r.campaign,
      count: (prev?.count ?? 0) + r.count,
      revenue: (prev?.revenue ?? 0) + r.revenue,
    });
  }
  return [...by.values()]
    .map((r) => ({ ...r, aov: r.count ? Math.round((r.revenue / r.count) * 100) / 100 : 0 }))
    .sort((a, b) => b.revenue - a.revenue);
}

export const getApprovalQueue = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await asStaff(headers(), async (db) => ({
      state: "ok" as const,
      queue: await queueOf(db, "pending_approval"),
      awaitingPayment: await queueOf(db, "awaiting_payment"),
      confirmed: await queueOf(db, "confirmed"),
      bases: (await dispatchBases(db)).map((p) => ({
        id: p.id,
        name: p.name,
        vendorId: p.vendorId,
        vendorName: p.vendorName,
        baseAddress: p.baseAddress,
        includedKm: p.includedKm,
        perKm: p.perKm,
        minimumFee: p.minimumFee,
        contingencyPct: p.contingencyPct,
        setupMinutes: p.setupMinutes,
        teardownMinutes: p.teardownMinutes,
        reviewOverKm: p.reviewOverKm,
        maxKm: p.maxKm,
        longTripFee: p.longTripFee,
        longTripMinHours: p.longTripMinHours,
      })),
      basedResources: await basedResources(db),
      allVendors: await allVendors(db),
      photos: photosConnected(),
      // Only set/not-set flags reach the browser, never the values.
      connections: {
        Database: true,
        "Stripe payments":
          !!process.env["STRIPE_SECRET_KEY"] && !!process.env["STRIPE_WEBHOOK_SECRET"],
        "Email (Resend)": !!process.env["RESEND_API_KEY"] && !!process.env["EMAIL_FROM"],
        "Google Maps": !!process.env["GOOGLE_MAPS_API_KEY"],
        "Daily messages (cron)": !!process.env["CRON_SECRET"],
        "Photo uploads": photosConnected(),
      },
      listings: await listingsForAdmin(db),
      payments: await paymentLedger(db),
      sources: await sourceReport(db),
      pipeline: await leadPipeline(db),
      revenue: await revenueByMonth(db),
      choices: await listingChoices(db),
      edits: (await recentEdits(db)).map(({ edit: e, by }) => ({
        id: e.id,
        by,
        entity: e.entity,
        entityId: e.entityId,
        before: JSON.stringify(e.before),
        after: JSON.stringify(e.after),
        at: e.createdAt.toISOString(),
      })),
      drafts: (await pendingDrafts(db)).map((d) => ({
        ...d,
        proposedFields: d.proposedFields as { description?: string; images?: string[] },
        createdAt: d.createdAt.toISOString(),
      })),
      maintenanceItems: await maintenanceItems(db),
      maintenance: (await openMaintenanceLogs(db)).map((m) => ({
        ...m,
        reportedAt: m.reportedAt.toISOString(),
      })),
      releases: (await recentReleases(db)).map((r) => ({
        ...r,
        resolvedAt: r.resolvedAt!.toISOString(),
      })),
      tasks: (await listTasks(db)).map((t) => ({ ...t, doneAt: t.doneAt?.toISOString() ?? null })),
      failed: (await failedMessages(db)).map((m) => ({
        id: m.id,
        kind: m.kind,
        to: m.to,
        bookingId: m.bookingId,
        storeOrderId: m.storeOrderId,
        attempts: m.attempts,
        lastError: m.lastError,
        sendAt: m.sendAt.toISOString(),
      })),
    }));
  } catch (e) {
    if (e instanceof NotStaff) return { state: "signed_out" as const };
    if (e instanceof NotConnected) return { state: "not_connected" as const };
    throw e;
  }
});

export const decidePartnerItem = createServerFn({ method: "POST" })
  .validator((raw: unknown) => decideInput.parse(raw))
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    try {
      await asStaff(headers(), (db) => decideItem(db, data));
      return { ok: true };
    } catch (e) {
      if (e instanceof NotStaff) return { ok: false, error: "Please sign in again." };
      console.error("decidePartnerItem failed", e);
      return { ok: false, error: e instanceof Error ? e.message : "Couldn't save that decision." };
    }
  });

type Result = { ok: boolean; error?: string };

/** Runs a staff action; business-rule refusals come back as the error text. */
const staffAction = async (what: string, fn: Parameters<typeof asStaff>[1]): Promise<Result> => {
  try {
    await asStaff(headers(), fn);
    return { ok: true };
  } catch (e) {
    if (e instanceof NotStaff) return { ok: false, error: "Please sign in again." };
    console.error(`${what} failed`, e);
    // 23P01 = the reservations exclusion constraint: another booking took that time.
    const pg = e as { code?: string; cause?: { code?: string } };
    if ((pg.cause ?? pg).code === "23P01")
      return { ok: false, error: "That time is already booked." };
    return { ok: false, error: e instanceof Error ? e.message : `Couldn't ${what}.` };
  }
};

const idInput = z.object({ id: z.string().uuid() });

export const decideDraftFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) =>
    z
      .object({ id: z.string().uuid(), approve: z.boolean(), note: z.string().max(500).optional() })
      .parse(raw),
  )
  .handler(({ data }) =>
    staffAction("save that decision", (db, staff) =>
      decideDraft(db, data.id, data.approve, staff.id, data.note),
    ),
  );

export const reportMaintenanceFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) =>
    z
      .object({
        resourceId: z.string().min(1).max(200),
        severity: z.enum(["note", "needs_service", "damaged"]),
        description: z.string().max(2000),
      })
      .parse(raw),
  )
  .handler(({ data }) =>
    staffAction("save that report", (db) =>
      flagMaintenance(db, data.resourceId, data.severity, data.description, "admin"),
    ),
  );

export const resolveMaintenanceFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idInput.extend({ note: z.string().max(2000).optional() }).parse(raw))
  .handler(({ data }) =>
    staffAction("resolve that", (db, staff) =>
      resolveMaintenance(db, data.id, staff.id, data.note),
    ),
  );

export const cancelBookingFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idInput.parse(raw))
  .handler(({ data }) => staffAction("cancel booking", (db) => cancelBooking(db, data.id)));

export const refundBookingFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => refundInput.parse(raw))
  .handler(({ data }) =>
    staffAction("refund booking", (db, staff) =>
      refundAndCancel(db, data, { staffId: staff.id, refundStripe }),
    ),
  );

export const rescheduleBookingFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => rescheduleInput.parse(raw))
  .handler(({ data }) =>
    staffAction("reschedule booking", (db) => rescheduleBooking(db, data, { driveMinutes })),
  );

export const extraGapFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => extraGapInput.parse(raw))
  .handler(({ data }) => staffAction("set extra gap", (db) => setExtraGap(db, data)));

export const eventTasksFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idInput.parse(raw))
  .handler(async ({ data }): Promise<{ tasks?: TaskTicks; error?: string }> => {
    try {
      return { tasks: await asStaff(headers(), (db) => eventTasks(db, data.id)) };
    } catch (e) {
      if (e instanceof NotStaff) return { error: "Please sign in again." };
      console.error("load event tasks failed", e);
      return { error: "Couldn't load the checklist." };
    }
  });

export const tickTaskFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) =>
    z.object({ id: z.string().uuid(), task: z.string().max(200), done: z.boolean() }).parse(raw),
  )
  .handler(({ data }) =>
    staffAction("save that task", (db, staff) =>
      tickTask(db, data.id, data.task, data.done ? staff.email : null),
    ),
  );

export const retryMessageFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idInput.parse(raw))
  .handler(({ data }) => staffAction("retry message", (db) => retryMessage(db, data.id)));

/**
 * A fresh customer link for this booking: where they see their items and (once Stripe is
 * on) pay. The raw token is shown once here, so staff can text or email it.
 */
export const paymentLinkFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idInput.parse(raw))
  .handler(async ({ data }): Promise<Result & { url?: string }> => {
    try {
      const r = await asStaff(headers(), async (db) => {
        const blocked = await quoteBlocksPayment(db, data.id);
        if (blocked) return { blocked };
        return { token: await issueLink(db, { bookingId: data.id }, "customer") };
      });
      if ("blocked" in r) return { ok: false, error: r.blocked };
      return { ok: true, url: `${siteOrigin()}/b/${r.token}` };
    } catch (e) {
      if (e instanceof NotStaff) return { ok: false, error: "Please sign in again." };
      console.error("make payment link failed", e);
      return { ok: false, error: "Couldn't make that link." };
    }
  });

/** Sends quote version N+1 for a lead; the link is shown once for staff to send. */
export const createQuoteFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => quoteInput.parse(raw))
  .handler(async ({ data }): Promise<Result & { url?: string; version?: number }> => {
    try {
      const q = await asStaff(headers(), (db, staff) =>
        createQuote(db, data, { staffId: staff.id }),
      );
      return { ok: true, url: `${siteOrigin()}/q/${q.token}`, version: q.version };
    } catch (e) {
      if (e instanceof NotStaff) return { ok: false, error: "Please sign in again." };
      console.error("create quote failed", e);
      return { ok: false, error: e instanceof Error ? e.message : "Couldn't save that quote." };
    }
  });

export const markPaidFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => markPaidInput.parse(raw))
  .handler(({ data }) =>
    staffAction("record payment", (db, staff) => markBookingPaid(db, data, { staffId: staff.id })),
  );

/** Staff sign-off on a paid booking: pending_approval -> confirmed. */
export const approveBookingFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idInput.parse(raw))
  .handler(({ data }) => staffAction("approve booking", (db) => approveBooking(db, data.id)));

export const updateDispatchBaseFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => dispatchInput.parse(raw))
  .handler(({ data }) =>
    staffAction("save dispatch base", (db, staff) =>
      // A route from the address to itself only exists if Google can place it.
      updateDispatchBase(db, data, { checkAddress: (a) => drive(a, a), staffId: staff.id }),
    ),
  );

export const createDispatchBaseFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => newDispatchInput.parse(raw))
  .handler(({ data }) =>
    staffAction("add dispatch base", (db, staff) =>
      createDispatchBase(db, data, { checkAddress: (a) => drive(a, a), staffId: staff.id }),
    ),
  );

export const deleteDispatchBaseFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => deleteBaseInput.parse(raw))
  .handler(({ data }) =>
    staffAction("delete dispatch base", (db, staff) =>
      deleteDispatchBase(db, data, { staffId: staff.id }),
    ),
  );

export const setResourceBaseFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => resourceBaseInput.parse(raw))
  .handler(({ data }) =>
    staffAction("move trailer base", (db, staff) =>
      setResourceBase(db, data, { staffId: staff.id }),
    ),
  );

export const updateListingFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => listingInput.parse(raw))
  .handler(({ data }) =>
    staffAction("save listing", (db, staff) =>
      updateListing(db, data, { staffId: staff.id, checkAddress: (a) => drive(a, a) }),
    ),
  );

export const createListingFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => newListingInput.parse(raw))
  .handler(({ data }) =>
    staffAction("add listing", (db, staff) => createListing(db, data, { staffId: staff.id })),
  );

export const saveCategoryFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => categoryInput.parse(raw))
  .handler(({ data }) =>
    staffAction("save category", (db, staff) => saveCategory(db, data, { staffId: staff.id })),
  );

export const savePartnerFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => partnerInput.parse(raw))
  .handler(({ data }) =>
    staffAction("save partner", (db, staff) => savePartner(db, data, { staffId: staff.id })),
  );

/** Staff upload a photo (multipart form field "file"); returns its public URL to save. */
export const uploadPhotoFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => {
    const file = raw instanceof FormData ? raw.get("file") : null;
    if (!(file instanceof File)) throw new Error("No photo was sent.");
    return file;
  })
  .handler(async ({ data }): Promise<Result & { url?: string }> => {
    try {
      return { ok: true, url: await asStaff(headers(), () => putPhoto(data)) };
    } catch (e) {
      if (e instanceof NotStaff) return { ok: false, error: "Please sign in again." };
      if (e instanceof PhotoRefused) return { ok: false, error: e.message };
      console.error("photo upload failed", e);
      return { ok: false, error: "Couldn't upload that photo." };
    }
  });

export const addTaskFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) =>
    z
      .object({
        title: z.string().max(300),
        owner: z.string().max(100),
        dueOn: z.string().date().nullable(),
      })
      .parse(raw),
  )
  .handler(({ data }) => staffAction("add that task", (db) => addTask(db, data)));

export const taskDoneFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idInput.extend({ done: z.boolean() }).parse(raw))
  .handler(({ data }) =>
    staffAction("update that task", (db, staff) => setTaskDone(db, data.id, data.done, staff.id)),
  );

export const deleteTaskFn = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idInput.parse(raw))
  .handler(({ data }) => staffAction("delete that task", (db) => deleteTask(db, data.id)));
