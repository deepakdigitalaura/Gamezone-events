// @vitest-environment node
// A customer sees only bookings made with their email (any letter case), never unfinished holds.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { expect, it } from "vitest";
import { customerBookings } from "./account.server";
import {
  bookingItems,
  bookings,
  categories,
  customers,
  listings,
  payments,
  vendors,
} from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const at = new Date(Date.UTC(2026, 10, 10, 15));

it("returns the customer's bookings, items and payments by email", async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await db.insert(vendors).values({ id: "v", name: "V", ownInventory: true });
  await db.insert(categories).values({ id: "c", name: "C" });
  await db.insert(listings).values({
    id: "l",
    slug: "l",
    vendorId: "v",
    categoryId: "c",
    kind: "rental",
    name: "Big Jenga",
    price: 100,
    unit: "event",
  });
  const [ana, bob] = await db
    .insert(customers)
    .values([
      { name: "Ana", email: "Ana@Example.com" },
      { name: "Bob", email: "bob@example.com" },
    ])
    .returning();
  const booking = (customerId: string, status: "confirmed" | "held") => ({
    customerId,
    status,
    eventStart: at,
    eventEnd: at,
    address: "1 Main",
    subtotal: 100,
    tax: 13,
    total: 113,
  });
  const [mine] = await db
    .insert(bookings)
    .values([
      booking(ana!.id, "confirmed"),
      booking(ana!.id, "held"),
      booking(bob!.id, "confirmed"),
    ])
    .returning();
  await db.insert(bookingItems).values({
    bookingId: mine!.id,
    listingId: "l",
    qty: 1,
    unitPrice: 100,
    lineTotal: 100,
    commissionRate: 0,
    commissionAmount: 0,
    approval: "confirmed",
  });
  await db
    .insert(payments)
    .values({ bookingId: mine!.id, amount: 50, method: "manual", reference: "r1" });

  const got = await customerBookings(db, " ana@example.COM ");
  expect(got.map((b) => b.id)).toEqual([mine!.id]);
  expect(got[0]!.items).toMatchObject([{ name: "Big Jenga", qty: 1, lineTotal: 100 }]);
  expect(got[0]!.payments).toMatchObject([{ amount: 50, method: "manual" }]);
  expect(got[0]!.payments[0]).not.toHaveProperty("reference");
  expect(await customerBookings(db, "nobody@example.com")).toEqual([]);
}, 30_000);
