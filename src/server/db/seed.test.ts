// @vitest-environment node
// The seed must make every catalog id the site sends bookable/orderable, and be rerunnable.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, expect, it } from "vitest";
import { listings, packages, storeProducts } from "@/data/catalog";
import { BookingConflict, BookingRefused, createHold } from "../booking.server";
import {
  createListing,
  partnerRows,
  recentEdits,
  saveCategory,
  savePartner,
  slugify,
  updateListing,
} from "../catalog.server";
import {
  createDispatchBase,
  deleteDispatchBase,
  dispatchBases,
  setResourceBase,
  updateDispatchBase,
} from "../dispatch.server";
import { placeOrder } from "../store.server";
import * as s from "./schema";
import { TRUCK_ADDONS, TRUCK_PACKAGES, YARD_TBD, seed } from "./seed";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const now = new Date(Date.UTC(2026, 10, 1, 12));
const at = (h: number) => new Date(Date.UTC(2026, 10, 7, h));
const deps = { now, kmFrom: async () => 10 };
const hold = (listingId: string, start = 14, end = 17) =>
  createHold(
    db,
    {
      customer: { name: "Ana", email: "ana@example.com" },
      start: at(start),
      end: at(end),
      address: "1 Main St",
      city: "Kitchener",
      lines: [{ listingId, qty: 1 }],
    },
    deps,
  );

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await seed(db);
  await seed(db); // rerun is a no-op
  await db.insert(s.users).values({ id: "staff-1", name: "Staff", email: "staff@example.com" });
}, 60_000);

it("seeds every catalog id once", async () => {
  const ids = (await db.select({ id: s.listings.id }).from(s.listings)).map((r) => r.id).sort();
  const expected = [
    ...listings.map((l) => l.slug),
    ...packages.map((p) => p.id),
    ...storeProducts.map((p) => p.id),
    ...TRUCK_PACKAGES.map((p) => p.id),
    ...TRUCK_ADDONS.map((a) => a.id),
  ].sort();
  expect(ids).toEqual(expected);
  expect(await db.select().from(s.commissionRules)).toHaveLength(1);
});

it("items we don't own are quote-only; trucks carry no commission", async () => {
  // A customer can't cart-book them at all: they go through the inquiry form.
  await expect(hold("gri-purple-castle-combo")).rejects.toBeInstanceOf(BookingRefused);
  const [{ items: truck }] = await hold("game-zone-truck-1");
  expect(truck[0]).toMatchObject({ approval: "confirmed", commissionRate: 0 });
});

it("packages and trucks share the fleet: two trucks out means no package", async () => {
  await hold("game-zone-truck-2"); // truck 1 already taken above
  await expect(hold("party-pro")).rejects.toBeInstanceOf(BookingConflict);
});

it("store products can be ordered", async () => {
  const [order] = await placeOrder(
    db,
    {
      customer: { name: "Ana", email: "ana@example.com" },
      fulfilment: "pickup",
      lines: [{ listingId: "loot-bag", qty: 1 }],
    },
    { now },
  );
  expect(order).toMatchObject({ status: "awaiting_payment", subtotal: 49 });
});

it("staff can move the yard; quotes use it, unfindable addresses are refused", async () => {
  const yard = {
    id: "gze-yard",
    baseAddress: "12 Yard Rd, Brampton, ON",
    includedKm: 30,
    perKm: 2,
    minimumFee: 0,
    contingencyPct: 15,
    setupMinutes: 30,
    teardownMinutes: 30,
  };
  const ok = { checkAddress: async () => {}, staffId: "staff-1" };
  await expect(
    updateDispatchBase(
      db,
      { ...yard, baseAddress: "nowhere at all" },
      {
        checkAddress: async () => Promise.reject(new Error("no route")),
        staffId: "staff-1",
      },
    ),
  ).rejects.toBeInstanceOf(BookingRefused);
  await expect(updateDispatchBase(db, { ...yard, id: "gone" }, ok)).rejects.toBeInstanceOf(
    BookingRefused,
  );
  expect((await dispatchBases(db))[0]!.baseAddress).toBe(YARD_TBD);

  await updateDispatchBase(db, yard, ok);
  expect((await dispatchBases(db))[0]).toMatchObject({ baseAddress: yard.baseAddress, perKm: 2 });
  const bases: string[] = [];
  await createHold(
    db,
    {
      customer: { name: "Bo", email: "bo@example.com" },
      start: at(9),
      end: at(11),
      address: "1 Main St",
      city: "Kitchener",
      lines: [{ listingId: "game-zone-truck-1", qty: 1 }],
    },
    { now, kmFrom: async (base) => (bases.push(base), 40) },
  );
  expect(bases).toContain(yard.baseAddress);
});

