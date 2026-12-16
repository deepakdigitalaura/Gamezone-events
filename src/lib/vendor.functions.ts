// Vendor-only server functions. Every handler goes through asVendor, which checks the
// Better Auth session, role, and vendorId on the server; the client is never trusted.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";
import { NotVendor, asVendor } from "@/server/auth.server";
import { decideInput } from "@/server/booking.server";
import { NotConnected } from "@/server/db/client.server";
import {
  blockAvailability,
  blockInput,
  proposeDraft,
  proposedFieldsInput,
  unblockAvailability,
  vendorBlocks,
  vendorDecideItem,
  vendorListings,
  vendorPendingItems,
  vendorResources,
} from "@/server/vendor.server";

const headers = () => new Headers(getRequestHeaders() as HeadersInit);

export const getVendorDashboard = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await asVendor(headers(), async (db, v) => ({
      state: "ok" as const,
      listings: (await vendorListings(db, v.vendorId)).map((l) => ({
        ...l,
        draft: l.draft && { id: l.draft.id, createdAt: l.draft.createdAt.toISOString() },
      })),
      resources: (await vendorResources(db, v.vendorId)).map((r) => ({
        id: r.id,
        name: r.name,
        active: r.active,
      })),
      blocks: (await vendorBlocks(db, v.vendorId)).map((b) => ({
        ...b,
        from: b.from.toISOString(),
        to: b.to.toISOString(),
      })),
      pendingItems: (await vendorPendingItems(db, v.vendorId)).map((p) => ({
        ...p,
        // First name only: the vendor needs a who, not the customer's full identity.
        customerName: p.customerName.split(" ")[0] ?? "",
        eventStart: p.eventStart.toISOString(),
        eventEnd: p.eventEnd.toISOString(),
      })),
    }));
  } catch (e) {
    if (e instanceof NotVendor) return { state: "signed_out" as const };
    if (e instanceof NotConnected) return { state: "not_connected" as const };
    throw e;
  }
});

type Result = { ok: boolean; error?: string };

async function run(fn: Parameters<typeof asVendor>[1], fallback: string): Promise<Result> {
  try {
    await asVendor(headers(), fn);
    return { ok: true };
  } catch (e) {
    if (e instanceof NotVendor) return { ok: false, error: "Please sign in again." };
    return { ok: false, error: e instanceof Error ? e.message : fallback };
  }
}

export const proposeDraftFn = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object({ listingId: z.string() }).and(proposedFieldsInput).parse(v))
  .handler(({ data: { listingId, ...fields } }) =>
    run((db, v) => proposeDraft(db, v.vendorId, listingId, fields), "Couldn't save that."),
  );

export const blockAvailabilityFn = createServerFn({ method: "POST" })
  .validator((v: unknown) => blockInput.parse(v))
  .handler(({ data }) =>
    run((db, v) => blockAvailability(db, v.vendorId, data), "Couldn't block that date."),
  );

export const unblockAvailabilityFn = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object({ reservationId: z.string().uuid() }).parse(v))
  .handler(({ data }) =>
    run(
      (db, v) => unblockAvailability(db, v.vendorId, data.reservationId),
      "Couldn't remove that block.",
    ),
  );

export const vendorDecideItemFn = createServerFn({ method: "POST" })
  .validator((v: unknown) => decideInput.parse(v))
  .handler(({ data }) =>
    run((db, v) => vendorDecideItem(db, v.vendorId, data), "Couldn't save that decision."),
  );
