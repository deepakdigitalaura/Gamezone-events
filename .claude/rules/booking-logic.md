---
description: Booking, scheduling, pricing, surcharge and commission business logic
globs:
  [
    "src/lib/pricing*",
    "src/lib/cart*",
    "src/data/catalog*",
    "src/routes/book*",
    "src/routes/rentals*",
    "src/routes/admin*",
    "src/routes/events.*",
  ]
---

# Booking & business logic rules

Authoritative spec: brief sections 4 (Booking/Scheduling), 5 (Surcharge), 6 (Commission), 8.3–8.4 (Availability/Pricing engines).

- **Trucks first, always.** Game Zone's two trucks (`vendors` entries with `own: true` in the current `catalog.ts`, later `is_owned_inventory = true` in the DB) sort before every partner item on every listing, category, event-type, and search surface. They retain 100% of revenue — never compute or display a commission on them.
- **Per-resource availability, not a global calendar.** Each bookable unit (Truck 1, Truck 2, each partner unit) has its own independent calendar. Truck 1 and Truck 2 can be booked at overlapping times. A resource cannot be rebooked within its buffer window of another booking on the _same_ resource.
- **Buffers are configurable, default 60 minutes, per resource.** Never hardcode `60` as a literal buffer check inline — read it from resource config (currently none exists in `catalog.ts`; this is a gap to fill with real resource records, not a magic number in `pricing.ts`/`cart.tsx`).
- **Concurrency-safe double-booking prevention is a server/DB concern**, not something a client-side check can guarantee. Client-side availability checks (e.g. the `bookedDates` array in `catalog.ts`) are UX hints only; the server must re-validate and reject conflicting bookings atomically (DB exclusion constraint on the blocked time range) before confirming payment.
- **Pricing is server-authoritative.** `src/lib/pricing.ts` is currently client-only and says so in its own comment — keep that comment accurate. Any server-side pricing function must be the single source of truth for a given booking's totals; the client only renders what the server returns once a server exists.
- **Surcharge:** distance-based from each vendor's home base, itemized per item, shown before payment. Gaming trucks may use an imported flat-city-amount override; everything else uses free-radius + per-distance-rate. Don't collapse this into one global `FREE_DELIVERY_KM`/`SURCHARGE_PER_KM` constant (as `pricing.ts` does today) once real vendor data exists — those must become per-vendor/per-category configuration, not shared constants.
- **Commission:** per vendor, category, and region, with most-specific-match-wins resolution. Never a single flat percentage. Snapshot the resolved `commission_rate`/`commission_amount` on the booking record at booking time — never recompute historic bookings from live rates.
- **Categories, vendors, event types, combos are data, not enums.** `catalog.ts` is a Phase-1-prototype stand-in for what must become database tables. When moving logic server-side, don't re-encode it as a TypeScript union or switch statement — keep it queryable/configurable.
- **Truck/crew capacity gates availability.** A free trailer is not bookable unless approved truck, driver and coach capacity (or operating limits) allow it. Named crew assignment stays manual at launch.
- **Partner items are "Request availability" at launch.** Imported Grand River data is never treated as live availability; partner bookings stay manually approved until a live connection is tested. Mixed carts must show each item as Confirmed or Pending.
- **Launch-scope boundary** (per `docs/requirements/2026-10-22-zeeshan-final-requirements.md`): rental V1 cart = trailers + approved packages + selected partner rentals + eligible store products, including "Build Your Event" combinations of approved items. A unified rental+store checkout, live partner inventory sync and vendor self-serve are later phases — don't build them early unless explicitly asked.
