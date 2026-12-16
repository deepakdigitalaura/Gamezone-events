# Response to "GameZone Website Updates v.1" (V1 Website and Operations Master, 25 Nov 2026)

Prepared for: Zeeshan, GameZone Events
Date: 26 November 2026
Covers: the V1 master's handover request on page 66 — what is already complete, what needs changing, the owner inputs still required, and an end-to-end test and launch plan.

Reference build: https://gamezone-events-phi.vercel.app

---

## 1. Short answer

The V1 master is accepted as the governing specification for V1. We are not starting a second booking engine; the existing deployment stays as the base, as instructed.

Roughly **two thirds of the V1 backend already exists** in the current build — availability with per-resource calendars, server-authoritative pricing, atomic holds with a database-level double-booking guard, Stripe checkout, a payment ledger, a staff admin with a booking queue and calendar, scheduled-message infrastructure, SEO redirects and content migration.

Five things in the current build **contradict the master and will be corrected**. You answered the five pricing and policy questions on 26 November, so those are closed (section 4.1). **Four points still need a decision from you**, because they conflict with instructions we were previously given (section 4.2). Two features are **already live and the master asks us to pull them back** — we will not touch those without your explicit confirmation (section 4.3).

The single largest blocker is not in the website at all: **no email or SMS sender is connected**, so none of the 67 templates or 24 workflows can be activated by anyone yet.

---

## 2. Already complete (built, deployed, and testable today)

| Master section | Status in current build |
|---|---|
| Scheduling engine, per-resource calendars (p13, p34) | Complete. Every trailer, crew member and add-on has its own calendar; a booked event removes stock from every package and pathway that shares it. |
| Atomic reservation and no double-selling (p16, p34, p65) | Complete. Holds are taken inside one database transaction with a Postgres exclusion constraint as the final guard. Two customers cannot take the same slot even on simultaneous clicks. Concurrency tests exist. |
| Server-authoritative pricing and versioned quotes (p33, p34) | Complete. Totals, travel, discount and HST are computed server-side; the browser's numbers are never trusted. |
| Travel priced from a real address (p11) | Complete. Google Maps distance from the dispatch yard, with a staff review flag for long routes and a previous/next route feasibility check. |
| Checkout hold with visible expiry (p16) | Complete, expiry configurable. |
| Online payment (p11, p16) | Complete in sandbox. Stripe hosted checkout, signed webhook, idempotent provider references, duplicate and late callbacks resolve to one ledger entry. **Not yet live** — see owner inputs. |
| Payment ledger and balance arithmetic (p16, p33) | Complete. Balance is always accepted total minus verified receipts; it is never a typed amount. Manual and e-transfer payments are recorded by staff into the same ledger. |
| Staff admin (p30) | Complete. Dashboard, booking queue with detail drawer, calendar, confirmed bookings list, leads, payment-link queue, cancel and reschedule, failed-message retry, manual payment recording, customer payment links. |
| Content and rate editing by staff (p30, p26) | Complete. Listings, categories, delivery bases, trailer-checkout options, opening hours, packages, slots and buffers are all editable in admin — nothing above is hardcoded. |
| Message infrastructure and send window (p36, p37) | Partly complete. The outbox, scheduling, deduplication, stop-rules and daily cron all exist and are tested. **No sender is connected**, so nothing can actually be delivered. |
| Four pathways, page structure (p6, p7) | Complete as pages: homepage, gaming trailers, rentals, party packages, group/school quotes, corporate, service areas, city pages, blog, FAQ, terms, privacy, contact, account. |
| SEO and content migration (p26) | Complete. 60 city pages and the blog are preserved at their original URLs with a tested redirect map; sitemap and noindex rules for admin, cart and checkout are in place. |
| Historical data migration (p64) | Built and dry-run clean: 283 customers, 298 bookings, 1,874 leads imported from the WordPress database with zero money mismatches, idempotent and reversible, with a reconciliation report. **Not yet applied to production** — awaiting your go-ahead. |
| Release tests (p65) | Partly complete. Double-booking, duplicate and late payment callbacks, integration-failure and concurrency cases are automated (121 server tests passing). The remaining rows in your matrix are listed in section 6. |

## 3. Confirmed against the master and being corrected (no decision needed from you)

These are five places where the master is right and the current build is wrong. We are fixing them without further discussion.

1. **The one-hour rule is currently applied twice.** The build reserves a buffer both before and after every event, which produces a two-hour gap and hides slots that are genuinely bookable. The master's rule — one shared 60-minute minimum, or longer when teardown plus route plus setup plus contingency demand it — is correct and we are implementing exactly that. The customer-facing line "1-hour buffer reserved before & after" will also be removed.

2. **Capacity is overstated.** Both trailers currently claim "up to 28 players" on six screens. This will become 24 ft / 6 screens / up to 24, and 40 ft / 8 screens / up to 30, per the master — subject to the capacity question in section 4.

