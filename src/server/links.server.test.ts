// @vitest-environment node
// §15 secure links: customer sees confirmed/pending items and balance but no internal
// numbers; crew sees the brief without prices; tokens are audience-bound and expire.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { cancelBooking, createHold } from "./booking.server";
import {
  accessLinks,
  categories,
  commissionRules,
  listingComponents,
  listings,
  messages,
  resources,
  vendors,
} from "./db/schema";
import {
  crewBrief,
  customerView,
  issueLink,
  reportProblem,
  requestChange,
  setCheckin,
  crewTickTask,
  eventTasks,
  tickTask,
} from "./links.server";
import { placeOrder } from "./store.server";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const now = new Date(Date.UTC(2026, 10, 1, 12));
const at = (h: number) => new Date(Date.UTC(2026, 10, 10, h));
const opts = { now };
let bookingId = "";

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values([
    { id: "gze", name: "Game Zone Events", ownInventory: true },
    { id: "gri", name: "Grand River Inflatables" },
  ]);
  await db.insert(categories).values({ id: "c", name: "All" });
  await db.insert(resources).values({ id: "trailer-1", vendorId: "gze", name: "Trailer 1" });
  const base = { categoryId: "c", status: "published" as const, price: 100, unit: "event" };
  await db.insert(listings).values([
    {
      ...base,
      id: "t1",
      slug: "t1",
      vendorId: "gze",
      kind: "rental",
      bookingMode: "instant",
      name: "Gaming Trailer",
    },
    {
      ...base,
      id: "castle",
      slug: "castle",
      vendorId: "gri",
      kind: "rental",
      bookingMode: "request",
      name: "Bouncy Castle",
    },
    { ...base, id: "shirt", slug: "shirt", vendorId: "gze", kind: "personalized", name: "Shirt" },
  ]);
  await db.insert(listingComponents).values({ listingId: "t1", resourceId: "trailer-1" });
  await db.insert(commissionRules).values({ rate: 0.2 });
  const [{ booking }] = await createHold(
    db,
    {
      customer: { name: "Ana", email: "ana@example.com", phone: "555-0100" },
      start: at(14),
      end: at(17),
      address: "1 Main",
      city: "Kitchener",
      accessNotes: "Park in the side lot",
      lines: [
        { listingId: "t1", qty: 1 },
        { listingId: "castle", qty: 1 },
      ],
    },
    { now, kmFrom: async () => 0 },
  );
  bookingId = booking.id;
}, 60_000);

describe("customer link", () => {
  it("shows confirmed and pending items and the balance, never commission", async () => {
    const token = await issueLink(db, { bookingId }, "customer", opts);
    const view = await customerView(db, token, opts);
    expect(view?.kind).toBe("booking");
    if (view?.kind !== "booking") return;
    expect(view.items.map((i) => [i.name, i.approval]).sort()).toEqual([
      ["Bouncy Castle", "pending"],
      ["Gaming Trailer", "confirmed"],
    ]);
    expect(view.balance).toBe(view.total);
    expect(JSON.stringify(view)).not.toMatch(/commission|vendor|reservation/i);
  });

  it("is bound to its audience, can't be guessed, and expires", async () => {
    const token = await issueLink(db, { bookingId }, "customer", opts);
    expect(await crewBrief(db, token, opts)).toBeNull();
    expect(
      await customerView(db, token.slice(0, -1) + (token.endsWith("A") ? "B" : "A"), opts),
    ).toBeNull();
    expect(await customerView(db, "x", opts)).toBeNull();
    const later = new Date(at(17).getTime() + 31 * 86_400_000);
    expect(await customerView(db, token, { now: later })).toBeNull();
    // Only the hash is stored.
    const rows = await db.select().from(accessLinks);
    expect(rows.some((r) => r.tokenHash === token)).toBe(false);
  });

  it("change requests reach the team once, even on a double click", async () => {
    const token = await issueLink(db, { bookingId }, "customer", opts);
    expect(await requestChange(db, token, "Start at 3pm instead", opts)).toBe(true);
    expect(await requestChange(db, token, "Start at 3pm instead ", opts)).toBe(true);
    const sent = await db.select().from(messages).where(eq(messages.kind, "change_request"));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: "team",
      bookingId,
      payload: { message: "Start at 3pm instead" },
    });
    expect(await requestChange(db, "x".repeat(43), "hi", opts)).toBe(false);
  });

  it("works for store orders and shows the personalization request", async () => {
    const [order] = await placeOrder(
      db,
      {
        customer: { name: "Ana", email: "ana@example.com" },
        fulfilment: "pickup",
        lines: [{ listingId: "shirt", qty: 2, request: "Sam, 8" }],
      },
      opts,
    );
    const token = await issueLink(db, { storeOrderId: order.id }, "customer", opts);
    const view = await customerView(db, token, opts);
    expect(view).toMatchObject({ kind: "order", status: "quote_requested" });
    expect(view?.items).toEqual([{ name: "Shirt", qty: 2, request: "Sam, 8", lineTotal: 0 }]);
    await expect(issueLink(db, { storeOrderId: order.id }, "crew", opts)).rejects.toThrow();
  });
});

