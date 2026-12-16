// @vitest-environment node
// Runs the real migrations on in-process Postgres (PGlite) to prove the DB-level
// double-booking guard. Neon runs the same SQL.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import {
  crewCheckins,
  listingDrafts,
  maintenanceLogs,
  reservations,
  resources,
  users,
  vendors,
} from "./schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const t = (h: number) => new Date(Date.UTC(2026, 10, 7, h));
const hold = (resourceId: string, from: number, to: number, exclusive = true) =>
  db.insert(reservations).values({
    resourceId,
    blockedFrom: t(from),
    blockedTo: t(to),
    exclusive,
    status: "held",
  });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values({ id: "gze", name: "Game Zone Events", ownInventory: true });
  await db.insert(resources).values([
    { id: "trailer-1", vendorId: "gze", name: "Trailer 1" },
    { id: "trailer-2", vendorId: "gze", name: "Trailer 2" },
  ]);
}, 60_000);

it("has the vendor/crew schema additions", () => {
  expect(Object.keys(listingDrafts)).toEqual(
    expect.arrayContaining(["id", "listingId", "vendorId", "proposedFields", "status"]),
  );
  expect(Object.keys(crewCheckins)).toEqual(
    expect.arrayContaining(["bookingId", "arrivedAt", "departedAt", "checklist"]),
  );
  expect(Object.keys(maintenanceLogs)).toEqual(
    expect.arrayContaining(["id", "resourceId", "severity", "resolvedAt"]),
  );
  expect(Object.keys(users)).toContain("vendorId");
});

describe("reservations overlap guard", () => {
  it("rejects a second hold on the same trailer and slot", async () => {
    await hold("trailer-1", 11, 16);
    await expect(hold("trailer-1", 14, 18)).rejects.toThrow();
  });

  it("allows back-to-back and other trailers", async () => {
    await hold("trailer-1", 16, 19);
    await hold("trailer-2", 11, 16);
  });

  it("released holds stop blocking", async () => {
    await db.update(reservations).set({ status: "released" });
    await hold("trailer-1", 12, 15);
  });
});
