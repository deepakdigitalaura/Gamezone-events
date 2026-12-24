// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, expect, it } from "vitest";
import { leadPipeline, revenueByMonth } from "./reports.server";
import { bookings, customers, leads, payments, refunds } from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const lead = { phone: "", email: "x@example.com", city: "" };

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
}, 60_000);

it("groups leads by form/old site and counts each stage", async () => {
  await db.insert(leads).values([
    { ...lead, name: "A", step: "group quote", stage: "won" },
    { ...lead, name: "B", step: "group quote" },
    { ...lead, name: "C", step: "date" },
    { ...lead, name: "D", step: "contact", legacyId: "wp-1", stage: "lost" },
  ]);
  expect(await leadPipeline(db)).toEqual([
    { source: "group quote", total: 2, stages: { won: 1, new: 1 } },
    { source: expect.any(String), total: 1, stages: expect.any(Object) },
    { source: expect.any(String), total: 1, stages: expect.any(Object) },
  ]);
  const rest = Object.fromEntries((await leadPipeline(db)).map((r) => [r.source, r.stages]));
  expect(rest["trailer checkout"]).toEqual({ new: 1 });
  expect(rest["old website"]).toEqual({ lost: 1 });
});

it("revenue per Toronto month is payments minus refunds, empty months are zero", async () => {
  const [c] = await db.insert(customers).values({ name: "C", email: "c@example.com" }).returning();
  const [b] = await db
    .insert(bookings)
    .values({
      customerId: c!.id,
      eventStart: new Date("2026-12-20T18:00:00Z"),
      eventEnd: new Date("2026-12-20T20:00:00Z"),
      address: "x",
      subtotal: 500,
      tax: 65,
      total: 565,
    })
    .returning();
  const [p] = await db
    .insert(payments)
    .values([
      // Dec 1 03:00 UTC is still Nov 30 in Toronto.
      {
        bookingId: b!.id,
        amount: 100,
        method: "manual",
        reference: "r1",
        createdAt: new Date("2026-12-01T03:00:00Z"),
      },
      {
        bookingId: b!.id,
        amount: 300,
        method: "manual",
        reference: "r2",
        createdAt: new Date("2026-12-10T15:00:00Z"),
      },
    ])
    .returning();
  await db.insert(refunds).values({
    bookingId: b!.id,
    paymentId: p!.id,
    amount: 50.25,
    reason: "test",
    createdAt: new Date("2026-12-11T15:00:00Z"),
  });
  const r = await revenueByMonth(db, 3, new Date("2026-12-24T12:00:00Z"));
  expect(r).toEqual([
    { month: "2026-12", paid: 300, refunded: 50.25, net: 249.75 },
    { month: "2026-11", paid: 100, refunded: 0, net: 100 },
    { month: "2026-10", paid: 0, refunded: 0, net: 0 },
  ]);
});
