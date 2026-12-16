// Client-callable address autocomplete. Google is called from the server; the key never ships.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { addressOf, suggestAddresses } from "@/server/maps.server";

const session = z.string().uuid();

/** Empty list on any failure: the field stays a plain text input, so typing still works. */
export const getAddressSuggestions = createServerFn({ method: "GET" })
  .validator((v: unknown) =>
    z
      .object({ q: z.string().trim().min(3).max(200), session, cities: z.boolean().optional() })
      .parse(v),
  )
  .handler(async ({ data }) => {
    try {
      return await suggestAddresses(data.q, data.session, data.cities);
    } catch (e) {
      console.error("getAddressSuggestions failed", e);
      return [];
    }
  });

export const getAddress = createServerFn({ method: "GET" })
  .validator((v: unknown) => z.object({ placeId: z.string().max(300), session }).parse(v))
  .handler(async ({ data }) => {
    try {
      return await addressOf(data.placeId, data.session);
    } catch (e) {
      console.error("getAddress failed", e);
      return null;
    }
  });
