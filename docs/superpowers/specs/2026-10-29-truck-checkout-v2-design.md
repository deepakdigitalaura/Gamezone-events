# Gaming trailer checkout v2: design (demo 2026-10-30)

Goal: `/book` for the gaming trailer looks and behaves like the live WordPress checkout
(`docs/audit/2026-10-29-woocommerce-admin-audit.md`), on our server-authoritative backend, plus
coupons and the admin tools staff use today. Approved in chat on 2026-10-29.

Out of scope today: vendor login dashboard, multi-vendor nearest-unit allocation, Stripe card
payment (still "team sends a payment link"), reCAPTCHA.

## Decisions (from the user and their manager)

Per-km delivery from the nearest base · fixed start slots, admin-editable · `GZE50` full payment
only · tax after discount · minimum notice set in admin · 10-minute hold with a visible timer ·
vendor approve confirms directly (later phase) · coupon rules C1–C13 as agreed in chat.

## Data (one forward migration, `0010`)

- `settings (key text pk, value jsonb)`. Keys: `start_slots` (`["10:30","11:00",…]`),
  `extra_slots` (`{"2026-11-07": ["14:30"]}`), `deposit` (`150`), `truck_addons` (bundle and
  upgrade rules, below). Admin edits them; code reads them per request.
- `coupons`: code (unique, stored upper-case), kind `fixed|percent`, amount, starts_at, ends_at,
  min_subtotal, full_payment_only, usage_limit, per_customer_limit, listing_ids/category_ids
  (empty = everything), active, created_at.
- `bookings` + `coupon_code`, `payment_plan` (`full|deposit`), `deposit_due`.
- `leads`: name, phone, email, city, step_reached, data jsonb, booking_id, created_at.
- Seed/data: four package listings (1.5 h $429 Starter, 2 h $499 Most Popular, 3 h $649 Best
  Value, 4 h $749 admin only) whose components are the existing `trailers` pool (qty 2) plus the
  crew pools; the pool gets the yard dispatch profile. Six add-on listings (extra players $75, VR
  $150, extra VR headset $75, Soccer Dart $149, Basketball $149, Driveway Games $79) with their own
  resources, so two parties can't get the same inflatable. Quantities are placeholders until the
  client confirms, editable in admin: Soccer Dart 1, Basketball 1, VR headsets 2, Driveway Games 1;
  extra players reserves nothing. The old "Neon"/"Volt" placeholder
  listings are unpublished, so one gaming trailer shows on the site.

## Flow (same order as the live site)

1. **Contact**: first name, phone, email, city, honeypot → saves a lead.
2. **Package** cards: label, hours, price, one-line description, "+ travel fee by address". The
   4 h package shows only to staff.
3. **Date**: calendar, past dates and days inside minimum notice off.
4. **Time**: the configured slots plus that date's extra slots as buttons. A server function
   checks each slot for the chosen package length (pool capacity + buffer, the same check as
   booking) and returns which are free. Taken slots are greyed; the first free slot is
   pre-selected; 1:30 PM carries "Most popular"; end time shown from the package; inside 24 h a
   "call us" note. Changing the package or date re-asks the server.
5. **Add-ons**: live-site rules. Not 3 h: individual add-ons plus bundles (Ultimate $349;
   VR + 1 inflatable $249; 2 inflatables $249), extra VR headset only with VR, driveway never in a
   bundle. 3 h: one free upgrade (VR/Soccer Dart/Basketball), a 2nd for $99, a 3rd for $149.
   "No thanks" skips. Changing the package keeps the add-ons that are still valid and says which
   were removed (the live site silently clears them all).
6. **Address**: Maps autocomplete; delivery = per-km from the base (server), shown before
   payment. Going back and forth keeps the address (the live site clears it).
7. **Review & pay**: entering this step creates a real **10-minute hold** priced by the server, and
   the timer counts down. Full payment or $150 deposit, split into "due now" and "due on event
   day". Coupon box (pre-filled from `?coupon=`). "Book" turns the hold into a request the team
   sends a payment link for (as today). Changing plan or coupon re-prices the same hold; an
   expired hold says so and offers to re-check.

The client sends ids, times, add-on keys, plan and coupon code only. Every amount comes from the
server; the client never sends a price (the live site does).

## Pricing (server, pure functions + one transaction)

subtotal = package + add-ons − bundle/upgrade savings → − bundle discount on partner items (now
also on the server) → − coupon (product price only, never delivery; never below 0) → + delivery →
tax 13% on that → total. Deposit plan: due now = deposit + its tax; the rest on event day.
The coupon row is locked `FOR UPDATE` in the hold transaction, and active uses (held, awaiting
payment, confirmed) are counted against the limits, so the last use can't be taken twice.

## Admin

Coupons list/create/edit/disable with uses and discount given · start-slot editor and "open an
extra slot on a date" · block a time range on a trailer with a reason (buffer added automatically)
· "New booking" opens the same wizard in staff mode (4 h package and custom start time allowed,
same availability checks) · minimum notice per package in the listings editor.

## Edge cases covered (and tested)

Two customers on the last free trailer · slot free for 1.5 h but not 3 h · buffer between back-to-
back events · past date or inside minimum notice (server refuses, not just the UI) · hold expires
mid-checkout · coupon expired, inactive, wrong product, below minimum, deposit plan with a
full-only code, per-customer limit, last use raced · discount larger than subtotal · price
tampering (server ignores client numbers) · package change with incompatible add-ons · add-on
inflatable already out at that time · admin-only package requested by a customer · unknown or
unreachable address · yard address not set (clear message, no $0 fee).

## Yard address

Not received yet. Booking keeps refusing to price delivery from the TBD yard. For the demo, staff
enter a placeholder base in Admin → Delivery and it is labelled as such; replacing it later is a
data change only.

## Verification

Vitest for pricing, coupons, slot availability and holds (existing pattern in
`booking.server.test.ts`); typecheck, lint, build; the whole wizard driven in the browser at
mobile and desktop widths, including the tamper and race cases.
