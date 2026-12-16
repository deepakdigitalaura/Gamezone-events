# Vendor Portal & Crew Check-in/Maintenance — Design

Status: approved by client to start (2026-11-02), Phase 2 slice #1.
Scope boundary: this covers vendor self-serve login + crew check-in/maintenance only.
Stripe Connect automation, live partner inventory sync, unified rental+store cart, and
routing remain deferred later-phase items (see `CLAUDE.md`) and are not touched here.

## 1. Roles & auth

- Add `"vendor"` to the existing `userRole` pgEnum (`customer | admin | super_admin | vendor`).
- Add a nullable `vendorId` column on `users`, set only for vendor-role accounts, referencing
  `vendors.id`. One vendor account per partner vendor at launch of this slice (not multiple
  logins per vendor — can extend later if needed).
- Vendor accounts are created by admin only (mirrors staff: `bun run staff:add`-style flow,
  no public self-sign-up). Uses Better Auth email+password like staff does today.
- New `asVendor()` helper in `auth.server.ts`, mirroring `asStaff()`: throws `NotStaff`-equivalent
  unless `role === "vendor"`, returns `{ id, vendorId }`. Every vendor server function takes
  this and scopes all queries by `vendorId` server-side — never trusts a client-sent vendor id.

## 2. Data model additions

```
listing_drafts
  id            uuid pk
  listingId     text  -> listings.id   (nullable: null = a brand-new listing proposal)
  vendorId      text  -> vendors.id
  proposedFields jsonb   -- description, photos, availability-related fields only; NEVER price/unit
  status        enum(pending, approved, rejected)
  note          text null   -- admin's rejection reason, or vendor's note to admin
  createdAt     timestamp
  reviewedAt    timestamp null
  reviewedBy    text null -> users.id

crew_checkins
  bookingId     uuid pk -> bookings.id
  arrivedAt     timestamp null
  departedAt    timestamp null
  checklist     jsonb   -- { [equipmentName]: boolean }, replaces the token-only in-memory ticks

maintenance_logs
  id            uuid pk
  resourceId    text  -> resources.id
  reportedVia   enum(crew, admin)
  severity      enum(note, needs_service, damaged)
  description   text
  reportedAt    timestamp
  resolvedAt    timestamp null
  resolvedBy    text null -> users.id
```

Price (`listings.price`, `listings.unit`) is **never** part of `proposedFields` — enforced
server-side (the handler strips/rejects those keys even if a client sends them), not just a
UI omission.

## 3. Vendor self-serve edits (pending review)

- Vendor dashboard lists the vendor's own listings (joined via `vendorId`), each showing current
  published state plus any pending draft.
- Editing a listing (description, photos, non-price fields) or proposing a new listing writes
  a `listing_drafts` row with `status = "pending"`. The live `listings` row is untouched until
  approval — so a half-finished edit never reaches the public site.
- Admin gets a review queue (extends the existing admin approval-queue pattern already used for
  booking approvals) to approve (merge `proposedFields` into `listings`, mark draft `approved`)
  or reject (`status = "rejected"`, with `note` shown back to the vendor).
- Price/unit stay admin-only, edited directly in `/admin`'s existing listings editor — the vendor
  dashboard renders price as **read-only**.

## 4. Vendor availability blocks

- Reuses the existing `reservationStatus = "blocked"` value (currently used for manual/
  maintenance blocks) — no new concurrency or availability-check logic.
- UI: a calendar grid per resource (click a day/range to toggle a block), not a text date-range
  form — per the client's visual-UI preference. Blocked days render as a distinct colored cell;
  clicking again unblocks (if no booking exists on it).

## 5. Vendor booking approvals

- Dashboard surfaces the vendor's own `booking_items` where `approval = "pending"`, rendered as
  cards (status-colored: pending/approved/declined) rather than a plain table — event date/time,
  customer first name only (no full PII beyond what's needed), item, qty.
- Approve/decline reuses the existing server-side approval logic (already present for admin),
  exposed through a vendor-scoped wrapper that checks the item's listing belongs to that vendor.

## 6. Crew check-in/out

- Stays token-link based (`/crew/$token`), no crew accounts (per client decision).
- Checklist ticks now persist: each toggle calls a server fn that updates
  `crew_checkins.checklist` for that booking (upsert on first touch).
- Two buttons, "Arrived" / "Departed", write `arrivedAt` / `departedAt` once (idempotent — a
  second tap doesn't overwrite an existing timestamp; shows "Arrived at HH:MM" instead of the
  button once set).
- `/admin` booking detail drawer shows these timestamps + checklist completion read-only.

## 7. Maintenance tracking

- After marking "Departed" on `/crew/$token`, a lightweight form appears: severity select
  (note / needs service / damaged) + short description, submits a `maintenance_logs` row.
  No auth beyond the existing token (consistent with the rest of that route).
- Admin can also log one directly from `/admin` (e.g. a walk-around inspection), and marks one
  resolved (`resolvedAt`/`resolvedBy`) from there.
- A resource with any unresolved `needs_service`/`damaged` log shows a warning badge wherever
  that resource appears in `/admin`, and **new bookings against that resource are blocked**
  server-side (availability check additionally rejects if an unresolved log exists) until an
  admin resolves it — consistent with the existing "truck/crew capacity gates availability" rule.

## 8. Visual-UI requirement (applies across this slice)

Per client preference: prefer calendars, cards, and status chips over plain text forms/tables
wherever the data is inherently visual (dates, approval status, severity). Plain text stays for
genuinely textual fields (descriptions, notes). Still follows existing accessibility rules
(keyboard nav, contrast, ARIA) — visual controls, not inaccessible ones.

## 9. Out of scope (confirmed later-phase, untouched)

Stripe Connect automated payouts, live partner inventory sync, routing/logistics optimization,
unified rental+store cart, partner vendors' own delivery crews, multiple logins per vendor.

## 10. Testing

- Unit: `asVendor()` scoping (rejects non-vendor, scopes correctly), draft approve/reject merge
  logic (price/unit never merge even if present in a tampered payload), maintenance-log
  availability block, checkin idempotency (second "Arrived" tap doesn't overwrite timestamp).
- Integration: vendor dashboard loader returns only that vendor's data; admin review queue
  approve/reject round-trip.
- Manual/browser: vendor login → edit a listing → admin approves → change appears on public
  site; crew token flow end-to-end (checklist persists on reload, arrived/departed, maintenance
  flag → resource blocked in `/admin` until resolved).
