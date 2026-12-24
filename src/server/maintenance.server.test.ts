// @vitest-environment node
// Maintenance: needs_service/damaged take a calendar out of service until every such flag
// on it is resolved; plain notes never do.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import {
  flagMaintenance,
  maintenanceItems,
  openMaintenanceLogs,
  recentReleases,
  resolveMaintenance,
} from "./maintenance.server";
import { categories, listings, resources, users, vendors } from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const active = async () =>
  (await db.select().from(resources).where(eq(resources.id, "trailer-1")))[0]!.active;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values({ id: "gze", name: "Game Zone Events" });
  await db.insert(resources).values({ id: "trailer-1", vendorId: "gze", name: "Trailer 1" });
  await db.insert(users).values({ id: "u-admin", name: "Admin", email: "a@example.com" });
}, 60_000);

it("a damaged flag takes the calendar out of service; resolving puts it back", async () => {
  await flagMaintenance(db, "trailer-1", "damaged", "Torn panel", "crew");
  expect(await active()).toBe(false);
  const [log] = await openMaintenanceLogs(db);
  expect(log).toMatchObject({ resourceId: "trailer-1", resourceName: "Trailer 1" });
  await resolveMaintenance(db, log!.id, "u-admin", "Checked");
  expect(await active()).toBe(true);
  expect(await openMaintenanceLogs(db)).toEqual([]);
  await expect(resolveMaintenance(db, log!.id, "u-admin")).rejects.toThrow();
});

it("a note never takes it out of service, and an open note doesn't keep it out", async () => {
  await flagMaintenance(db, "trailer-1", "note", "A bit dusty", "crew");
  expect(await active()).toBe(true);
  const service = await flagMaintenance(db, "trailer-1", "needs_service", "Brakes", "admin");
  expect(await active()).toBe(false);
  await resolveMaintenance(db, service.id, "u-admin", "Checked");
  expect(await active()).toBe(true);
});

it("stays out of service until the last blocking flag is resolved", async () => {
  const a = await flagMaintenance(db, "trailer-1", "needs_service", "Brake check", "admin");
  const b = await flagMaintenance(db, "trailer-1", "damaged", "Dent", "crew");
  await resolveMaintenance(db, a.id, "u-admin", "Checked");
  expect(await active()).toBe(false);
  await resolveMaintenance(db, b.id, "u-admin", "Checked");
  expect(await active()).toBe(true);
});

it("won't release a blocking flag without an inspection note, and records who released it", async () => {
  const log = await flagMaintenance(db, "trailer-1", "damaged", "Cracked TV", "crew");
  await expect(resolveMaintenance(db, log.id, "u-admin", "  ")).rejects.toThrow(/inspected/);
  expect(await active()).toBe(false);
  await resolveMaintenance(db, log.id, "u-admin", "New TV fitted, tested 30 min");
  expect(await active()).toBe(true);
  expect((await recentReleases(db))[0]).toMatchObject({
    resourceName: "Trailer 1",
    releaseNote: "New TV fitted, tested 30 min",
    by: "a@example.com",
  });
});

it("refuses an empty description or an unknown calendar", async () => {
  await expect(flagMaintenance(db, "trailer-1", "damaged", "  ", "crew")).rejects.toThrow();
  await expect(flagMaintenance(db, "nope", "damaged", "Dent", "crew")).rejects.toThrow();
});

it("lists every item with whether it can be booked, for staff to report on", async () => {
  await db.insert(resources).values({ id: "jenga", vendorId: "gze", name: "Big Jenga" });
  const log = await flagMaintenance(db, "jenga", "damaged", "Missing blocks", "admin");
  expect(await maintenanceItems(db)).toEqual([
    { id: "jenga", name: "Big Jenga", active: false },
    { id: "trailer-1", name: "Trailer 1", active: true },
  ]);
  await resolveMaintenance(db, log.id, "u-admin", "Checked");
});

it("never lists or flags the shared trailer/crew pools (that would block every trailer)", async () => {
  await db.insert(resources).values([
    { id: "trailers", vendorId: "gze", name: "Gaming trailers", quantity: 2 },
    { id: "drivers", vendorId: "gze", name: "drivers", quantity: 2 },
  ]);
  expect((await maintenanceItems(db)).map((i) => i.id)).not.toContain("trailers");
  await expect(flagMaintenance(db, "drivers", "damaged", "x", "admin")).rejects.toThrow();
});

it("a truck out of service takes one slot off the trailers pool packages reserve", async () => {
  await db.insert(categories).values({ id: "gaming-trucks", name: "Gaming trucks" });
  await db.insert(resources).values({ id: "neon", vendorId: "gze", name: "Neon" });
  await db.insert(listings).values({
    id: "neon",
    slug: "neon",
    vendorId: "gze",
    categoryId: "gaming-trucks",
    kind: "rental",
    name: "Neon",
    price: 0,
    unit: "event",
  });
  const pool = async () =>
    (await db.select().from(resources).where(eq(resources.id, "trailers")))[0]!.quantity;
  const a = await flagMaintenance(db, "neon", "damaged", "Screen", "crew");
  const b = await flagMaintenance(db, "neon", "needs_service", "Generator", "admin");
  expect(await pool()).toBe(1);
  await resolveMaintenance(db, a.id, "u-admin", "Checked");
  expect(await pool()).toBe(1);
  await resolveMaintenance(db, b.id, "u-admin", "Checked");
  expect(await pool()).toBe(2);
  const jenga = await flagMaintenance(db, "jenga", "damaged", "Not a truck", "admin");
  expect(await pool()).toBe(2);
  await resolveMaintenance(db, jenga.id, "u-admin", "Checked");
});
