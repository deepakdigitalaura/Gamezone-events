// Client-callable booking request. The client sends ids, times and contact details only;
// every price, delivery fee and availability check is redone on the server in createHold.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { withDb } from "@/server/db/client.server";
import {
  createHold,
  holdInput,
  quoteDelivery,
  suggestAlternatives,
  type HoldInput,
} from "@/server/booking.server";
import { holdDeps, holdError } from "@/server/hold-deps.server";

export type RequestBookingResult =
  | {
      ok: true;
      bookings: {
        id: string;
        status: string;
        subtotal: number;
        delivery: number;
        tax: number;
        total: number;
        holdExpiresAt: string | null;
        items: { listingId: string; approval: string }[];
      }[];
    }
  | { ok: false; error: string; alternatives?: AlternativeOffer[] };

/** §10: a time or trailer that would book; the customer picks one and sends again. */
export type AlternativeOffer = {
  start: string;
  end: string;
  swap?: { from: string; to: string; name: string };
  delivery: number;
  total: number;
};

/** Never fails the refusal itself: no offers is still a valid answer. */
const offers = (data: HoldInput) =>
  withDb((db) => suggestAlternatives(db, data, holdDeps))
    .then((alts) =>
      alts.map((a) => ({ ...a, start: a.start.toISOString(), end: a.end.toISOString() })),
    )
    .catch((e: unknown) => {
      console.error("suggestAlternatives failed", e);
      return [];
    });

export const requestBooking = createServerFn({ method: "POST" })
  .validator((raw: unknown) => holdInput.parse(raw))
  .handler(async ({ data }): Promise<RequestBookingResult> => {
    try {
      const out = await withDb((db) => createHold(db, data, holdDeps));
      return {
        ok: true,
        bookings: out.map(({ booking: b, items }) => ({
          id: b.id,
          status: b.status,
          subtotal: b.subtotal,
          delivery: b.delivery,
          tax: b.tax,
          total: b.total,
          holdExpiresAt: b.holdExpiresAt?.toISOString() ?? null,
          items: items.map((i) => ({ listingId: i.listingId, approval: i.approval })),
        })),
      };
    } catch (e) {
      const r = holdError(e);
      return r.alternatives
        ? { ok: false, error: r.error, alternatives: await offers(data) }
        : { ok: false, error: r.error };
    }
  });

/**
 * Delivery estimate for what's in the cart, from the address the customer typed. Display only —
 * createHold recomputes it at booking time. `null` = no quote yet (no address match, Maps down).
 */
export const getDeliveryQuote = createServerFn({ method: "GET" })
  .validator((raw: unknown) =>
    z
      .object({
        listingIds: z.array(z.string().max(100)).min(1).max(50),
        address: z.string().trim().min(3).max(200),
        city: z.string().trim().min(2).max(100),
      })
      .parse(raw),
  )
  .handler(async ({ data }): Promise<{ delivery: number; km: number | null } | null> => {
    try {
      return await withDb((db) => quoteDelivery(db, data, holdDeps.kmFrom, holdDeps.areasOf));
    } catch (e) {
      console.error("getDeliveryQuote failed", e);
      return null;
    }
  });
