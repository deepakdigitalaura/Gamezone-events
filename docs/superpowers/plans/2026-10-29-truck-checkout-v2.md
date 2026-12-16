# Gaming Trailer Checkout v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A 7-step gaming-trailer checkout at `/booking-gaming-trailer` that matches the live WordPress flow (fixed slots, package cards, add-on bundles/upgrades, deposit or full, `GZE50`, 10-minute hold), priced only on the server, plus admin coupons, slots and time blocks.

**Architecture:** Pure rules in `src/lib/truck-pricing.ts` and `src/lib/truck-slots.ts` (shared by server and UI preview). Server logic extends `createHold` in `src/server/booking.server.ts` (coupon lock, add-on pricing, held stage) and adds `src/server/truck.server.ts` (settings, slot availability, holds, leads, coupons admin, blocks). Server functions in `src/lib/truck.functions.ts` (public) and `src/lib/admin.functions.ts` (staff). The wizard is a new route; admin panels are new components mounted in `admin.tsx`.

**Tech Stack:** TanStack Start server functions, Drizzle on Neon (PGlite in tests), zod, React 19, Tailwind/shadcn, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-29-truck-checkout-v2-design.md`

## Global Constraints

- Bun for every command. The repo is not a git repository: there are no commit steps.
- The client never sends a price. The server recomputes everything; the UI shows server numbers once a hold exists.
- Tax 13% on (product subtotal − discounts + delivery). A discount never touches delivery and never takes the product subtotal below 0.
- `GZE50`: fixed $50, full payment only, no usage limit, no expiry.
- Hold on the review step: 10 minutes. After "Book": 24 h awaiting the team's payment link (unchanged).
- Business values (slots, deposit, add-on prices, bundles, upgrade prices, notice) live in DB rows editable by staff, never as literals in logic.
- Migrations: `bun run db:generate` (plus `--custom` for data-only SQL), then `bun run db:migrate` against `DATABASE_URL_UNPOOLED`.
- Verification commands: `bunx tsc --noEmit`, `bun run lint`, `bun run test`, `bun run build`.
- The dev server needs `NODE_OPTIONS=--experimental-websocket` on Node 20 (scratchpad `run-dev.cmd`).

---

### Task 1: Schema, migration and catalogue data

**Files:**

- Modify: `src/server/db/schema.ts` (new tables `settings`, `coupons`, `leads`; booking columns)
- Create: `drizzle/0010_*.sql` (generated) and `drizzle/0011_truck_catalog.sql` (custom, data)
- Modify: `src/server/db/seed.ts` (same rows for fresh databases and tests)
- Test: `src/server/db/schema.test.ts` (existing migration test still passes)

**Interfaces:**

- Produces tables and columns:
  - `settings(key text pk, value jsonb not null)`; key `"truck"` holds `TruckSettings` (Task 2).
  - `coupons(code text pk, kind text check in ('fixed','percent'), amount money, starts_at timestamptz null, ends_at timestamptz null, min_subtotal money default 0, full_payment_only bool default false, usage_limit int null, per_customer_limit int null, listing_ids jsonb default '[]', category_ids jsonb default '[]', active bool default true, created_at)`.
  - `leads(id uuid pk, name, phone, email, city, step text, data jsonb default '{}', booking_id uuid null fk, created_at, updated_at)`.
  - `bookings`: `coupon_code text null fk coupons`, `coupon_discount money default 0`, `payment_plan text default 'full'`, `deposit_due money default 0`.
- Data (custom migration, idempotent `ON CONFLICT DO NOTHING` / guarded updates):
  - category `truck-packages` ("Gaming trailer packages"), `truck-addons` ("Gaming trailer add-ons").
  - listings (vendor `gze`, status published, booking_mode instant): `truck-pkg-1-5h` Starter 90 min $429; `truck-pkg-2h` Most Popular 120 min $499; `truck-pkg-3h` Best Value 180 min $649; `truck-pkg-4h` 240 min $749 with `details = {"adminOnly": true}`. Each: kind `package`, unit `event`, `min_notice_hours` 24, `details.label` and `details.blurb` from the live site copy.
  - add-on listings (kind `service`, unit `item`, category `truck-addons`): `addon-players` $75, `addon-vr` $150, `addon-vr-extra` $75, `addon-soccer-dart` $149, `addon-basketball` $149, `addon-driveway` $79.
  - resources: `soccer-dart` qty 1, `basketball` qty 1, `vr-headsets` qty 2, `driveway-games` qty 1 (buffer 60, vendor `gze`); components: package → `trailers` + crew pools; `addon-vr` → `vr-headsets` 1; `addon-vr-extra` → `vr-headsets` 1; inflatables/driveway → own resource.
  - `update resources set dispatch_profile_id = 'gze-yard' where id = 'trailers' and dispatch_profile_id is null`.
  - `update listings set status = 'unavailable' where id in ('game-zone-truck-1','game-zone-truck-2')`.
  - settings `truck` = `{"startSlots":["10:30","11:00","13:30","14:00","16:30","17:00","19:30","20:00"],"extraSlots":{},"popularSlot":"13:30","deposit":150,"addons":{"upgradeHours":3,"upgradeKeys":["addon-vr","addon-soccer-dart","addon-basketball"],"upgradePrices":[0,99,149],"requires":{"addon-vr-extra":"addon-vr"},"bundles":[{"label":"Ultimate Bundle","items":["addon-vr","addon-soccer-dart","addon-basketball"],"price":349},{"label":"VR + Soccer Dart Bundle","items":["addon-vr","addon-soccer-dart"],"price":249},{"label":"VR + Basketball Bundle","items":["addon-vr","addon-basketball"],"price":249},{"label":"2 Inflatables Bundle","items":["addon-soccer-dart","addon-basketball"],"price":249}]}}`.
  - coupon `GZE50` fixed 50, full_payment_only true.

- [ ] Step 1: Add the tables/columns to `schema.ts` (Drizzle `pgTable`, `check()` for `kind`, `money()` helper already in the file).
- [ ] Step 2: `bun run db:generate` → review `drizzle/0010_*.sql`.
- [ ] Step 3: `bunx drizzle-kit generate --custom --name truck_catalog` → write the data SQL above.
- [ ] Step 4: Add the same rows to `seedRows()`/`seed()` so PGlite tests and fresh DBs match.
- [ ] Step 5: `bun run test src/server/db` → PASS (migrations apply cleanly on PGlite).
- [ ] Step 6: `bun run db:migrate` (unsandboxed, DATABASE_URL_UNPOOLED) → applied on Neon.

### Task 2: Pure pricing rules (`src/lib/truck-pricing.ts`)

**Files:** Create `src/lib/truck-pricing.ts`, Test `src/lib/truck-pricing.test.ts`

**Interfaces (produces):**

```ts
export interface AddonRules {
  upgradeHours: number;
  upgradeKeys: string[];
  upgradePrices: number[];
  requires: Record<string, string>;
  bundles: { label: string; items: string[]; price: number }[];
}
export interface TruckSettings {
  startSlots: string[];
  extraSlots: Record<string, string[]>;
  popularSlot: string | null;
  deposit: number;
  addons: AddonRules;
}
export class PriceRefused extends Error {} // message is safe to show customers
export function addonCharges(
  hours: number,
  picks: { addons: string[]; upgrades: string[] },
  prices: Record<string, number>,
  rules: AddonRules,
): {
  lines: { listingId: string; unitPrice: number; charge: number }[];
  savings: number;
  label: string | null;
};
export interface CouponRow {
  code: string;
  kind: "fixed" | "percent";
  amount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  minSubtotal: number;
  fullPaymentOnly: boolean;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  listingIds: string[];
  categoryIds: string[];
  active: boolean;
}
export function couponDiscount(
  c: CouponRow,
  ctx: {
    lines: { listingId: string; categoryId: string; amount: number }[];
    plan: "full" | "deposit";
    now: Date;
    uses: number;
    usesByCustomer: number;
  },
): number;
export function moneyTotals(x: {
  subtotal: number;
  discount: number;
  delivery: number;
  taxRate: number;
}): { taxable: number; tax: number; total: number };
export function depositSplit(
  total: number,
  deposit: number,
  taxRate: number,
): { dueNow: number; eventDay: number };
```

Rules to encode (each gets a test):

- `addonCharges`: duplicates refused; unknown id refused; `requires` enforced across addons+upgrades; when `hours === upgradeHours`: upgrades ⊆ upgradeKeys, at most `upgradePrices.length`, priced in order (0, 99, 149), and upgrade keys may not also appear in `addons`; otherwise `upgrades` must be empty, every add-on at list price, and the single bundle with the largest saving whose items are all picked gives `savings = Σlist − price` (≥ 0) and its `label`.
- `couponDiscount`: inactive / before `startsAt` / after `endsAt` / usage limit reached / per-customer limit reached / `fullPaymentOnly` with deposit / eligible amount 0 / eligible < `minSubtotal` → `PriceRefused` with a customer-readable message; eligible = Σ amounts of lines in scope (empty scope = all lines); fixed → `min(amount, eligible)`, percent → `round(eligible × amount / 100)`, capped at eligible.
- `moneyTotals`: `taxable = max(0, subtotal − discount) + delivery`, tax rounded to cents.
- `depositSplit`: `dueNow = round(deposit × (1 + taxRate))`, capped at `total`; `eventDay = total − dueNow`.

- [ ] Step 1: Write `truck-pricing.test.ts` with the cases above, including the live-site checks: 2 h + GZE50 + $50 delivery → taxable 499, tax 64.87, total 563.87 (the live site charges 570.37); 1.5 h deposit → dueNow 169.50; Ultimate bundle saving 99; 3 h with VR free + basketball $99 + soccer $149.
- [ ] Step 2: `bun run test src/lib/truck-pricing.test.ts` → FAIL (module missing).
- [ ] Step 3: Implement.
- [ ] Step 4: Re-run → PASS.

### Task 3: Slots (pure + server availability)

**Files:** Create `src/lib/truck-slots.ts` (+ test), `src/server/truck.server.ts`, `src/server/truck.server.test.ts`; Modify `src/server/booking.server.ts` (extract `takenDemands`).

**Interfaces:**

```ts
// truck-slots.ts
export function slotTimes(
  s: Pick<TruckSettings, "startSlots" | "extraSlots">,
  date: string,
): string[]; // sorted, unique
// booking.server.ts (extracted from lockAndCheck, same buffer stripping)
export async function takenDemands(
  tx: Tx,
  resources: (typeof resourcesTable.$inferSelect)[],
  from: Date,
  to: Date,
  exceptBooking?: string,
): Promise<Demand[]>;
// truck.server.ts
export async function truckSettings(db: Db): Promise<TruckSettings>;
export async function slotAvailability(
  db: Db,
  q: { date: string; listingId: string; staff: boolean },
  now: Date,
): Promise<{ time: string; end: string; free: boolean; reason?: "taken" | "notice" | "past" }[]>;
```

- Each slot: start = `torontoTime(date, time)`, end = start + `includedMinutes`. `past` if start ≤ now; `notice` if not staff and start − now < `minNoticeHours`; `taken` if `unavailable(activeResources, demands, existing)` is non-empty. One reservations query for the whole day window (± max buffer).

- [ ] Step 1: Tests (PGlite, pattern of `booking.server.test.ts`): free day → all free; a held 2 h booking at 13:30 on a pool of 2 → still free; two → 13:30, 14:00 and overlapping/buffer-adjacent slots `taken`; 1.5 h free but 3 h taken at 16:30 when a booking starts 19:30 (buffer); extra slot appears only on its date; notice marks tomorrow-morning slots for customers but not staff.
- [ ] Step 2: Run → FAIL. Step 3: Implement (extract `takenDemands` first; `lockAndCheck` calls it). Step 4: Run → PASS; existing booking tests still PASS.

### Task 4: `createHold` v2 + hold lifecycle

**Files:** Modify `src/server/booking.server.ts`; Test `src/server/booking.server.test.ts` (new `describe("truck checkout")`).

**Interfaces:**

- `holdInput` gains: `plan: z.enum(["full","deposit"]).default("full")`, `coupon: z.string().trim().toUpperCase().min(1).optional()`, `upgrades: z.array(z.string()).default([])`, `stage: z.enum(["request","hold"]).default("request")`.
- `createHold(db, raw, deps)` deps gain `staff?: boolean`.
- New: `confirmHold(db, bookingId, now)`, `retermsHold(db, { bookingId, plan, coupon? }, now)`, `cancelHold(db, bookingId, now)`; all lock the booking `FOR UPDATE`, run `releaseExpired` first and require status `held`, else throw `BookingRefused("This hold has expired …")`.

Behaviour (each with a test):

- `adminOnly` listing without `staff` → refused. Truck package without `staff`: start must be one of `slotTimes(date)` and `end` must equal start + `includedMinutes`, else refused ("Please pick one of the listed start times").
- Notice check skipped for `staff`.
- Add-on lines are priced by `addonCharges` (hours from the package); an add-on without a package refused. `lineTotal = charge`, `unitPrice = list price`. Bundle `savings` + partner `bundleDiscount` + coupon go into `bookings.discount`; coupon part also in `coupon_discount`.
- Coupon: `select … from coupons where code = $1 for update`; `uses` = bookings with that code in (`held`,`pending_approval`,`awaiting_payment`,`confirmed`,`completed`); `usesByCustomer` = same joined on `customers.email` (lower-case). Unknown code → `PriceRefused("That coupon code isn't valid")`.
- Totals via `moneyTotals`; `deposit_due` from `depositSplit` when plan = deposit, else total.
- `stage: "hold"` → status `held`, expiry `now + HOLD_MINUTES` (set `HOLD_MINUTES = 10`), no messages. `confirmHold` → `awaiting_payment`, expiry +24 h, enqueues `request_received` + `payment_link_needed` (move the existing block into a helper used by both paths).
- `retermsHold` recomputes the coupon part and deposit from the stored items (bundle part = `discount − coupon_discount`).
- Race: two concurrent holds with a coupon whose `usage_limit` = 1 → exactly one succeeds.
- Tamper: client `end`/time not matching a slot → refused; client cannot pass prices (zod strips unknown keys).

- [ ] Step 1: Write the tests. Step 2: Run → FAIL. Step 3: Implement. Step 4: Run all of `src/server` → PASS.

### Task 5: Server functions

**Files:** Create `src/lib/truck.functions.ts`; Modify `src/lib/admin.functions.ts`; extend `src/server/truck.server.ts`.

**Interfaces (produces, all return `{ ok: true, … } | { ok: false, error: string }`):**

- Public: `getTruckCatalog()` → packages `{ id, name, label, blurb, minutes, price }[]` (adminOnly excluded), add-ons `{ id, name, price }[]`, `settings` (startSlots, popularSlot, deposit, addons rules). `getTruckSlots({ date, listingId })`. `saveLead({ name, phone, email, city, hp })` → `{ id }` (non-empty `hp` = silently accepted, not stored). `updateLead({ id, step, data })`. `holdTruck(HoldInput & { leadId? })` → booking summary `{ id, status, subtotal, discount, couponDiscount, delivery, tax, total, depositDue, holdExpiresAt, lines: { listingId, name, unitPrice, lineTotal }[] }` or `{ ok:false, error, alternatives? }`. `retermsTruckHold`, `confirmTruckHold`, `cancelTruckHold`.
- Staff (via `asStaff`): `getTruckCatalogStaff`, `getTruckSlotsStaff`, `holdTruckStaff` (deps.staff = true), `listCoupons` (with `uses`, `discountGiven`), `saveCoupon`, `saveTruckSettings`, `blockTime({ resourceId, start, end, reason })` (inserts a `blocked` reservation after `lockAndCheck`, `blocked_to = end + buffer`), `unblockTime({ id })`.

- [ ] Step 1: Implement, reusing `holdDeps`/error mapping from `booking.functions.ts` (move to a shared helper).
- [ ] Step 2: Tests for `blockTime` conflict and coupon admin uses in `truck.server.test.ts`. Step 3: Run → PASS.

### Task 6: Customer wizard UI

**Files:** Create `src/routes/booking-gaming-trailer.tsx`, `src/components/truck/*.tsx`; Modify `src/lib/redirects.ts` (drop `/booking-gaming-trailer`), `src/routes/packages.tsx` (redirect to `/booking-gaming-trailer`), `src/components/site/Header.tsx` (primary CTA).

Steps in order: Contact → Package → Date → Time → Add-ons → Address → Review & pay, progress bar of 7, one step on screen, Back/Next, state kept when going back. Package cards (label badge, hours, price, blurb, "+ travel fee by address", 3 h free-upgrade note). Date = `DateField` (past off). Time = slot buttons from `getTruckSlots` (taken greyed and not focusable, first free pre-selected, "Most popular" on `popularSlot`, end time shown, 24 h "call us" note, empty-day message). Add-ons per rules (3 h upgrade section; others: add-ons, bundle cards that select their items, "requires VR" disabled state, "No thanks" skip); a running preview from `addonCharges`. Address = Maps autocomplete + city. Review: calls `holdTruck(stage:"hold")` on entry; shows server lines, discount, delivery, tax, total, due-now/event-day; plan radio (re-terms), coupon box (`?coupon=` prefill, applies via re-terms, shows server error), countdown from `holdExpiresAt` (expired → message + "Check again" recreates), agree to terms, "Book" → `confirmTruckHold` → `/confirmation`. Going back from Review cancels the hold. Mobile: sticky bottom bar with total and Next. `noindex` not needed (public), title/description/canonical via `meta`.

- [ ] Step 1: Build components. Step 2: `bunx tsc --noEmit && bun run lint` → clean. Step 3: Browser walk-through at 390 px and 1280 px.

### Task 7: Admin panels

**Files:** Create `src/components/admin/CouponsPanel.tsx`, `SlotsPanel.tsx`, `BlocksPanel.tsx`; Modify `src/routes/admin.tsx` (nav entries + "New booking" link to `/booking-gaming-trailer?staff=1`).

- Coupons: table (code, type, amount, rules summary, uses/limit, discount given, active) + create/edit dialog with every field from Task 1; disable toggle.
- Slots: edit `startSlots` (add/remove HH:MM), popular slot, deposit; "Open an extra slot" (date + time) and list/remove upcoming extras.
- Blocks: trailer/resource select, date, start, end, reason → `blockTime`; upcoming blocks list with remove.
- Staff mode in the wizard: when `?staff=1` and signed in, use staff fns (4 h package visible, a "custom time" input next to slots, notice ignored, contact optional fields as today).

- [ ] Step 1: Build. Step 2: tsc/lint clean. Step 3: Browser: create coupon, apply it in checkout; open extra slot and see it; block 14:00–17:00 and see slots greyed.

### Task 8: End-to-end verification

- [ ] `bun run test`, `bunx tsc --noEmit`, `bun run lint`, `bun run build` → report real output.
- [ ] Browser (dev, Neon): full booking 2 h + GZE50 full payment; deposit plan (GZE50 refused with message); 3 h with upgrades; two browsers racing the last trailer at one slot; let a hold expire; tamper a request body in devtools (server refuses); mobile 390 px pass.
- [ ] Update `docs/audit/2026-10-29-woocommerce-admin-audit.md` "New system today" column for what now exists.

---

## Progress (saved 2026-10-29 12:20 IST, resume in a new session)

- **Task 1, Step 1 done:** `settings`, `coupons`, `leads` tables and the booking columns
  (`coupon_code`, `coupon_discount`, `payment_plan`, `deposit_due`) are in `schema.ts`.
  `bunx tsc --noEmit` is clean. **No migration generated yet.**
- **Deviation from Task 1 (decided):** catalogue data does NOT go in a migration, because PGlite
  tests run migrations on an empty DB (vendor `gze` wouldn't exist, so the FKs would fail). Instead:
  - add the truck packages, add-ons, resources, components, the `truck` settings row and the
    `GZE50` coupon to `seedRows()`/`seed()` (already idempotent with `onConflictDoNothing`), and set
    `dispatchProfileId: "gze-yard"` on the `trailers` pool there;
  - create a one-off `scripts/truck-v2.ts` for the live DB updates: unpublish
    `game-zone-truck-1/2` (status `unavailable`), and set the `trailers` pool's dispatch profile;
  - skip the `--custom` migration step.
- **Next:** Task 1 Step 2 (`bun run db:generate`), then seed rows, then Tasks 2 to 8.
- **Yard placeholder for the demo:** "Mississauga, ON", entered in Admin → Delivery and labelled
  "Placeholder — real address pending" (user approved).
- **Dev server:** run the scratchpad `run-dev.cmd` (sets `NODE_OPTIONS=--experimental-websocket`;
  Node 20.18 has no global WebSocket). Must run unsandboxed so it can reach Neon.

### Update 2026-10-29 ~12:40 IST

- Task 1 done except **Step 6 (live Neon)**: `drizzle/0010_clumsy_boomer.sql` generated; seed has packages,
  add-ons, add-on resources, `truck` settings, GZE50 (`TRUCK_PACKAGES`/`TRUCK_ADDONS`/`TRUCK_SETTINGS`
  in `seed.ts`). `scripts/truck-v2.ts` written. Running `bun run db:migrate && bun scripts/truck-v2.ts`
  was blocked by the permission classifier: **the user must run it** (or allow it).
- Task 2 done (`truck-pricing.ts`, 11 tests). Task 3 + 4 done: `takenDemands`, `truckSettings`,
  `applyCoupon`, `submitted`, `confirmHold`/`retermsHold`/`cancelHold` in `booking.server.ts`;
  `truck.server.ts` (catalog, slots, addonsTaken, leads, coupons, settings, blocks); 19 tests in
  `truck.server.test.ts`. Deviations: server **sets** the end time (package + add-on `extraMinutes`,
  Extra Players = +30 min) instead of refusing a mismatched end; `HOLD_MINUTES` = 10.
- Next: Task 5 (server fns), 6 (wizard), 7 (admin panels), 8.

### Update 2026-10-29 ~13:10 IST

- Task 5 done: `src/lib/truck.functions.ts` (public + staff fns; staff mode checked via asStaff),
  `src/server/hold-deps.server.ts` (shared holdDeps + error mapping, used by booking.functions too).
- Task 6 code done: `src/routes/booking-gaming-trailer.tsx` (7 steps), `AddressInput` moved to
  `src/components/site/AddressInput.tsx`, `/packages` now 301s to the wizard, every `/packages` link
  and the sitemap point at `/booking-gaming-trailer`, old-site redirect for it removed (real route now).
- Task 7 code done: `src/components/admin/TruckPanels.tsx` (coupons, start times/deposit/extra
  slots, blocks), mounted as Admin → Settings → "Trailer checkout".
- Verified: tsc clean, lint 0 errors (ignored `.playwright-mcp`), 119/119 tests, build OK.
- **NOT browser-tested yet**: live Neon still lacks migration 0010 (blocked), and the Playwright MCP
  didn't connect this session. Next: user runs `bun run db:migrate` then `bun scripts/truck-v2.ts`,
  then Task 8 browser walk-through (390 px + 1280 px) and the yard placeholder in Admin → Delivery.