3. **The second trailer is a duplicate of the first.** The build has two identical six-screen units. The 40 ft XL needs its own real specification, photographs, measured access requirements and capacity. We need the photographs and measurements from you to finish this.

4. **Free delivery can still appear.** Travel is currently a free-radius model, which produces $0 delivery inside the radius. We are replacing it with a hard $50 minimum and the approved city-or-distance rule, and "Request delivery quote" when an address cannot be priced — never a zero fallback.

5. **A verified payment currently confirms the booking immediately.** The master's sequence — payment creates a receipt and a paid resource block, then a human approves, and only then a final confirmation is sent — is correct and is a real safety improvement. We are inserting the staff approval gate between the two and splitting the current single confirmation email into a payment receipt and a separate post-approval confirmation.

## 4. Points in the master that need your decision

We will implement these as configurable fields with safe fallbacks, as the master instructs, but they cannot be published or launched on our judgement.

### 4.1 Release gates — answered by you on 26 November, now closed

| # | Issue raised | Your decision | What we are doing |
|---|---|---|---|
| 1 | Capacity contradicts itself on page 9 (table says 24 on six screens; the paragraph says six two-player screens hold 12). | Your call, not ours. | We publish the master's table figures — 24 ft up to 24, XL up to 30 — and leave both editable in admin. If a customer dispute arises from the game-mix limit, the published figure is the one you chose. |
| 2 | Terms unresolved while payment is in V1. | No issue — Stripe is in sandbox, so no real money is moving. | Agreed, this is no longer a blocker for building. It becomes a blocker again on the day we switch Stripe to live keys; we will not do that until the accepted terms text exists. |
| 3 | Effective date for the new rates ($499 / $575 / $699 against the live $429 / $499 / $649). | New bookings take the new rates; existing bookings finish at their old rates. | Exactly how the system already works — see the note below. No waiting period is needed. |
| 4 | GZE50 is not mentioned in the master, and the master adds a $50-off-for-full-payment offer. | Do not add a coupon; you will add coupons from the admin panel when you want them. | Nothing to add or remove. The existing GZE50 **is** the master's full-payment offer: $50 fixed, full payment only, refused on a deposit, with tax applied after the discount. There is no double discount, because they are the same thing. Further coupons are yours to create in admin. |
| 5 | Travel at $2.50 per one-way kilometre with tolls included, against a round-trip cost. | Your call, not ours. | We implement it exactly as written: $2.50 per one-way km, $50 minimum, city table or distance (never both), and "Request delivery quote" when an address cannot be priced. The rate is configurable in admin, so you can change it without a code release. |

**One correction on the effective date.** "After all the old bookings finish" would mean waiting months, because bookings already exist for dates far ahead. It is also unnecessary: every booking stores its own prices at the moment it was accepted, so an old booking keeps its old total permanently even after the catalogue changes. This means the new rates can take effect the day you say, with no risk to anything already booked. Unless you tell us otherwise, we will switch the catalogue to $499 / $575 / $699 as soon as the corrections in section 3 are deployed, and every existing booking will stay exactly as quoted.

### 4.2 Scope conflicts with instructions we were previously given

| # | Issue | What we need |
|---|---|---|
| 6 | **Are the Grand River items owned add-ons or partner items?** In October and November you instructed us that Grand River is GameZone's own supply, not a partner — one booking flow for every product, no partner badges, names or split choices, and the 26 items in the material folder go live. The master now classifies non-GameZone inventory as quote-only partner inventory. | A direct answer: are those 26 items instantly bookable as owned add-ons, or do they become "Request availability"? This decision reverses a shipped flow either way, so we want it in writing. Steve's two trailers being quote-only is clear and not in question. |
| 7 | **The $900 threshold versus the $1,000 threshold.** On 28 October you set a $900 rule for manual versus automatic handling. The master (p18) uses $1,000 rental price for Cambridge collection. | Confirm which figure applies, and whether they are the same rule or two different ones. |
| 8 | **The four-hour package.** The master says there is no approved four-hour rate. The build has a $749 four-hour package, and historical imported bookings use it. | Our plan: remove it from public pricing, keep it staff-bookable, and preserve every historical booking at its original rate. Confirm. |
| 9 | **XL costs the same as the 24 ft unit, and groups of 25–30 must use XL.** The master states there is no approved XL surcharge. | This means the largest groups consume the most expensive asset at the lowest price per head. We will build it as specified, but you should decide whether that is intended. |

### 4.3 Live features the master asks us to pull back

We will not change these without your confirmation, because they are working and customers can use them today.

- **The holiday store (`/shop`)** takes real orders now. The master says unverified products must be "Coming soon", quote-only, or unpublished. Does the store stay live, or come down?
- **Instant booking on the Grand River catalogue** — the same question as item 6, from the customer's side.

### 4.4 Technical notes on your instructions

