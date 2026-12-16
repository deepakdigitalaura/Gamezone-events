// Client-callable wrappers around the store core. Prices come only from the DB, never the client.
import { createServerFn } from "@tanstack/react-start";
import { ZodError } from "zod";
import { NotConnected, withDb } from "@/server/db/client.server";
import { orderInput, OutOfStock, placeOrder } from "@/server/store.server";

export type PlaceOrderResult =
  | {
      ok: true;
      orders: {
        id: string;
        status: string;
        subtotal: number | null;
        shipping: number | null;
        tax: number | null;
        total: number | null;
        holdExpiresAt: string | null;
      }[];
    }
  | { ok: false; error: string };

export const placeStoreOrder = createServerFn({ method: "POST" })
  .validator((raw: unknown) => orderInput.parse(raw))
  .handler(async ({ data }): Promise<PlaceOrderResult> => {
    try {
      const orders = await withDb((db) => placeOrder(db, data));
      return {
        ok: true,
        orders: orders.map((o) => ({
          id: o.id,
          status: o.status,
          subtotal: o.subtotal,
          shipping: o.shipping,
          tax: o.tax,
          total: o.total,
          holdExpiresAt: o.holdExpiresAt?.toISOString() ?? null,
        })),
      };
    } catch (e) {
      if (e instanceof NotConnected)
        return {
          ok: false,
          error: "Online ordering isn't connected yet. Please call or email us.",
        };
      if (e instanceof OutOfStock)
        return { ok: false, error: "Sorry, one of these items just sold out." };
      if (e instanceof ZodError)
        return { ok: false, error: e.issues[0]?.message ?? "Invalid order" };
      console.error("placeStoreOrder failed", e);
      return { ok: false, error: "We couldn't place this order. Please try again." };
    }
  });
