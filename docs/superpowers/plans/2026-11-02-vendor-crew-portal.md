# Vendor Portal & Crew Check-in/Maintenance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give partner vendors a real self-serve login (listings minus price, availability blocks, booking approvals via admin-reviewed drafts) and persist crew check-in/out + maintenance flags on the existing token-based crew link, per the approved spec.

**Architecture:** Extend the existing Drizzle/Neon schema with `listing_drafts`, `crew_checkins`, `maintenance_logs` tables (migration 0014). Add a `vendorId` column to `users` and a `vendor` auth guard mirroring the existing `asStaff`/`staffOf` pattern in `auth.server.ts`. Vendor-facing pages are a new `/vendor` route tree (mirrors `/admin`'s structure but scoped). Crew check-in/maintenance extends the existing `/crew/$token` route and `links.server.ts`. Resource blocking for maintenance reuses the existing `resources.active` flag already enforced by `lockAndCheck`/`unavailable` — no new availability-check logic needed.

**Tech Stack:** TanStack Start (file routes, `createServerFn`), Drizzle ORM + `@neondatabase/serverless` on Neon Postgres, Better Auth (email+password, `drizzleAdapter`), Zod validators, Vitest + `@electric-sql/pglite` for server tests, Bun scripts, shadcn/ui + `react-day-picker` (already a dependency) for the calendar widget, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-11-02-vendor-crew-portal-design.md`

## Global Constraints

- Price/unit are NEVER part of a vendor-writable payload — enforced server-side (strip/reject, not just hidden in UI).
- Every vendor server function scopes by the signed-in vendor's own `vendorId`, read from the session server-side — never trust a client-sent vendor id.
- Vendor accounts: admin-created only, no public sign-up (mirrors staff).
- Crew stays token-link based — no crew accounts.
- Prefer visual controls (calendar grid, status-colored cards) over plain text forms/tables wherever the data is inherently visual (dates, approval status, severity) — plain text stays for genuinely textual fields. Must still meet WCAG 2.1 AA (keyboard nav, contrast, ARIA) per `.claude/rules/ui-branding.md`.
- Run `bun run typecheck`, `bun run lint`, and `bun run test` after each task; report actual output.
- Migrations are forward-only, generated via `drizzle-kit generate --custom` where DDL isn't plain Drizzle schema (none needed here — all new tables/columns are expressible in Drizzle schema, so use `bun run db:generate`).

---

## File Structure

| File | Responsibility |
|---|---|
| `src/server/db/schema.ts` (modify) | Add `listingDrafts`, `crewCheckins`, `maintenanceLogs` tables; add `vendorId` to `users`. |
| `drizzle/0014_vendor_crew.sql` (generated) | Migration for the above. |
| `src/server/auth.server.ts` (modify) | Add `vendorOf`/`asVendor`, mirroring `staffOf`/`asStaff`. |
| `scripts/add-vendor.ts` (create) | Admin CLI to create/reset a vendor login, mirrors `scripts/add-staff.ts`. |
| `src/server/vendor.server.ts` (create) | Vendor-scoped queries: own listings+drafts, propose draft, block availability, decide own pending items. |
| `src/lib/vendor.functions.ts` (create) | `createServerFn` wrappers around `vendor.server.ts`, mirrors `admin.functions.ts`'s shape. |
| `src/routes/vendor.tsx` (create) | Vendor dashboard page: own listings (cards), pending drafts, availability calendar, booking-approval cards. |
| `src/server/admin-drafts.server.ts` (create) | Admin-side draft review queries (list pending, approve, reject) — kept separate from the already-large `catalog.server.ts`. |
| `src/lib/admin.functions.ts` (modify) | Add `getDraftQueue`/`decideDraft` wrappers calling `admin-drafts.server.ts`. |
| `src/routes/admin.tsx` (modify) | Add a "Vendor drafts" review panel to the existing dashboard. |
| `src/server/links.server.ts` (modify) | Add `setCrewCheckin`, `flagMaintenance` (writes `crew_checkins`/`maintenance_logs`); extend `crewBrief` to return existing checklist/checkin state. |
| `src/lib/links.functions.ts` (modify) | Add server-fn wrappers for the two new link.server functions. |
| `src/routes/crew.$token.tsx` (modify) | Persist checklist ticks, Arrived/Departed buttons, maintenance flag form. |
| `src/server/booking.server.ts` (modify) | No availability-logic change needed — maintenance gating reuses `resources.active`, already read by `lockAndCheck`. Only a small resolve/flag toggle helper (`setResourceActive`) added here since `resources` queries already live here. |

---

### Task 1: Schema — `listing_drafts`, `crew_checkins`, `maintenance_logs`, `users.vendor_id`

**Files:**
- Modify: `src/server/db/schema.ts`
- Test: `src/server/db/schema.test.ts`

**Interfaces:**
- Produces: `listingDrafts`, `crewCheckins`, `maintenanceLogs` tables; `maintenanceSeverity` pgEnum (`"note" | "needs_service" | "damaged"`); `draftStatus` pgEnum (`"pending" | "approved" | "rejected"`); `users.vendorId: text | null`.

- [ ] **Step 1: Write the failing test**

Add to `src/server/db/schema.test.ts` (check the file first for its existing style; append in the same pattern — a plain import + shape assertion, no DB needed):

```ts
import {
  crewCheckins,
  listingDrafts,
  maintenanceLogs,
  users,
} from "./schema";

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test -- schema.test.ts`
Expected: FAIL — `listingDrafts`/`crewCheckins`/`maintenanceLogs` are not exported, `vendorId` doesn't exist on `users`.

- [ ] **Step 3: Add the schema**

In `src/server/db/schema.ts`, after the `reservations` table (around line 318), add:

```ts
export const draftStatus = pgEnum("draft_status", ["pending", "approved", "rejected"]);

/** A vendor's proposed edit (never price/unit — enforced in vendor.server.ts, not just here). */
export const listingDrafts = pgTable("listing_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  listingId: text("listing_id").references(() => listings.id),
  vendorId: text("vendor_id")
    .notNull()
    .references(() => vendors.id),
  proposedFields: jsonb("proposed_fields").$type<Record<string, unknown>>().notNull(),
  status: draftStatus("status").notNull().default("pending"),
  note: text("note"),
  createdAt: created(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by").references(() => users.id),
});

/** Crew check-in state for a booking; the token flow persists ticks instead of in-memory only. */
export const crewCheckins = pgTable("crew_checkins", {
  bookingId: uuid("booking_id")
    .primaryKey()
    .references(() => bookings.id),
  arrivedAt: timestamp("arrived_at", { withTimezone: true }),
  departedAt: timestamp("departed_at", { withTimezone: true }),
  checklist: jsonb("checklist").$type<Record<string, boolean>>().notNull().default({}),
});

export const maintenanceSeverity = pgEnum("maintenance_severity", [
  "note",
  "needs_service",
  "damaged",
]);
export const maintenanceReportedVia = pgEnum("maintenance_reported_via", ["crew", "admin"]);

/** needs_service/damaged logs also flip resources.active = false until resolved. */
export const maintenanceLogs = pgTable("maintenance_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  resourceId: text("resource_id")
    .notNull()
    .references(() => resources.id),
  reportedVia: maintenanceReportedVia("reported_via").notNull(),
  severity: maintenanceSeverity("severity").notNull(),
  description: text("description").notNull().default(""),
  reportedAt: created(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: text("resolved_by").references(() => users.id),
});
```

Then in the `users` table definition (around line 431-439), add `vendorId: text("vendor_id").references(() => vendors.id),` right after `role`.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test -- schema.test.ts`
Expected: PASS

- [ ] **Step 5: Generate and apply the migration**

Run: `bun run db:generate` — note the generated filename (will be `drizzle/0014_<name>.sql`; confirm it matches the plan's expected shape — new enums, three new tables, one new nullable column on `users`).
Do NOT run `bun run db:migrate` against production yet — confirm with the user before applying to the live Neon DB (per `.claude/rules/database-payments-security.md`, schema changes against the live branch need confirmation; local/test runs use PGlite and don't need it).

- [ ] **Step 6: Commit**

```bash
git add src/server/db/schema.ts src/server/db/schema.test.ts drizzle/
git commit -m "feat: add vendor draft, crew checkin, and maintenance log tables" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 2: `asVendor` auth guard

**Files:**
- Modify: `src/server/auth.server.ts`
- Test: `src/server/auth.server.test.ts`

**Interfaces:**
- Consumes: `makeAuth(db)`, existing `users`/`accounts` tables (Task 1 didn't change these except the new `vendorId` column).
- Produces: `export class NotVendor extends Error`; `export async function vendorOf(db, headers): Promise<{ id: string; vendorId: string }>`; `export function asVendor<T>(headers, fn: (db, vendor: { id: string; vendorId: string }) => Promise<T>)`.

- [ ] **Step 1: Write the failing test**

Append to `src/server/auth.server.test.ts`:

```ts
import { NotVendor, vendorOf } from "./auth.server";
import { vendors } from "./db/schema";

it("lets a vendor through with their vendorId and stops everyone else", async () => {
  await db.insert(vendors).values({ id: "gri", name: "Grand River Inflatables" });
  const hash = await hashPassword(PASSWORD);
  await db
    .insert(users)
    .values({ id: "u-vendor", name: "GRI", email: "gri@example.com", role: "vendor", vendorId: "gri" });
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test -- auth.server.test.ts`
Expected: FAIL — `NotVendor`/`vendorOf` not exported.

- [ ] **Step 3: Implement**

In `src/server/auth.server.ts`, after the existing `NotStaff` class (around line 27), add:

```ts
export class NotVendor extends Error {
  constructor() {
    super("Vendor sign-in required");
  }
}
```

After `staffOf`/`asStaff` (end of file), add:

```ts
/** The signed-in vendor behind `headers`, with their vendorId; throws NotVendor otherwise. */
export async function vendorOf(db: Db, headers: Headers) {
  const s = await makeAuth(db).api.getSession({ headers });
  if (!s || s.user.role !== "vendor" || !s.user.vendorId) throw new NotVendor();
  return { id: s.user.id, vendorId: s.user.vendorId as string };
}

/** Runs `fn` only for a signed-in vendor, scoped to their own vendorId. */
export function asVendor<T>(
  headers: Headers,
  fn: (db: Db, vendor: { id: string; vendorId: string }) => Promise<T>,
) {
  return withDb(async (db) => fn(db, await vendorOf(db, headers)));
}
```

Also add `vendorId: { type: "string", required: false, input: false }` to the `user.additionalFields` object in `makeAuth` (next to the existing `role` field), so Better Auth's session includes it.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test -- auth.server.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/auth.server.ts src/server/auth.server.test.ts
git commit -m "feat: add vendor auth guard scoped to vendorId" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 3: `scripts/add-vendor.ts`

**Files:**
- Create: `scripts/add-vendor.ts`
- Modify: `package.json` (add `"vendor:add": "bun scripts/add-vendor.ts"`)

**Interfaces:**
- Consumes: `withDb`, `users`, `accounts`, `vendors` (to validate the vendor id exists), `hashPassword` from `better-auth/crypto` — same as `scripts/add-staff.ts`.
- Produces: a runnable CLI; no exports (script only).

- [ ] **Step 1: Write the script**

```ts
// Usage: VENDOR_PASSWORD='...' bun run vendor:add gri@example.com "GRI Contact" gri
// Creates a vendor login tied to an existing vendors.id, or resets its password if it exists.
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { accounts, users, vendors } from "@/server/db/schema";

const [email, name, vendorId] = process.argv.slice(2);
const password = process.env["VENDOR_PASSWORD"];
if (!email || !name || !vendorId || !password || password.length < 12) {
  console.error(
    'Usage: VENDOR_PASSWORD=<12+ chars> bun run vendor:add <email> "<name>" <vendorId>',
  );
  process.exit(1);
}

await withDb((db) =>
  db.transaction(async (tx) => {
    const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, vendorId));
    if (!vendor) throw new Error(`No vendor with id "${vendorId}" — create it in /admin first.`);
    const hash = await hashPassword(password);
    const [user] = await tx
      .insert(users)
      .values({
        id: crypto.randomUUID(),
        email: email.toLowerCase(),
        name,
        role: "vendor",
        vendorId,
        emailVerified: true,
      })
      .onConflictDoUpdate({ target: users.email, set: { name, role: "vendor", vendorId } })
      .returning();
    const cred = and(eq(accounts.userId, user!.id), eq(accounts.providerId, "credential"));
    const updated = await tx
      .update(accounts)
      .set({ password: hash, updatedAt: new Date() })
      .where(cred)
      .returning();
    if (!updated.length)
      await tx.insert(accounts).values({
        id: crypto.randomUUID(),
        userId: user!.id,
        accountId: user!.id,
        providerId: "credential",
        password: hash,
      });
    console.log(`Vendor login ready: ${user!.email} (vendor: ${vendorId})`);
  }),
);
```

- [ ] **Step 2: Add the package.json script**

In `package.json`'s `"scripts"`, after `"staff:add"`, add:

```json
    "vendor:add": "bun scripts/add-vendor.ts",
```

- [ ] **Step 3: Verify it runs (against local/test DB only, not prod)**

This script talks to `DATABASE_URL` directly — do not run it against the production Neon branch without the user's confirmation. Verify with `bun run typecheck` only at this stage (no DB call needed to confirm it type-checks).

Run: `bun run typecheck`
Expected: PASS, no errors in `scripts/add-vendor.ts`.

- [ ] **Step 4: Commit**

```bash
git add scripts/add-vendor.ts package.json
git commit -m "feat: add vendor:add CLI for creating partner vendor logins" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 4: `vendor.server.ts` — own listings, propose draft, availability block

**Files:**
- Create: `src/server/vendor.server.ts`
- Test: `src/server/vendor.server.test.ts`

**Interfaces:**
- Consumes: `listings`, `listingDrafts`, `resources`, `reservations`, `vendors` from `./db/schema`; `Db`/`Tx` types as used in `booking.server.ts`.
- Produces:
  - `export async function vendorListings(db: Db, vendorId: string)` → `{ id, name, description, price, unit, status, images, draft: {...} | null }[]` (price/unit present but documented read-only by the caller — see Task 5).
  - `export const proposedFieldsInput = z.object({ description: z.string().max(5000).optional(), images: z.array(z.string()).optional() })` (no `price`/`unit` keys exist on this schema at all — the exclusion is structural, not a runtime strip).
  - `export async function proposeDraft(db: Db, vendorId: string, listingId: string | null, fields: z.infer<typeof proposedFieldsInput>)`.
  - `export async function vendorResources(db: Db, vendorId: string)` → resources owned by this vendor.
  - `export const blockInput = z.object({ resourceId: z.string(), from: z.coerce.date(), to: z.coerce.date() })`.
  - `export async function blockAvailability(db: Db, vendorId: string, input: z.infer<typeof blockInput>)` — inserts a `reservations` row with `status: "blocked"`, `exclusive: true`, no `bookingId`, after verifying `resourceId` belongs to `vendorId`.
  - `export async function unblockAvailability(db: Db, vendorId: string, reservationId: string)` — deletes a `blocked` reservation the vendor owns (no `bookingId`).

- [ ] **Step 1: Write the failing test**

Create `src/server/vendor.server.test.ts`:

```ts
// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { categories, listings, resources, vendors } from "./db/schema";
import {
  blockAvailability,
  proposeDraft,
  vendorListings,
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
    await expect(
      proposeDraft(db, "gri", "other-item", { description: "x" }),
    ).rejects.toThrow();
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test -- vendor.server.test.ts`
Expected: FAIL — module `./vendor.server` doesn't exist.

- [ ] **Step 3: Implement**

Create `src/server/vendor.server.ts`:

```ts
// Server-only: vendor-scoped queries. Every function takes vendorId from the signed-in
// session (asVendor in auth.server.ts) and filters by it — never trusts a client-sent id.
import { and, eq, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { z } from "zod";
import { listingDrafts, listings, reservations, resources } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;

export async function vendorListings(db: Db, vendorId: string) {
  const own = await db.select().from(listings).where(eq(listings.vendorId, vendorId));
  const drafts = await db
    .select()
    .from(listingDrafts)
    .where(and(eq(listingDrafts.vendorId, vendorId), eq(listingDrafts.status, "pending")));
  return own.map((l) => ({
    id: l.id,
    name: l.name,
    description: l.description,
    price: l.price,
    unit: l.unit,
    status: l.status,
    images: l.images,
    draft: drafts.find((d) => d.listingId === l.id) ?? null,
  }));
}

/** No price/unit keys exist on this type — the exclusion is structural, not a runtime strip. */
export const proposedFieldsInput = z.object({
  description: z.string().max(5000).optional(),
  images: z.array(z.string()).optional(),
});

export async function proposeDraft(
  db: Db,
  vendorId: string,
  listingId: string | null,
  rawFields: z.input<typeof proposedFieldsInput>,
) {
  const fields = proposedFieldsInput.parse(rawFields);
  if (listingId) {
    const [owned] = await db
      .select({ id: listings.id })
      .from(listings)
      .where(and(eq(listings.id, listingId), eq(listings.vendorId, vendorId)));
    if (!owned) throw new Error("Not your listing");
  }
  const [draft] = await db
    .insert(listingDrafts)
    .values({ listingId, vendorId, proposedFields: fields })
    .returning();
  return draft!;
}

export async function vendorResources(db: Db, vendorId: string) {
  return db.select().from(resources).where(eq(resources.vendorId, vendorId));
}

export const blockInput = z.object({
  resourceId: z.string(),
  from: z.coerce.date(),
  to: z.coerce.date(),
});

export async function blockAvailability(
  db: Db,
  vendorId: string,
  raw: z.input<typeof blockInput>,
) {
  const input = blockInput.parse(raw);
  const [owned] = await db
    .select({ id: resources.id })
    .from(resources)
    .where(and(eq(resources.id, input.resourceId), eq(resources.vendorId, vendorId)));
  if (!owned) throw new Error("Not your resource");
  const [row] = await db
    .insert(reservations)
    .values({
      resourceId: input.resourceId,
      qty: 1,
      blockedFrom: input.from,
      blockedTo: input.to,
      exclusive: true,
      status: "blocked",
    })
    .returning();
  return row!;
}

export async function unblockAvailability(db: Db, vendorId: string, reservationId: string) {
  const [row] = await db
    .select({ id: reservations.id, resourceId: reservations.resourceId })
    .from(reservations)
    .innerJoin(resources, eq(resources.id, reservations.resourceId))
    .where(
      and(
        eq(reservations.id, reservationId),
        eq(reservations.status, "blocked"),
        isNull(reservations.bookingId),
        eq(resources.vendorId, vendorId),
      ),
    );
  if (!row) throw new Error("No such block");
  await db.delete(reservations).where(eq(reservations.id, reservationId));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test -- vendor.server.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/vendor.server.ts src/server/vendor.server.test.ts
git commit -m "feat: add vendor-scoped listing/draft/availability queries" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 5: Vendor's own booking-item approve/decline

**Files:**
- Modify: `src/server/vendor.server.ts`
- Test: `src/server/vendor.server.test.ts`

**Interfaces:**
- Consumes: `decideItem`, `decideInput` from `./booking.server` (existing — see read-only inspection at `booking.server.ts:942-1047`); `bookingItems`, `listings` from `./db/schema`.
- Produces: `export async function vendorPendingItems(db: Db, vendorId: string)` → pending `booking_items` joined to this vendor's listings, with booking date/address/customer first name only; `export async function vendorDecideItem(db: Db, vendorId: string, raw: z.input<typeof decideInput>)`.

- [ ] **Step 1: Write the failing test**

Append to `src/server/vendor.server.test.ts` (needs a booking fixture — add a `beforeAll` extension using `createHold` like `links.server.test.ts` does):

```ts
import { createHold } from "./booking.server";
import { commissionRules } from "./db/schema";
import { vendorDecideItem, vendorPendingItems } from "./vendor.server";

describe("vendor booking approvals", () => {
  let itemId = "";
  beforeAll(async () => {
    await db.insert(commissionRules).values({ rate: 0.2 });
    const [{ items }] = await createHold(
      db,
      {
        customer: { name: "Ana", email: "ana@example.com", phone: "555-0100" },
        start: new Date("2026-12-10T14:00:00Z"),
        end: new Date("2026-12-10T17:00:00Z"),
        address: "1 Main",
        city: "Kitchener",
        lines: [{ listingId: "castle", qty: 1 }],
      },
      { now: new Date("2026-12-01T00:00:00Z"), kmFrom: async () => 0 },
    );
    itemId = items[0]!.id;
  }, 60_000);

  it("lists only this vendor's pending items", async () => {
    const pending = await vendorPendingItems(db, "gri");
    expect(pending.map((p) => p.id)).toContain(itemId);
    expect(await vendorPendingItems(db, "other")).toEqual([]);
  });

  it("rejects deciding an item that isn't this vendor's own", async () => {
    await expect(
      vendorDecideItem(db, "other", { itemId, approve: true }),
    ).rejects.toThrow();
  });

  it("lets the owning vendor approve their own item", async () => {
    const { items } = await vendorDecideItem(db, "gri", { itemId, approve: true });
    expect(items.find((i) => i.id === itemId)?.approval).toBe("confirmed");
  });
});
```

Check `createHold`'s actual `HoldInput` shape in `booking.server.ts` before finalizing this fixture (around line 389) — match its real field names exactly; the `links.server.test.ts` fixture above (already read) is the closest working reference.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test -- vendor.server.test.ts`
Expected: FAIL — `vendorPendingItems`/`vendorDecideItem` not exported.

- [ ] **Step 3: Implement**

Add to `src/server/vendor.server.ts`:

```ts
import { eq as eqOp } from "drizzle-orm"; // already imported as eq above — reuse it, don't re-import
import { decideInput, decideItem } from "./booking.server";
import { bookingItems, bookings, customers } from "./db/schema";

export async function vendorPendingItems(db: Db, vendorId: string) {
  return db
    .select({
      id: bookingItems.id,
      bookingId: bookingItems.bookingId,
      qty: bookingItems.qty,
      listingName: listings.name,
      eventStart: bookings.eventStart,
      eventEnd: bookings.eventEnd,
      address: bookings.address,
      customerName: customers.name,
    })
    .from(bookingItems)
    .innerJoin(listings, eq(listings.id, bookingItems.listingId))
    .innerJoin(bookings, eq(bookings.id, bookingItems.bookingId))
    .innerJoin(customers, eq(customers.id, bookings.customerId))
    .where(and(eq(listings.vendorId, vendorId), eq(bookingItems.approval, "pending")));
}

export async function vendorDecideItem(db: Db, vendorId: string, raw: z.input<typeof decideInput>) {
  const input = decideInput.parse(raw);
  const [owned] = await db
    .select({ id: bookingItems.id })
    .from(bookingItems)
    .innerJoin(listings, eq(listings.id, bookingItems.listingId))
    .where(and(eq(bookingItems.id, input.itemId), eq(listings.vendorId, vendorId)));
  if (!owned) throw new Error("Not your booking item");
  return decideItem(db, input);
}
```

(Remove the stray duplicate `eq as eqOp` import line above when actually writing the file — `eq` is already imported at the top of `vendor.server.ts` from Task 4; just reuse it.)

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test -- vendor.server.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/vendor.server.ts src/server/vendor.server.test.ts
git commit -m "feat: scope booking-item approval to the owning vendor" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 6: `vendor.functions.ts` + `/vendor` dashboard route

**Files:**
- Create: `src/lib/vendor.functions.ts`
- Create: `src/routes/vendor.tsx`
- Test: manual/browser (this task is UI-heavy; covered in Task 10's end-to-end pass, not a unit test)

**Interfaces:**
- Consumes: everything produced in Tasks 4-5 plus `asVendor`, `NotVendor` from `./auth.server`.
- Produces: `getVendorDashboard`, `proposeDraftFn`, `blockAvailabilityFn`, `unblockAvailabilityFn`, `vendorDecideItemFn` server functions; the `/vendor` route component.

- [ ] **Step 1: Implement `src/lib/vendor.functions.ts`**

Follow the exact shape of `src/lib/admin.functions.ts`'s `getApprovalQueue`/`decidePartnerItem` (already read above):

```ts
// Vendor-only server functions. Every handler goes through asVendor, which checks the
// Better Auth session, role, and vendorId on the server; the client is never trusted.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { NotVendor, asVendor } from "@/server/auth.server";
import { NotConnected } from "@/server/db/client.server";
import { decideInput } from "@/server/booking.server";
import {
  blockAvailability,
  blockInput,
  proposeDraft,
  proposedFieldsInput,
  unblockAvailability,
  vendorDecideItem,
  vendorListings,
  vendorPendingItems,
  vendorResources,
} from "@/server/vendor.server";
import { z } from "zod";

const headers = () => new Headers(getRequestHeaders() as HeadersInit);

export const getVendorDashboard = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await asVendor(headers(), async (db, v) => ({
      state: "ok" as const,
      listings: await vendorListings(db, v.vendorId),
      resources: await vendorResources(db, v.vendorId),
      pendingItems: await vendorPendingItems(db, v.vendorId),
    }));
  } catch (e) {
    if (e instanceof NotVendor) return { state: "signed_out" as const };
    if (e instanceof NotConnected) return { state: "not_connected" as const };
    throw e;
  }
});

type Result = { ok: boolean; error?: string };

export const proposeDraftFn = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object({ listingId: z.string().nullable() }).and(proposedFieldsInput).parse(v))
  .handler(async ({ data }): Promise<Result> => {
    try {
      await asVendor(headers(), (db, v) => proposeDraft(db, v.vendorId, data.listingId, data));
      return { ok: true };
    } catch (e) {
      if (e instanceof NotVendor) return { ok: false, error: "Please sign in again." };
      return { ok: false, error: e instanceof Error ? e.message : "Couldn't save that." };
    }
  });

export const blockAvailabilityFn = createServerFn({ method: "POST" })
  .validator((v: unknown) => blockInput.parse(v))
  .handler(async ({ data }): Promise<Result> => {
    try {
      await asVendor(headers(), (db, v) => blockAvailability(db, v.vendorId, data));
      return { ok: true };
    } catch (e) {
      if (e instanceof NotVendor) return { ok: false, error: "Please sign in again." };
      return { ok: false, error: e instanceof Error ? e.message : "Couldn't block that date." };
    }
  });

export const unblockAvailabilityFn = createServerFn({ method: "POST" })
  .validator((v: unknown) => z.object({ reservationId: z.string().uuid() }).parse(v))
  .handler(async ({ data }): Promise<Result> => {
    try {
      await asVendor(headers(), (db, v) => unblockAvailability(db, v.vendorId, data.reservationId));
      return { ok: true };
    } catch (e) {
      if (e instanceof NotVendor) return { ok: false, error: "Please sign in again." };
      return { ok: false, error: e instanceof Error ? e.message : "Couldn't remove that block." };
    }
  });

export const vendorDecideItemFn = createServerFn({ method: "POST" })
  .validator((v: unknown) => decideInput.parse(v))
  .handler(async ({ data }): Promise<Result> => {
    try {
      await asVendor(headers(), (db, v) => vendorDecideItem(db, v.vendorId, data));
      return { ok: true };
    } catch (e) {
      if (e instanceof NotVendor) return { ok: false, error: "Please sign in again." };
      return { ok: false, error: e instanceof Error ? e.message : "Couldn't save that decision." };
    }
  });
```

- [ ] **Step 2: Implement `src/routes/vendor.tsx`**

Read `src/routes/admin.tsx`'s top ~80 lines first to match its exact sign-in-gate and data-loading pattern (loader calling `getApprovalQueue`, a "please sign in" fallback view) before writing this — reuse the same shape with `getVendorDashboard`. Structure:

- A sign-in gate (reuse or extract the existing admin sign-in form component if `admin.tsx` has one factored out; otherwise inline a minimal email/password form posting to Better Auth's `/sign-in/email` the same way `admin.tsx` does).
- "My listings" section: cards (name, status chip, price shown **read-only** — render as plain text, not an input — description/images editable via a dialog that calls `proposeDraftFn`; a pending draft shows a "Pending review" badge on the card).
- "Availability" section: a calendar (use `react-day-picker`'s `DayPicker` with `mode="multiple"` or range selection per resource) — clicking days calls `blockAvailabilityFn`/`unblockAvailabilityFn`; blocked days render as a distinct modifier color. One calendar per resource from `vendorResources`.
- "Booking requests" section: cards per `pendingItems`, color-coded, with Approve/Decline buttons calling `vendorDecideItemFn`.
- `head: () => ({ meta: [{ title: "Vendor portal | Game Zone Events" }, { name: "robots", content: "noindex" }] })` — matches the `/admin` and `/crew/$token` `noindex` pattern per `.claude/rules/testing-seo.md`.

Because this step is UI-heavy and the exact `admin.tsx` sign-in boilerplate must be matched exactly (not guessed), the implementing agent must open `src/routes/admin.tsx` in full before writing this file, and reuse its sign-in component/pattern verbatim rather than re-deriving it.

- [ ] **Step 3: Typecheck and lint**

Run: `bun run typecheck && bun run lint`
Expected: PASS

- [ ] **Step 4: Manual browser check**

Start the dev server (`bun run dev`), create a test vendor via `vendor:add` against the local/dev DB, sign in at `/vendor`, confirm: listings show with price read-only, editing description creates a pending draft, calendar blocking works, pending booking items (if any test data exists) show approve/decline.

- [ ] **Step 5: Commit**

```bash
git add src/lib/vendor.functions.ts src/routes/vendor.tsx
git commit -m "feat: add vendor dashboard (listings, availability calendar, approvals)" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 7: Admin draft review queue

**Files:**
- Create: `src/server/admin-drafts.server.ts`
- Modify: `src/lib/admin.functions.ts`
- Modify: `src/routes/admin.tsx`
- Test: `src/server/admin-drafts.server.test.ts`

**Interfaces:**
- Consumes: `listingDrafts`, `listings` from `./db/schema`.
- Produces: `export async function pendingDrafts(db: Db)` → all pending drafts joined to listing name + vendor name; `export async function decideDraft(db: Db, draftId: string, approve: boolean, reviewerId: string, note?: string)` — on approve, merges `proposedFields` into the `listings` row (only keys that exist on `proposedFieldsInput`: `description`, `images`) and marks the draft `approved`; on reject, marks `rejected` with `note`.

- [ ] **Step 1: Write the failing test**

Create `src/server/admin-drafts.server.test.ts`:

```ts
// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import { decideDraft, pendingDrafts } from "./admin-drafts.server";
import { categories, listingDrafts, listings, users, vendors } from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values({ id: "gri", name: "GRI" });
  await db.insert(categories).values({ id: "c", name: "All" });
  await db.insert(listings).values({
    id: "castle",
    slug: "castle",
    vendorId: "gri",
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

it("merges an approved draft's description into the listing, never price", async () => {
  const [draft] = await db
    .insert(listingDrafts)
    .values({ listingId: "castle", vendorId: "gri", proposedFields: { description: "New description" } })
    .returning();
  await decideDraft(db, draft!.id, true, "u-admin");
  const [listing] = await db.select().from(listings).where(eq(listings.id, "castle"));
  expect(listing!.description).toBe("New description");
  expect(listing!.price).toBe(150);
  const pending = await pendingDrafts(db);
  expect(pending.find((d) => d.id === draft!.id)).toBeUndefined();
});

it("rejecting a draft leaves the listing untouched and records a note", async () => {
  const [draft] = await db
    .insert(listingDrafts)
    .values({ listingId: "castle", vendorId: "gri", proposedFields: { description: "Bad edit" } })
    .returning();
  await decideDraft(db, draft!.id, false, "u-admin", "Typos, please resubmit");
  const [listing] = await db.select().from(listings).where(eq(listings.id, "castle"));
  expect(listing!.description).toBe("New description");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test -- admin-drafts.server.test.ts`
Expected: FAIL — module doesn't exist.

- [ ] **Step 3: Implement**

Create `src/server/admin-drafts.server.ts`:

```ts
// Server-only: admin review of vendor-proposed listing drafts (§ vendor self-serve).
import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { listingDrafts, listings, vendors } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;

export async function pendingDrafts(db: Db) {
  return db
    .select({
      id: listingDrafts.id,
      listingId: listingDrafts.listingId,
      listingName: listings.name,
      vendorName: vendors.name,
      proposedFields: listingDrafts.proposedFields,
      createdAt: listingDrafts.createdAt,
    })
    .from(listingDrafts)
    .innerJoin(vendors, eq(vendors.id, listingDrafts.vendorId))
    .leftJoin(listings, eq(listings.id, listingDrafts.listingId))
    .where(eq(listingDrafts.status, "pending"));
}

/** Only description/images ever merge — proposedFields structurally never carries price/unit. */
export async function decideDraft(
  db: Db,
  draftId: string,
  approve: boolean,
  reviewerId: string,
  note?: string,
) {
  return db.transaction(async (tx) => {
    const [draft] = await tx
      .select()
      .from(listingDrafts)
      .where(and(eq(listingDrafts.id, draftId), eq(listingDrafts.status, "pending")));
    if (!draft) throw new Error("No such pending draft");
    if (approve && draft.listingId) {
      const { description, images } = draft.proposedFields as { description?: string; images?: string[] };
      await tx
        .update(listings)
        .set({
          ...(description !== undefined ? { description } : {}),
          ...(images !== undefined ? { images } : {}),
        })
        .where(eq(listings.id, draft.listingId));
    }
    await tx
      .update(listingDrafts)
      .set({
        status: approve ? "approved" : "rejected",
        note: note ?? null,
        reviewedAt: new Date(),
        reviewedBy: reviewerId,
      })
      .where(eq(listingDrafts.id, draftId));
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test -- admin-drafts.server.test.ts`
Expected: PASS

- [ ] **Step 5: Wire into `admin.functions.ts`**

Add near `decidePartnerItem` in `src/lib/admin.functions.ts`:

```ts
import { decideDraft, pendingDrafts } from "@/server/admin-drafts.server";

export const getDraftQueue = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await asStaff(headers(), (db) => pendingDrafts(db));
  } catch (e) {
    if (e instanceof NotStaff) return [];
    throw e;
  }
});

export const decideDraftFn = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    z
      .object({ draftId: z.string().uuid(), approve: z.boolean(), note: z.string().optional() })
      .parse(v),
  )
  .handler(async ({ data }): Promise<Result> => {
    try {
      await asStaff(headers(), (db, staff) =>
        decideDraft(db, data.draftId, data.approve, staff.id, data.note),
      );
      return { ok: true };
    } catch (e) {
      if (e instanceof NotStaff) return { ok: false, error: "Please sign in again." };
      return { ok: false, error: e instanceof Error ? e.message : "Couldn't save that decision." };
    }
  });
```

Read the existing `getApprovalQueue` return shape in `admin.functions.ts` (already inspected above) and add `drafts: await pendingDrafts(db)` to its returned object instead of a separate call, if that fits the existing admin.tsx data-loading pattern better — check how `admin.tsx` consumes `getApprovalQueue`'s result before deciding; prefer extending the single existing loader over adding a second one if `admin.tsx`'s loader is singular.

- [ ] **Step 6: Add the review panel to `admin.tsx`**

Open `src/routes/admin.tsx` in full first, find where the existing "Vendor drafts"-shaped data (e.g. the payment-link queue or failed-messages panel) renders as cards, and add a matching panel: each pending draft as a card (vendor name, listing name, proposed description diff, Approve/Reject buttons with an optional rejection-note input) calling `decideDraftFn`.

- [ ] **Step 7: Typecheck, lint, test**

Run: `bun run typecheck && bun run lint && bun run test`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/server/admin-drafts.server.ts src/server/admin-drafts.server.test.ts src/lib/admin.functions.ts src/routes/admin.tsx
git commit -m "feat: add admin review queue for vendor listing drafts" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 8: Crew check-in/out persistence

**Files:**
- Modify: `src/server/links.server.ts`
- Modify: `src/lib/links.functions.ts`
- Modify: `src/routes/crew.$token.tsx`
- Test: `src/server/links.server.test.ts`

**Interfaces:**
- Consumes: `crewCheckins` (Task 1); existing `resolve`, `crewBrief` in `links.server.ts`.
- Produces: `crewBrief`'s return type gains `checkin: { arrivedAt: string | null; departedAt: string | null; checklist: Record<string, boolean> }`; `export async function setCheckin(db, token, patch: { arrived?: true } | { departed?: true } | { checklist: Record<string, boolean> })`.

- [ ] **Step 1: Write the failing test**

Append to `src/server/links.server.test.ts` (in the existing `describe("crew brief"` block if one exists — check the file's structure past line 90 first; otherwise add a new `describe`):

```ts
import { setCheckin } from "./links.server";

describe("crew check-in", () => {
  it("persists checklist ticks and arrived/departed timestamps, idempotently", async () => {
    const token = await issueLink(db, { bookingId }, "crew", opts);
    await setCheckin(db, token, { checklist: { "Gaming Trailer": true } }, opts);
    let brief = await crewBrief(db, token, opts);
    expect(brief?.checkin.checklist).toEqual({ "Gaming Trailer": true });
    expect(brief?.checkin.arrivedAt).toBeNull();

    await setCheckin(db, token, { arrived: true }, opts);
    brief = await crewBrief(db, token, opts);
    const firstArrival = brief?.checkin.arrivedAt;
    expect(firstArrival).not.toBeNull();

    // second "arrived" doesn't overwrite the timestamp
    await setCheckin(db, token, { arrived: true }, { now: new Date(now.getTime() + 60_000) });
    brief = await crewBrief(db, token, opts);
    expect(brief?.checkin.arrivedAt).toEqual(firstArrival);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test -- links.server.test.ts`
Expected: FAIL — `setCheckin` not exported, `checkin` missing from `crewBrief`'s result.

- [ ] **Step 3: Implement**

In `src/server/links.server.ts`, import `crewCheckins` from `./db/schema`, add after `resolve`:

```ts
type CheckinPatch = { arrived: true } | { departed: true } | { checklist: Record<string, boolean> };

/** Upserts crew_checkins for this token's booking. Arrived/departed are set-once. */
export async function setCheckin(
  db: Db,
  token: string,
  patch: CheckinPatch,
  opts: { now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  const link = await resolve(db, token, "crew", now);
  if (!link) return false;
  const bookingId = link.bookingId!;
  const [existing] = await db.select().from(crewCheckins).where(eq(crewCheckins.bookingId, bookingId));
  const next = {
    bookingId,
    arrivedAt: existing?.arrivedAt ?? null,
    departedAt: existing?.departedAt ?? null,
    checklist: existing?.checklist ?? {},
  };
  if ("arrived" in patch) next.arrivedAt ??= now;
  if ("departed" in patch) next.departedAt ??= now;
  if ("checklist" in patch) next.checklist = { ...next.checklist, ...patch.checklist };
  await db
    .insert(crewCheckins)
    .values(next)
    .onConflictDoUpdate({ target: crewCheckins.bookingId, set: next });
  return true;
}
```

Then in `crewBrief`, add a lookup and include it in the returned object:

```ts
const [checkin] = await db.select().from(crewCheckins).where(eq(crewCheckins.bookingId, b.id));
return {
  eventStart: b.eventStart,
  eventEnd: b.eventEnd,
  address: b.address,
  accessNotes: b.accessNotes,
  contact: { name: c.name, phone: c.phone },
  equipment,
  deliveries,
  checkin: {
    arrivedAt: checkin?.arrivedAt?.toISOString() ?? null,
    departedAt: checkin?.departedAt?.toISOString() ?? null,
    checklist: checkin?.checklist ?? {},
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test -- links.server.test.ts`
Expected: PASS

- [ ] **Step 5: Add the server-fn wrapper**

In `src/lib/links.functions.ts`, add:

```ts
import { setCheckin } from "@/server/links.server";

export const setCheckinFn = createServerFn({ method: "POST" })
  .validator((v: unknown) =>
    z
      .object({
        token,
        arrived: z.literal(true).optional(),
        departed: z.literal(true).optional(),
        checklist: z.record(z.string(), z.boolean()).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const { token: t, ...rest } = data;
    const patch = rest.checklist
      ? { checklist: rest.checklist }
      : rest.arrived
        ? ({ arrived: true } as const)
        : ({ departed: true } as const);
    try {
      return { ok: await withDb((db) => setCheckin(db, t, patch)) };
    } catch (e) {
      if (e instanceof NotConnected) return { ok: false };
      throw e;
    }
  });
```

- [ ] **Step 6: Update `src/routes/crew.$token.tsx`**

Replace the "Ticks are only on this screen and aren't saved" checklist (lines 56-75, already read above) with checkboxes that call `setCheckinFn({ data: { token, checklist: { [name]: checked } } })` on change, initialized from `b.checkin.checklist`. Add two buttons above it: "Arrived" (disabled/replaced with "Arrived at HH:MM" once `b.checkin.arrivedAt` is set) and "Departed" likewise, each calling `setCheckinFn`. Remove the now-inaccurate "aren't saved" caption.

- [ ] **Step 7: Typecheck, lint, test**

Run: `bun run typecheck && bun run lint && bun run test`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/server/links.server.ts src/server/links.server.test.ts src/lib/links.functions.ts src/routes/crew.\$token.tsx
git commit -m "feat: persist crew checklist and arrived/departed timestamps" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 9: Maintenance logs + resource gating

**Files:**
- Modify: `src/server/links.server.ts` (crew-side flag)
- Create: `src/server/maintenance.server.ts` (admin-side list/resolve + the shared create/resolve logic used by both)
- Modify: `src/lib/links.functions.ts`, `src/lib/admin.functions.ts`
- Modify: `src/routes/crew.$token.tsx`, `src/routes/admin.tsx`
- Test: `src/server/maintenance.server.test.ts`

**Interfaces:**
- Produces: `export async function flagMaintenance(db, resourceId, severity, description, reportedVia)` — inserts a `maintenance_logs` row and, if `severity !== "note"`, sets `resources.active = false`. `export async function resolveMaintenance(db, logId, resolvedBy)` — sets `resolvedAt`/`resolvedBy`, and sets `resources.active = true` only if no other unresolved `needs_service`/`damaged` log remains for that resource. `export async function openMaintenanceLogs(db)` — all unresolved logs joined to resource name, for the admin panel.

- [ ] **Step 1: Write the failing test**

Create `src/server/maintenance.server.test.ts`:

```ts
// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import { flagMaintenance, openMaintenanceLogs, resolveMaintenance } from "./maintenance.server";
import { resources, users, vendors } from "./db/schema";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  await db.insert(vendors).values({ id: "gze", name: "Game Zone Events", ownInventory: true });
  await db.insert(resources).values({ id: "trailer-1", vendorId: "gze", name: "Trailer 1" });
  await db.insert(users).values({ id: "u-admin", name: "Admin", email: "a@example.com" });
}, 60_000);

it("a damaged flag deactivates the resource; resolving reactivates it", async () => {
  await flagMaintenance(db, "trailer-1", "damaged", "Torn panel", "crew");
  let [r] = await db.select().from(resources).where(eq(resources.id, "trailer-1"));
  expect(r!.active).toBe(false);

  const [log] = await openMaintenanceLogs(db);
  expect(log!.resourceId).toBe("trailer-1");

  await resolveMaintenance(db, log!.id, "u-admin");
  [r] = await db.select().from(resources).where(eq(resources.id, "trailer-1"));
  expect(r!.active).toBe(true);
  expect(await openMaintenanceLogs(db)).toEqual([]);
});

it("a plain note never deactivates the resource", async () => {
  await flagMaintenance(db, "trailer-1", "note", "Looks a bit dusty", "crew");
  const [r] = await db.select().from(resources).where(eq(resources.id, "trailer-1"));
  expect(r!.active).toBe(true);
});

it("resolving one of two unresolved logs keeps the resource inactive", async () => {
  await flagMaintenance(db, "trailer-1", "needs_service", "Brake check", "admin");
  await flagMaintenance(db, "trailer-1", "damaged", "Dent", "crew");
  const open = await openMaintenanceLogs(db);
  await resolveMaintenance(db, open[0]!.id, "u-admin");
  const [r] = await db.select().from(resources).where(eq(resources.id, "trailer-1"));
  expect(r!.active).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test -- maintenance.server.test.ts`
Expected: FAIL — module doesn't exist.

- [ ] **Step 3: Implement**

Create `src/server/maintenance.server.ts`:

```ts
// Server-only: maintenance flags on resources. needs_service/damaged flip resources.active
// off so lockAndCheck's existing `locked.filter(r => r.active)` check blocks new bookings
// until an admin resolves every open log on that resource.
import { and, eq, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { maintenanceLogs, resources } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;
type Severity = "note" | "needs_service" | "damaged";

export async function flagMaintenance(
  db: Db,
  resourceId: string,
  severity: Severity,
  description: string,
  reportedVia: "crew" | "admin",
) {
  return db.transaction(async (tx) => {
    const [log] = await tx
      .insert(maintenanceLogs)
      .values({ resourceId, severity, description, reportedVia })
      .returning();
    if (severity !== "note") {
      await tx.update(resources).set({ active: false }).where(eq(resources.id, resourceId));
    }
    return log!;
  });
}

export async function resolveMaintenance(db: Db, logId: string, resolvedBy: string) {
  return db.transaction(async (tx) => {
    const [log] = await tx
      .select()
      .from(maintenanceLogs)
      .where(and(eq(maintenanceLogs.id, logId), isNull(maintenanceLogs.resolvedAt)));
    if (!log) throw new Error("No such open maintenance log");
    await tx
      .update(maintenanceLogs)
      .set({ resolvedAt: new Date(), resolvedBy })
      .where(eq(maintenanceLogs.id, logId));
    const stillOpen = await tx
      .select({ id: maintenanceLogs.id })
      .from(maintenanceLogs)
      .where(
        and(eq(maintenanceLogs.resourceId, log.resourceId), isNull(maintenanceLogs.resolvedAt)),
      );
    if (!stillOpen.length)
      await tx.update(resources).set({ active: true }).where(eq(resources.id, log.resourceId));
  });
}

export async function openMaintenanceLogs(db: Db) {
  return db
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
    .where(isNull(maintenanceLogs.resolvedAt));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test -- maintenance.server.test.ts`
Expected: PASS

- [ ] **Step 5: Wire the crew-side flag**

In `src/lib/links.functions.ts`, add a `flagMaintenanceFn` server fn: validates `{ token, resourceId, severity, description }`, resolves the token the same way `setCheckinFn` does (via `resolve`/crew audience check — reuse the existing token format regex and `resolve` helper already in `links.server.ts`; expose a thin `flagMaintenanceByToken(db, token, ...)` in `links.server.ts` that calls `resolve` then `flagMaintenance` from `maintenance.server.ts`, so the token never leaks outside `links.server.ts`), returns `Result`.

In `src/routes/crew.$token.tsx`, after the "Departed" button is pressed (state becomes set), render a small form: a severity `<select>` (note/needs service/damaged) + textarea + submit, calling `flagMaintenanceFn`.

- [ ] **Step 6: Wire the admin side**

In `src/lib/admin.functions.ts`, add `getOpenMaintenanceLogs` (GET, `asStaff` → `openMaintenanceLogs`) and `resolveMaintenanceFn` (POST, `{ logId }`, `asStaff` → `resolveMaintenance(db, logId, staff.id)`). In `src/routes/admin.tsx`, add a panel listing open logs (resource name, severity chip, description, "Resolve" button) — place it near the existing resources/dispatch-bases panel so a blocked resource's cause is visible right next to where staff manage that resource.

- [ ] **Step 7: Typecheck, lint, test**

Run: `bun run typecheck && bun run lint && bun run test`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/server/maintenance.server.ts src/server/maintenance.server.test.ts src/server/links.server.ts src/lib/links.functions.ts src/lib/admin.functions.ts src/routes/crew.\$token.tsx src/routes/admin.tsx
git commit -m "feat: add maintenance logs that gate resource availability until resolved" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 10: End-to-end verification

**Files:** none (verification only)

- [ ] **Step 1: Full test suite**

Run: `bun run test`
Expected: all tests pass, including every new `*.server.test.ts` above.

- [ ] **Step 2: Typecheck and lint**

Run: `bun run typecheck && bun run lint`
Expected: PASS, zero errors.

- [ ] **Step 3: Build**

Run: `bun run build`
Expected: production build succeeds.

- [ ] **Step 4: Browser walkthrough (local/dev DB, not production)**

Start `bun run dev`. Create a test vendor (`vendor:add`) and a test resource/listing under it. Walk:
1. Vendor signs in at `/vendor`, edits a listing description → draft appears.
2. Admin at `/admin` sees the draft in the review panel, approves it → listing updates publicly; price never changed and was never editable by the vendor.
3. Vendor blocks a date on the calendar → block appears; attempting to book that resource/date on the public site for that window is rejected.
4. Vendor approves/declines a pending booking item from their dashboard.
5. Open a crew link (`/crew/$token`) for a real booking, tick checklist items, reload the page — ticks persisted. Tap Arrived, then Departed. Flag "damaged" on a resource.
6. In `/admin`, confirm the flagged resource shows a warning and new bookings against it are blocked; resolve the log; confirm the resource is bookable again.

Report the actual outcome of each step — if any step can't be exercised (e.g. no real booking data locally), say so explicitly rather than asserting it works.

- [ ] **Step 5: Commit** (if the walkthrough surfaced any fixes)

```bash
git add -A
git commit -m "fix: address issues found in vendor/crew portal end-to-end walkthrough" -m "Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```
