// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { createHold } from "./booking.server";
import { eq } from "drizzle-orm";
import {
  bookingItems,
  categories,
  commissionRules,
  listings,
  resources,
  vendors,
} from "./db/schema";
import {
  blockAvailability,
  proposeDraft,
  unblockAvailability,
  vendorBlocks,
  vendorDecideItem,
  vendorListings,
  vendorPendingItems,
  vendorResources,
} from "./vendor.server";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values([
    { id: "gri", name: "Grand River Inflatables" },
    { id: "other", name: "Other Vendor" },
  ]);
  await db.insert(categories).values({ id: "c", name: "All" });
  await db.insert(resources).values([
    { id: "castle-1", vendorId: "gri", name: "Castle 1" },
    { id: "other-1", vendorId: "other", name: "Other" },
  ]);
  await db.insert(listings).values([
    {
      id: "castle",
      slug: "castle",
      vendorId: "gri",
      categoryId: "c",
      kind: "rental",
      status: "published",
      price: 150,
      unit: "event",
      name: "Bouncy Castle",
    },
    {
      id: "other-item",
      slug: "other-item",
      vendorId: "other",
      categoryId: "c",
      kind: "rental",
      status: "published",
      price: 50,
      unit: "event",
      name: "Someone Else's Item",
    },
  ]);
}, 60_000);

describe("vendorListings", () => {
  it("returns only this vendor's listings", async () => {
    const rows = await vendorListings(db, "gri");
    expect(rows.map((r) => r.id)).toEqual(["castle"]);
  });
});

describe("proposeDraft", () => {
  it("creates a pending draft without ever touching price", async () => {
    const draft = await proposeDraft(db, "gri", "castle", { description: "New description" });
    expect(draft.status).toBe("pending");
    expect(draft.proposedFields).toEqual({ description: "New description" });
    expect("price" in draft.proposedFields).toBe(false);
  });

  it("rejects proposing a draft for a listing that isn't the vendor's own", async () => {
    await expect(proposeDraft(db, "gri", "other-item", { description: "x" })).rejects.toThrow();
  });
});

describe("blockAvailability", () => {
  it("blocks a resource the vendor owns", async () => {
    const r = await blockAvailability(db, "gri", {
      resourceId: "castle-1",
      from: new Date("2026-12-01T00:00:00Z"),
      to: new Date("2026-12-02T00:00:00Z"),
    });
    expect(r.status).toBe("blocked");
    expect((await vendorBlocks(db, "gri")).map((b) => b.id)).toEqual([r.id]);
    expect(await vendorBlocks(db, "other")).toEqual([]);
    await expect(unblockAvailability(db, "other", r.id)).rejects.toThrow();
    await unblockAvailability(db, "gri", r.id);
    expect(await vendorBlocks(db, "gri")).toEqual([]);
  });

  it("rejects blocking a resource that isn't the vendor's own", async () => {
    await expect(
      blockAvailability(db, "gri", {
        resourceId: "other-1",
        from: new Date("2026-12-01T00:00:00Z"),
        to: new Date("2026-12-02T00:00:00Z"),
      }),
    ).rejects.toThrow();
  });
});

it("vendorResources scopes to the vendor", async () => {
  expect((await vendorResources(db, "gri")).map((r) => r.id)).toEqual(["castle-1"]);
});

describe("vendor booking approvals", () => {
  let itemId = "";
  beforeAll(async () => {
    await db.insert(commissionRules).values({ rate: 0.2 });
    const [{ booking }] = await createHold(
      db,
      {
        customer: { name: "Ana", email: "ana@example.com", phone: "555-0100" },
        start: new Date("2030-12-10T14:00:00Z"),
        end: new Date("2030-12-10T17:00:00Z"),
        address: "1 Main",
        city: "Kitchener",
        lines: [{ listingId: "castle", qty: 1 }],
      },
      { now: new Date("2030-12-01T00:00:00Z"), kmFrom: async () => 0 },
    );
    const [item] = await db
      .select({ id: bookingItems.id })
      .from(bookingItems)
      .where(eq(bookingItems.bookingId, booking.id));
    itemId = item!.id;
  }, 60_000);

  it("lists only this vendor's pending items", async () => {
    expect((await vendorPendingItems(db, "gri")).map((p) => p.id)).toContain(itemId);
    expect(await vendorPendingItems(db, "other")).toEqual([]);
  });

  it("rejects deciding an item that isn't this vendor's own", async () => {
    await expect(vendorDecideItem(db, "other", { itemId, approve: true })).rejects.toThrow();
  });

  it("lets the owning vendor approve their own item", async () => {
    const { items } = await vendorDecideItem(db, "gri", { itemId, approve: true });
    expect(items.find((i) => i.id === itemId)?.approval).toBe("confirmed");
  });
});
