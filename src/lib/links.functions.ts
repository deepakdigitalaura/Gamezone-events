// Client-callable wrappers for secure customer/crew links (§15).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { NotConnected, withDb } from "@/server/db/client.server";
import {
  crewBrief,
  customerView,
  reportProblem,
  requestChange,
  setCheckin,
  crewTickTask,
} from "@/server/links.server";
import { siteOrigin } from "@/server/origin.server";
import { acceptQuote, quoteView } from "@/server/quotes.server";
import { startCheckout, stripeEnabled } from "@/server/stripe.server";

type Looked<T> = { state: "ok"; view: T } | { state: "not_found" } | { state: "not_connected" };

async function look<T>(fn: Parameters<typeof withDb<T | null>>[0]): Promise<Looked<T>> {
  try {
    const view = await withDb(fn);
    return view ? { state: "ok", view } : { state: "not_found" };
  } catch (e) {
    if (e instanceof NotConnected) return { state: "not_connected" };
    throw e;
  }
}

const token = z.string().max(100);

export const getCustomerView = createServerFn({ method: "GET" })
  .validator((t: unknown) => token.parse(t))
  .handler(({ data }) => look((db) => customerView(db, data)));

export const getCrewBrief = createServerFn({ method: "GET" })
  .validator((t: unknown) => token.parse(t))
  .handler(({ data }) => look((db) => crewBrief(db, data)));

export const sendChangeRequest = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object({ token, message: z.string().max(2000) }).parse(v))
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const ok = await withDb((db) => requestChange(db, data.token, data.message));
      return ok ? { ok } : { ok, error: "This link has expired." };
    } catch (e) {
      if (e instanceof NotConnected) return { ok: false, error: "Not connected yet." };
      if (e instanceof Error && e.message === "Tell us what to change")
        return { ok: false, error: e.message };
      console.error("sendChangeRequest failed", e);
      return { ok: false, error: "We couldn't send that. Please call or email us." };
    }
  });

export const saveCheckin = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    z
      .union([
        z.object({ token, arrived: z.literal(true) }),
        z.object({ token, departed: z.literal(true) }),
        z.object({ token, checklist: z.record(z.string().max(200), z.boolean()) }),
      ])
      .parse(v),
  )
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const { token: t, ...patch } = data;
    try {
      const ok = await withDb((db) => setCheckin(db, t, patch));
      return ok ? { ok } : { ok, error: "This link has expired." };
    } catch (e) {
      if (e instanceof NotConnected) return { ok: false, error: "Not connected yet." };
      console.error("saveCheckin failed", e);
      return { ok: false, error: "Couldn't save. Check your signal and try again." };
    }
  });

export const saveCrewTask = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    z.object({ token, task: z.string().max(200), by: z.string().max(80).nullable() }).parse(v),
  )
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const ok = await withDb((db) => crewTickTask(db, data.token, data.task, data.by));
      return ok ? { ok } : { ok, error: "This link has expired." };
    } catch (e) {
      if (e instanceof NotConnected) return { ok: false, error: "Not connected yet." };
      if (e instanceof Error && e.message === "Add your name first")
        return { ok: false, error: e.message };
      console.error("saveCrewTask failed", e);
      return { ok: false, error: "Couldn't save. Check your signal and try again." };
    }
  });

export const sendProblemReport = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    z
      .object({
        token,
        resourceId: z.string().max(200),
        severity: z.enum(["note", "needs_service", "damaged"]),
        description: z.string().max(2000),
      })
      .parse(v),
  )
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    const { token: t, ...report } = data;
    try {
      const ok = await withDb((db) => reportProblem(db, t, report));
      return ok ? { ok } : { ok, error: "This link has expired." };
    } catch (e) {
      if (e instanceof NotConnected) return { ok: false, error: "Not connected yet." };
      if (
        e instanceof Error &&
        ["Say what's wrong", "That item isn't on this booking"].includes(e.message)
      )
        return { ok: false, error: e.message };
      console.error("sendProblemReport failed", e);
      return { ok: false, error: "Couldn't send that. Please call the office." };
    }
  });

export const startPayment = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object({ token }).parse(v))
  .handler(async ({ data }): Promise<{ url?: string; error?: string }> => {
    if (!stripeEnabled()) return { error: "Online payment isn't switched on yet." };
    const origin = siteOrigin();
    if (!origin) return { error: "Online payment isn't configured for this site yet." };
    try {
      return await withDb((db) => startCheckout(db, data.token, origin));
    } catch (e) {
      if (e instanceof NotConnected) return { error: "Not connected yet." };
      console.error("startPayment failed", e);
      return { error: "We couldn't start the payment. Please call or email us." };
    }
  });

export const getQuoteView = createServerFn({ method: "GET" })
  .validator((t: unknown) => token.parse(t))
  .handler(({ data }) => look((db) => quoteView(db, data)));

export const acceptQuoteFn = createServerFn({ method: "POST" })
  .validator((t: unknown) => token.parse(t))
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    try {
      await withDb((db) => acceptQuote(db, data));
      return { ok: true };
    } catch (e) {
      if (e instanceof NotConnected) return { ok: false, error: "Not connected yet." };
      console.error("acceptQuote failed", e);
      return { ok: false, error: e instanceof Error ? e.message : "We couldn't save that." };
    }
  });