describe("crew link", () => {
  it("gives schedule, address, access, contact and equipment without prices", async () => {
    const token = await issueLink(db, { bookingId }, "crew", opts);
    const brief = await crewBrief(db, token, opts);
    expect(brief).toMatchObject({
      address: "1 Main, Kitchener",
      accessNotes: "Park in the side lot",
      contact: { name: "Ana", phone: "555-0100" },
    });
    expect(brief?.equipment.map((e) => e.name).sort()).toEqual(["Bouncy Castle", "Gaming Trailer"]);
    expect(JSON.stringify(brief)).not.toMatch(/price|total|commission|email/i);
    expect(await customerView(db, token, opts)).toBeNull();
  });

  it("persists checklist ticks and arrived/departed times, set once", async () => {
    const token = await issueLink(db, { bookingId }, "crew", opts);
    expect(await setCheckin(db, token, { checklist: { "Gaming Trailer": true } }, opts)).toBe(true);
    let brief = await crewBrief(db, token, opts);
    expect(brief?.checkin).toEqual({
      arrivedAt: null,
      departedAt: null,
      checklist: { "Gaming Trailer": true },
      tasks: {},
    });

    await setCheckin(db, token, { arrived: true }, opts);
    await setCheckin(db, token, { arrived: true }, { now: new Date(now.getTime() + 60_000) });
    await setCheckin(db, token, { checklist: { "Bouncy Castle": true } }, opts);
    brief = await crewBrief(db, token, opts);
    expect(brief?.checkin.arrivedAt).toBe(now.toISOString());
    expect(brief?.checkin.checklist).toEqual({ "Gaming Trailer": true, "Bouncy Castle": true });
    expect(await setCheckin(db, "x".repeat(43), { departed: true }, opts)).toBe(false);
  });

  it("records who/when on event tasks; crew and staff tick the same list", async () => {
    const token = await issueLink(db, { bookingId }, "crew", opts);
    const task = "Record actual arrival";
    await expect(crewTickTask(db, token, task, "  ", opts)).rejects.toThrow("name");
    await expect(tickTask(db, bookingId, "Made up", "Sam")).rejects.toThrow();
    expect(await crewTickTask(db, token, task, "Sam", opts)).toBe(true);
    await tickTask(db, bookingId, "Monitor activities and supervision", "staff@x.ca", now);
    await setCheckin(db, token, { departed: true }, opts); // doesn't wipe tasks
    expect(await eventTasks(db, bookingId)).toEqual({
      [task]: { by: "Sam", at: now.toISOString() },
      "Monitor activities and supervision": { by: "staff@x.ca", at: now.toISOString() },
    });
    await tickTask(db, bookingId, task, null);
    expect(Object.keys(await eventTasks(db, bookingId))).toEqual([
      "Monitor activities and supervision",
    ]);
  });

  it("lets crew report a problem only on this booking's units, taking it out of service", async () => {
    const token = await issueLink(db, { bookingId }, "crew", opts);
    const brief = await crewBrief(db, token, opts);
    expect(brief?.units.map((u) => u.id)).toContain("trailer-1");
    const report = { resourceId: "trailer-1", severity: "damaged" as const, description: "Dent" };
    expect(await reportProblem(db, token, report, opts)).toBe(true);
    const [r] = await db.select().from(resources).where(eq(resources.id, "trailer-1"));
    expect(r!.active).toBe(false);
    await expect(
      reportProblem(db, token, { ...report, resourceId: "someone-else" }, opts),
    ).rejects.toThrow();
    expect(await reportProblem(db, "x".repeat(43), report, opts)).toBe(false);
  });

  it("stops working once the booking is cancelled", async () => {
    const token = await issueLink(db, { bookingId }, "crew", opts);
    await cancelBooking(db, bookingId, opts);
    expect(await crewBrief(db, token, opts)).toBeNull();
  });
});
