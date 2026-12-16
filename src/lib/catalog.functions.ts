// Public read of staff-edited listing fields, so pages show what checkout charges.
import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import type { Accessory, LiveCatalog } from "@/data/catalog";
import { NotConnected, withDb } from "@/server/db/client.server";
import { asc, eq } from "drizzle-orm";
import { categories, listings, vendors } from "@/server/db/schema";
import { hoursOf, ladderOf } from "@/server/booking.server";

const listOf = <T>(d: Record<string, unknown>, key: string) =>
  Array.isArray(d[key]) ? (d[key] as T[]) : [];

export const getLiveListings = createServerFn({ method: "GET" }).handler(
  async (): Promise<LiveCatalog | null> => {
    try {
      return await withDb(async (db) => {
        const rows = await db
          .select({
            id: listings.id,
            name: listings.name,
            description: listings.description,
            price: listings.price,
            status: listings.status,
            kind: listings.kind,
            categoryId: listings.categoryId,
            vendorId: listings.vendorId,
            unit: listings.unit,
            images: listings.images,
            details: listings.details,
            bookingMode: listings.bookingMode,
            notice: listings.minNoticeHours,
          })
          .from(listings)
          // Drafts stay private: not even their wording reaches the browser.
          .where(eq(listings.status, "published"));
        return {
          listings: Object.fromEntries(
            rows.map(({ id, details, bookingMode, ...r }) => [
              id,
              // Only what the pages show; the rest of `details` stays server-side.
              {
                ...r,
                ladder: ladderOf({ details }),
                hours: hoursOf({ details }),
                deposit: typeof details["deposit"] === "number" ? details["deposit"] : null,
                instant: bookingMode === "instant",
                quote: bookingMode === "quote",
                specs: listOf<[string, string]>(details, "specs"),
                accessories: listOf<Accessory>(details, "accessories"),
              },
            ]),
          ),
          categories: await db
            .select({
              id: categories.id,
              name: categories.name,
              blurb: categories.blurb,
              image: categories.image,
            })
            .from(categories)
            .orderBy(asc(categories.sortOrder), asc(categories.name)),
          // Customers only ever see Game Zone Events; supplier names stay server-side.
          vendors: (
            await db.select({ id: vendors.id, own: vendors.ownInventory }).from(vendors)
          ).map((v) => ({ ...v, name: "Game Zone Events" })),
        };
      });
    } catch (e) {
      if (e instanceof NotConnected) return null;
      throw e;
    }
  },
);

export const liveListingsQuery = queryOptions({
  queryKey: ["live-listings"],
  queryFn: () => getLiveListings(),
  staleTime: 60_000,
});