it("partners get their own base: their items price delivery from it", async () => {
  const ok = { checkAddress: async () => {}, staffId: "staff-1" };
  const griBase = {
    vendorId: "gri",
    name: "Cambridge yard",
    baseAddress: "5 Partner Way, Cambridge, ON",
    includedKm: 0,
    perKm: 1,
    minimumFee: 0,
    contingencyPct: 15,
    setupMinutes: 30,
    teardownMinutes: 30,
  };
  const id = await createDispatchBase(db, griBase, ok);
  await expect(createDispatchBase(db, griBase, ok)).rejects.toThrow("already has");
  const from: string[] = [];
  const [{ items }] = await createHold(
    db,
    {
      customer: { name: "Cy", email: "cy@example.com" },
      start: at(19),
      end: at(21),
      address: "1 Main St",
      city: "Kitchener",
      lines: [{ listingId: "gri-purple-castle-combo", qty: 1 }],
    },
    // Staff booking: they have the supplier's confirmation already.
    { now, staff: true, kmFrom: async (base) => (from.push(base), 10) },
  );
  expect(from).toEqual([griBase.baseAddress]);
  expect(items[0]!.deliveryFee).toBe(20); // 10 km x $1 x 2 trips
  await expect(
    setResourceBase(db, { resourceId: "game-zone-truck-1", baseId: id }, ok),
  ).rejects.toThrow("own vendor");
});

it("a base can be deleted only when no trailer uses it and the vendor keeps another", async () => {
  const ok = { checkAddress: async () => {}, staffId: "staff-1" };
  await expect(deleteDispatchBase(db, { id: "gze-yard" }, ok)).rejects.toThrow("Move");
  await expect(deleteDispatchBase(db, { id: "gri-cambridge-yard" }, ok)).rejects.toThrow(
    "at least one base",
  );
  await expect(deleteDispatchBase(db, { id: "gone" }, ok)).rejects.toBeInstanceOf(BookingRefused);
  const spare = await createDispatchBase(
    db,
    {
      vendorId: "gri",
      name: "Guelph depot",
      baseAddress: "9 Depot Rd, Guelph, ON",
      includedKm: 0,
      perKm: 1,
      minimumFee: 0,
      contingencyPct: 15,
      setupMinutes: 30,
      teardownMinutes: 30,
    },
    ok,
  );
  await deleteDispatchBase(db, { id: spare }, ok);
  expect((await dispatchBases(db)).map((b) => b.id)).not.toContain(spare);
  const [last] = await recentEdits(db);
  expect(last!.edit).toMatchObject({ entity: "dispatch_profile", entityId: spare });
  expect(last!.edit.after).toMatchObject({ baseAddress: null });
});

it("staff listing edits change what checkout charges and allows, with history", async () => {
  const [truck] = await db.select().from(s.listings).where(eq(s.listings.id, "game-zone-truck-1"));
  const edit = {
    id: truck!.id,
    name: truck!.name,
    description: truck!.description,
    price: 200,
    status: "published" as const,
    minNoticeHours: 0,
    stock: null,
    leadDays: 0,
    images: [], // same as stored: no history row for it
  };
  await updateListing(db, edit, { staffId: "staff-1" });
  const [{ items }] = await hold("game-zone-truck-1", 20, 22);
  expect(items[0]).toMatchObject({ unitPrice: 200 });

  await updateListing(db, { ...edit, status: "draft" }, { staffId: "staff-1" });
  await expect(hold("game-zone-truck-1", 20, 22)).rejects.toBeInstanceOf(BookingRefused);
  await updateListing(db, { ...edit, status: "draft" }, { staffId: "staff-1" }); // no change, no row
  await expect(
    updateListing(db, { ...edit, id: "gone" }, { staffId: "staff-1" }),
  ).rejects.toBeInstanceOf(BookingRefused);

  const history = (await recentEdits(db)).filter((r) => r.edit.entityId === truck!.id);
  expect(history.map((r) => r.edit.after)).toEqual([
    { status: "draft" },
    { price: 200, minNoticeHours: 0 },
  ]);
  expect(history[0]).toMatchObject({
    by: "staff@example.com",
    edit: { before: { status: "published" } },
  });
  expect((await recentEdits(db)).some((r) => r.edit.entity === "dispatch_profile")).toBe(true);
});

