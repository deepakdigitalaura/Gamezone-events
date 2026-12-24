import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const doUnsubscribe = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object({ e: z.string().max(190), k: z.string().max(100) }).parse(v))
  .handler(async ({ data }) => {
    const { validUnsub, unsubscribe } = await import("@/server/unsubscribe.server");
    const { withDb } = await import("@/server/db/client.server");
    if (!data.e || !validUnsub(data.e, data.k)) return { ok: false };
    await withDb((db) => unsubscribe(db, data.e));
    return { ok: true };
  });
