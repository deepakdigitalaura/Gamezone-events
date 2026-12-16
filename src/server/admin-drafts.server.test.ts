// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import { decideDraft, pendingDrafts } from "./admin-drafts.server";
import { categories, listingDrafts, listings, staffEdits, users, vendors } from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values({ id: "demo", name: "Demo Partner" });
  await db.insert(categories).values({ id: "c", name: "All" });
  await db.insert(listings).values({
    id: "castle",
    slug: "castle",
    vendorId: "demo",
    categoryId: "c",
    kind: "rental",
    status: "published",
    price: 150,
    unit: "event",
    name: "Bouncy Castle",
    description: "Old description",
  });
  await db.insert(users).values({ id: "u-admin", name: "Admin", email: "a@example.com" });
}, 60_000);

const draftOf = async (description: string) =>
  (
    await db
      .insert(listingDrafts)
      .values({ listingId: "castle", vendorId: "demo", proposedFields: { description } })
      .returning()
  )[0]!;

it("merges an approved draft's description into the listing, never price, and logs it", async () => {
  const draft = await draftOf("New description");
  expect((await pendingDrafts(db)).map((d) => d.id)).toContain(draft.id);
  await decideDraft(db, draft.id, true, "u-admin");
  const [listing] = await db.select().from(listings).where(eq(listings.id, "castle"));
  expect(listing!.description).toBe("New description");
  expect(listing!.price).toBe(150);
  expect((await pendingDrafts(db)).map((d) => d.id)).not.toContain(draft.id);
  expect(await db.select().from(staffEdits)).toHaveLength(1);
  await expect(decideDraft(db, draft.id, true, "u-admin")).rejects.toThrow(/already reviewed/);
});

it("rejecting a draft leaves the listing untouched and records a note", async () => {
  const draft = await draftOf("Bad edit");
  await decideDraft(db, draft.id, false, "u-admin", "Typos, please resubmit");
  const [listing] = await db.select().from(listings).where(eq(listings.id, "castle"));
  expect(listing!.description).toBe("New description");
  const [row] = await db.select().from(listingDrafts).where(eq(listingDrafts.id, draft.id));
  expect(row).toMatchObject({ status: "rejected", note: "Typos, please resubmit" });
});
