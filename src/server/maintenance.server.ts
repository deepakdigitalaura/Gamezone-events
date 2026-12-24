// Server-only: maintenance flags on calendars (resources). needs_service/damaged switch
// resources.active off, which lockAndCheck already refuses, so no new booking can take it
// until staff resolve every blocking flag on it. Notes are just notes. A truck out of service
// also takes one slot off the shared "trailers" pool, so packages can't overbook the others.
import { and, asc, desc, eq, isNotNull, isNull, ne, notInArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { listings, maintenanceLogs, resources, users } from "./db/schema";
import { BookingRefused } from "./booking.server";
import { FLEET_POOLS } from "./db/seed";

type Db = PgDatabase<PgQueryResultHKT>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Severity = (typeof maintenanceLogs.$inferSelect)["severity"];

export async function flagMaintenance(
  db: Db,
  resourceId: string,
  severity: Severity,
  description: string,
  reportedVia: "crew" | "admin",
) {
  const text = description.trim();
  if (!text) throw new BookingRefused("Say what's wrong");
  if (FLEET_POOLS.includes(resourceId))
    throw new BookingRefused("Report the specific trailer, not the shared pool");
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(resources).where(eq(resources.id, resourceId));
    if (!r) throw new BookingRefused("That item no longer exists");
    const [log] = await tx
      .insert(maintenanceLogs)
      .values({ resourceId, severity, description: text, reportedVia })
      .returning();
    if (severity !== "note" && r.active) {
      await tx.update(resources).set({ active: false }).where(eq(resources.id, resourceId));
      await shiftTrailerPool(tx, resourceId, -1);
    }
    return log!;
  });
}

/** A blocking flag needs an inspection note (what was checked) before the unit goes back in service. */
export async function resolveMaintenance(
  db: Db,
  logId: string,
  resolvedBy: string,
  releaseNote?: string,
) {
  const note = releaseNote?.trim() || null;
  await db.transaction(async (tx) => {
    const [open] = await tx
      .select({ severity: maintenanceLogs.severity })
      .from(maintenanceLogs)
      .where(and(eq(maintenanceLogs.id, logId), isNull(maintenanceLogs.resolvedAt)));
    if (!open) throw new BookingRefused("Already resolved");
    if (open.severity !== "note" && !note)
      throw new BookingRefused("Say what you inspected before releasing it");
    const [log] = await tx
      .update(maintenanceLogs)
      .set({ resolvedAt: new Date(), resolvedBy, releaseNote: note })
      .where(and(eq(maintenanceLogs.id, logId), isNull(maintenanceLogs.resolvedAt)))
      .returning();
    if (!log) throw new BookingRefused("Already resolved");
    const blocking = await tx
      .select({ id: maintenanceLogs.id })
      .from(maintenanceLogs)
      .where(
        and(
          eq(maintenanceLogs.resourceId, log.resourceId),
          isNull(maintenanceLogs.resolvedAt),
          ne(maintenanceLogs.severity, "note"),
        ),
      );
    if (blocking.length) return;
    const [back] = await tx
      .update(resources)
      .set({ active: true })
      .where(and(eq(resources.id, log.resourceId), eq(resources.active, false)))
      .returning({ id: resources.id });
    if (back) await shiftTrailerPool(tx, log.resourceId, 1);
  });
}

/** Trucks are the gaming-trucks listings; their calendar shares the listing's id (seed). */
async function shiftTrailerPool(tx: Tx, resourceId: string, by: 1 | -1) {
  const [truck] = await tx
    .select({ id: listings.id })
    .from(listings)
    .where(and(eq(listings.id, resourceId), eq(listings.categoryId, "gaming-trucks")));
  if (truck)
    await tx
      .update(resources)
      .set({ quantity: sql`${resources.quantity} + ${by}` })
      .where(eq(resources.id, "trailers"));
}

export const openMaintenanceLogs = (db: Db) =>
  db
    .select({
      id: maintenanceLogs.id,
      resourceId: maintenanceLogs.resourceId,
      resourceName: resources.name,
      severity: maintenanceLogs.severity,
      description: maintenanceLogs.description,
      reportedVia: maintenanceLogs.reportedVia,
      reportedAt: maintenanceLogs.reportedAt,
    })
    .from(maintenanceLogs)
    .innerJoin(resources, eq(resources.id, maintenanceLogs.resourceId))
    .where(isNull(maintenanceLogs.resolvedAt))
    .orderBy(asc(maintenanceLogs.reportedAt));

/** Every calendar, A–Z, with whether it's bookable — for staff reporting a problem. */
export const maintenanceItems = (db: Db) =>
  db
    .select({ id: resources.id, name: resources.name, active: resources.active })
    .from(resources)
    .where(notInArray(resources.id, FLEET_POOLS))
    .orderBy(asc(resources.name));

/** Last few releases back into service: who inspected, when, and what they checked. */
export const recentReleases = (db: Db) =>
  db
    .select({
      id: maintenanceLogs.id,
      resourceName: resources.name,
      description: maintenanceLogs.description,
      releaseNote: maintenanceLogs.releaseNote,
      resolvedAt: maintenanceLogs.resolvedAt,
      by: users.email,
    })
    .from(maintenanceLogs)
    .innerJoin(resources, eq(resources.id, maintenanceLogs.resourceId))
    .leftJoin(users, eq(users.id, maintenanceLogs.resolvedBy))
    .where(and(isNotNull(maintenanceLogs.resolvedAt), ne(maintenanceLogs.severity, "note")))
    .orderBy(desc(maintenanceLogs.resolvedAt))
    .limit(5);