- **Immutable IDs `gz_main_24` / `gz_main_40`.** We will add these as a mapping layer rather than renaming the existing identifiers, because 298 imported historical bookings are already attached to the current ones. Renaming would break that history; mapping achieves the same result safely.
- **The 24-hour versus 48-hour short-notice cutoff.** The build already defaults to 24 hours with a customer-facing block on dates that are too soon. Confirm 24 or 48 and we will publish it.
- **Keeping 437-775-6910 for SMS and WhatsApp.** Before we commit to this we must check number portability and WhatsApp Business eligibility; migrating a number that already has a consumer WhatsApp app on it requires removing that app first. We will report what is actually possible rather than assume.

## 5. The blocker that is not a website problem

**No email or SMS provider is connected to this project.** The outbox, scheduling, send-window logic, deduplication and stop-rules are all built and tested, and the daily cron runs — but there is no sender, so no message can leave the system.

Until a provider is set up with a sender identity, a mailing address, an unsubscribe link and a recorded permission basis — which the master itself lists as a release gate on page 4 — the following cannot work, for anyone:

- payment receipts (R06 / C08)
- final booking confirmations (R07 / C09)
- every one of the 67 templates and 24 workflows
- the 8 a.m. to 11 p.m. follow-up window

This is the highest-priority owner input. Everything else in the communications sections of the master is ready to receive it.

## 6. End-to-end test and launch plan

### Stage 1 — Corrections (no decisions needed)
The five items in section 3. Ends with the full automated suite green and the one-hour rule demonstrated against your page 65 cases: 11–1 then 1:30 refused on the same unit, 2 o'clock allowed only when the route genuinely fits, and a three-hour event on a distant route producing adjusted feasible starts rather than a fixed two-hour gap.

### Stage 2 — Catalogue and policy truth (unblocked by your 26 November answers)
New rate card at $499 / $575 / $699 with every existing booking preserved at its original total; travel at the approved $2.50 per one-way km with a $50 minimum and no free fallback; capacity set to 24 and 30. Still waiting on the city table, the XL specification and photographs, and the terms text before Stripe goes live.

### Stage 3 — Payment to approval sequence (needs stage 2)
Paid-pending state, payment receipt, staff review queue entry, deliberate approval, one final confirmation for that booking version. Tested with: deposit and full first payment, duplicate and late webhook callbacks, a paid payment against a lost hold going to the paid-conflict queue, and later balance payments producing a receipt only with no lifecycle restart.

### Stage 4 — Add-ons and partner requests (needs section 4.2)
Owned extras with real inventory, staffing, power, footprint, age and weather rules; shared stock checked across bundles and individual orders; partner requests as Q01 intake with supplier acceptance before any price or payment link exists.

### Stage 5 — Communications (needs section 5)
Provider connected, then templates activated in a controlled order: transactional receipts and confirmations first, optional sequences last, each verified against the send window with daylight-saving cases (22:59 sends, 23:00 waits, 07:59 waits) and the reply-suppression rule.

### Stage 6 — Historical data cutover
Apply the already-dry-run import to production on a database branch first, reconcile counts and money, then cut over with a tested rollback path and monitored alerts. Ambiguous records are quarantined for staff review; no old lead is enrolled into a new chase and no confirmation is resent.

### Stage 7 — Monitored launch
A small controlled launch, inspected for completion rates and exceptions, then expanded. Reporting: quote-to-paid conversion, paid-to-approved delay, abandoned checkout, travel objections, support load and fulfilled bookings. We will not forecast a conversion uplift without data.

Stage 1 can start immediately. Stages 2 to 5 start the day the corresponding inputs arrive, and are independent of each other, so an answer on any one of them unblocks work without waiting for the rest.

### What we still need from you, in priority order

1. An email and SMS provider, with sender identity and permission basis. Blocks all messaging.
2. The Grand River classification — owned add-ons or partner quote-only — and whether the holiday store stays live. Blocks the rentals flow either way.
3. The travel city table and billing origin. The $2.50 per one-way km basis is settled; we still need the actual city-and-amount list to load, and which address the billing distance is measured from.
4. Photographs, measured dimensions and access requirements for the 40 ft XL unit, and the physical mapping of both units to `gz_main_24` and `gz_main_40`.
5. Owned add-on prices, staffing, footprints, anchoring and age or VR rules, per item. Each unconfigured item stays quote-only, so this gates only the items it names.
6. The $900 versus $1,000 threshold, and whether the four-hour package is removed from public pricing only.
7. The accepted customer terms text. Not needed to keep building, but required before Stripe is switched from sandbox to live.

Already settled on 26 November: capacity figures, rate effective date, coupons, and the travel rate basis.

## 7. Scope note

Everything above is within the V1 master as written. The following are genuine additions to what was previously agreed, and we are flagging them before starting, per page 66: the second physical trailer as a distinct product, the staff approval gate inserted into an already-working payment flow, and the rollback of the holiday store and instant partner booking if that is what you decide. Phase 2 is treated as a separate roadmap and is not blocking this launch.