it("staff add rentals as drafts that confirm automatically once published", async () => {
  const input = {
    name: "Giant Connect Four!",
    categoryId: "yard-games",
    vendorId: "gri",
    price: 75,
    unit: "event" as const,
    description: "Four in a row, but huge.",
    imageUrl: "https://example.com/c4.jpg",
  };
  const by = { staffId: "staff-1" };
  const id = await createListing(db, input, by);
  expect(id).toBe("giant-connect-four");
  expect(slugify("  Café Cart  ")).toBe("cafe-cart");
  const [row] = await db.select().from(s.listings).where(eq(s.listings.id, id));
  expect(row).toMatchObject({ status: "draft", bookingMode: "instant", kind: "rental" });
  expect(row!.images).toEqual(["https://example.com/c4.jpg"]);
  await expect(hold(id)).rejects.toBeInstanceOf(BookingRefused); // draft

  await expect(createListing(db, input, by)).rejects.toThrow("already exists");
  await expect(createListing(db, { ...input, name: "Mine", vendorId: "nope" }, by)).rejects.toThrow(
    "owns it",
  );
  await expect(createListing(db, { ...input, name: "X1", categoryId: "nope" }, by)).rejects.toThrow(
    "category",
  );
  await expect(
    createListing(db, { ...input, imageUrl: "http://example.com/a.jpg" }, by),
  ).rejects.toThrow("https");

  await updateListing(
    db,
    {
      id,
      name: row!.name,
      description: row!.description,
      price: 75,
      status: "published",
      minNoticeHours: 0,
      stock: null,
      leadDays: 0,
      images: ["https://photos.example.com/photos/a.jpg", "https://example.com/c4.jpg"],
    },
    by,
  );
  const [{ items }] = await hold(id);
  const [edited] = await db.select().from(s.listings).where(eq(s.listings.id, id));
  expect(edited!.images[0]).toBe("https://photos.example.com/photos/a.jpg");
  expect(items[0]).toMatchObject({ approval: "confirmed", commissionRate: 0.2, unitPrice: 75 });
  // It booked against its own calendar (1 unit): the same time again is refused.
  await expect(hold(id)).rejects.toThrow();
  const created = (await recentEdits(db)).find(
    (r) => r.edit.entityId === id && !r.edit.before["status"],
  );
  expect(created?.edit.after).toMatchObject({ name: input.name, status: "draft" });

  // Rentals are priced by time: no lengths = refused; the price becomes the lowest length's.
  const booking = {
    inventory: 1,
    bufferMinutes: 60,
    openTime: "",
    closeTime: "",
    durations: [] as { minutes: number; price: number }[],
    deposit: null,
    location: null,
    autoConfirm: true,
  };
  const base = { ...row!, price: 75, stock: null, status: "published" as const, booking };
  await expect(updateListing(db, base, by)).rejects.toThrow("rental length");
  const durations = [
    { minutes: 120, price: 150 },
    { minutes: 60, price: 90 },
  ];
  await updateListing(db, { ...base, booking: { ...booking, durations } }, by);
  const [timed] = await db.select().from(s.listings).where(eq(s.listings.id, id));
  expect(timed!.price).toBe(90);
});

it("staff add categories and partners; new partner rates apply to new bookings", async () => {
  const by = { staffId: "staff-1" };
  const cat = { name: "Foam Parties", blurb: "Bubbles", imageUrl: "", sortOrder: 9 };
  expect(await saveCategory(db, cat, by)).toBe("foam-parties");
  await expect(saveCategory(db, cat, by)).rejects.toThrow("already exists");
  await saveCategory(db, { ...cat, id: "foam-parties", imageUrl: "https://x.com/f.jpg" }, by);
  const [c] = await db.select().from(s.categories).where(eq(s.categories.id, "foam-parties"));
  expect(c).toMatchObject({ blurb: "Bubbles", image: "https://x.com/f.jpg", sortOrder: 9 });

  const partner = { name: "Foam Co", contactEmail: "", commissionPct: 12.5 };
  expect(await savePartner(db, partner, by)).toBe("foam-co");
  await expect(savePartner(db, partner, by)).rejects.toThrow("already exists");
  await expect(savePartner(db, { ...partner, id: "gze" }, by)).rejects.toThrow("own");
  const listing = {
    name: "Foam Cannon",
    categoryId: "foam-parties",
    vendorId: "foam-co",
    price: 300,
    unit: "event" as const,
    description: "",
    imageUrl: "",
  };
  const id = await createListing(db, listing, by);
  const publish = { id, name: listing.name, description: "", price: 300, stock: null, images: [] };
  await updateListing(db, { ...publish, status: "published", minNoticeHours: 0, leadDays: 0 }, by);
  expect((await hold(id))[0].items[0]).toMatchObject({ commissionRate: 0.125 });

  await expect(
    savePartner(db, { ...partner, id: "foam-co", openTime: "09:00" }, by),
  ).rejects.toThrow("both");
  await expect(
    savePartner(db, { ...partner, id: "foam-co", openTime: "18:00", closeTime: "09:00" }, by),
  ).rejects.toThrow("after");
  await savePartner(
    db,
    { ...partner, id: "foam-co", commissionPct: 30, openTime: "09:00", closeTime: "18:00" },
    by,
  );
  expect((await partnerRows(db)).find((p) => p.id === "foam-co")).toMatchObject({
    commissionPct: 30,
    openTime: "09:00",
    closeTime: "18:00",
  });
  expect((await hold(id, 18, 20))[0].items[0]).toMatchObject({ commissionRate: 0.3 });
  const edits = (await recentEdits(db)).filter((r) => r.edit.entityId === "foam-co");
  expect(edits[0]!.edit).toMatchObject({
    entity: "partner",
    before: { commissionPct: 12.5 },
    after: { commissionPct: 30 },
  });
  expect(edits).toHaveLength(2); // created + rate change; nothing else changed
});
