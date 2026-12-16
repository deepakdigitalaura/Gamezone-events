// @vitest-environment node
// Staff sign-in against the real migrations on PGlite: only admin roles pass the gate.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { hashPassword } from "better-auth/crypto";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, expect, it } from "vitest";
import { NotStaff, NotVendor, makeAuth, staffOf, vendorOf } from "./auth.server";
import { accounts, users, vendors } from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
const PASSWORD = "correct horse battery";

beforeAll(async () => {
  process.env["BETTER_AUTH_SECRET"] = "test-secret-test-secret-test-secret";
  process.env["BETTER_AUTH_URL"] = "http://localhost:8080";
  await migrate(db, { migrationsFolder: "./drizzle" });
  const hash = await hashPassword(PASSWORD);
  for (const [id, role] of [
    ["u-admin", "admin"],
    ["u-cust", "customer"],
  ] as const) {
    await db.insert(users).values({ id, name: id, email: `${id}@example.com`, role });
    await db.insert(accounts).values({
      id: `a-${id}`,
      userId: id,
      accountId: id,
      providerId: "credential",
      password: hash,
    });
  }
}, 60_000);

async function signIn(email: string, password = PASSWORD) {
  const res = await makeAuth(db).api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  const cookie = res.headers.get("set-cookie") ?? "";
  return { status: res.status, headers: new Headers({ cookie: cookie.split(";")[0]! }) };
}

it("lets admins through and stops customers, wrong passwords and no session", async () => {
  const admin = await signIn("u-admin@example.com");
  expect(await staffOf(db, admin.headers)).toMatchObject({ id: "u-admin" });

  const cust = await signIn("u-cust@example.com");
  expect(cust.status).toBe(200);
  await expect(staffOf(db, cust.headers)).rejects.toThrow(NotStaff);

  expect((await signIn("u-admin@example.com", "wrong password!")).status).toBe(401);
  await expect(staffOf(db, new Headers())).rejects.toThrow(NotStaff);
});

it("lets a vendor through with their vendorId and stops everyone else", async () => {
  await db.insert(vendors).values({ id: "gri", name: "Grand River Inflatables" });
  const hash = await hashPassword(PASSWORD);
  await db.insert(users).values({
    id: "u-vendor",
    name: "GRI",
    email: "gri@example.com",
    role: "vendor",
    vendorId: "gri",
  });
  await db.insert(accounts).values({
    id: "a-u-vendor",
    userId: "u-vendor",
    accountId: "u-vendor",
    providerId: "credential",
    password: hash,
  });

  const v = await signIn("gri@example.com");
  expect(await vendorOf(db, v.headers)).toMatchObject({ id: "u-vendor", vendorId: "gri" });

  const admin = await signIn("u-admin@example.com");
  await expect(vendorOf(db, admin.headers)).rejects.toThrow(NotVendor);
});

it("has no public sign-up", async () => {
  const res = await makeAuth(db).api.signUpEmail({
    body: { email: "new@example.com", password: PASSWORD, name: "New" },
    asResponse: true,
  });
  expect(res.status).toBeGreaterThanOrEqual(400);
});
