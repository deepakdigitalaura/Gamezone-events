# Final requirements — email from Zeeshan (GameZone Events)

Received: 2026-10-22. Confirmed by the developer as the **final requirement**.
Saved verbatim below as pasted (the original tables arrived flattened, one cell per line).

---

I want to consolidate our previous discussions into one updated brief covering what we’re building, what needs to launch first, which systems will handle each responsibility, and what we can manage manually while developing further automation.

This updates the earlier scope in two important ways: we’ll launch a selected partner catalogue rather than importing everything immediately, and we’ll develop a small holiday store alongside rental V1 rather than postponing the entire store.

Our priority is to start accepting orders as soon as the essential booking, payment and fulfilment processes are tested. The broader marketplace remains the roadmap, with each phase clearly scoped, priced and scheduled.

1. Overall direction
   GameZone will give customers one place to book gaming trailers, rent equipment, arrange services, purchase party supplies and order personalized gifts.

Long term, we want rental-management capabilities comparable to the key functions we need from platforms such as InflatableOffice, combined with our own customer experience and regional partner network.

We do not need to recreate every feature immediately. Please prioritize the functions required to sell and fulfil orders reliably.

2. Customer-facing navigation
   Please organize the website around these five paths, refining the wording for clarity and conversion:

Navigation option

Destination

Book a Gaming Trailer

Quick trailer booking

Schools, Corporate & Groups

School, corporate, church, camp and community inquiries

Build Your Event

Custom combinations of equipment and services

Party Packages

Approved ready-made bundles

Browse Rentals & Shop

Clearly separated rentals, services and store categories

“Book a Gaming Trailer” should be the strongest visual action. The other paths should remain easy to find without five competing oversized buttons.

Customers can browse before entering personal details. Request the event date, time and location when needed to calculate accurate availability, delivery and recommendations.

On mobile, keep navigation compact, the cart accessible and the relevant booking action visible. Preserve selections when customers move between sections.

3. Keep checkout add-ons subtle
   Please retain the optional add-on approach in the preview.

After selecting a trailer or package, customers can see a small “Complete Your Party” section featuring relevant equipment, services or store products.

Requirements:

Display the additional price clearly.
Never preselect paid extras.
Make skipping easy.
Recommend suitable items based on date, location, age, theme and budget.
Check availability and delivery compatibility.
Preserve the original booking when customers explore extras.
Recalculate the complete total when selections change.
Clearly distinguish instantly available items from those requiring confirmation.
Customers should be able to complete a basic trailer booking quickly.

4. Two parallel launch tracks
   Track A: Rental marketplace V1

Launch with our trailers, approved packages and a selected range of Steve’s recommended rentals.

Include reliable availability, buffers, regional delivery pricing, Stripe payments, an admin calendar, agreements, confirmations and essential reminders.

Track B: Small holiday store

Start with approximately 5–10 approved products or offers: gifts, personalized orders, party favours, loot bags or party supplies.

Customers should be able to shop separately and add eligible products to bookings. If a unified checkout would materially delay launch, propose an interim linked-store approach with clear pricing and fulfilment information.

Each track should launch when ready without waiting for the other.

5. Selected Grand River catalogue
   We have permission to use Grand River’s inventory information, photos and pricing:

https://grandriverinflatables.com/rentals/

For V1, start with the products Steve has already recommended, plus a manageable selection of popular rentals and easy residential add-ons.

I’ll prepare the initial document using the information already supplied and the website. Steve’s team will review, correct and complete it before publication.

Keep his current rental prices for the products themselves. Delivery, attendants, special requirements and our supplier payout or commission must be confirmed separately.

Each approved listing needs:

Supplier product ID and source link.
Photos and description.
Rental price, included duration and additional-time options.
Configurations, quantities and inclusions.
Storage/dispatch location and service area.
Setup footprint, clearance, surface, power and access requirements.
Required accessories and attendants.
Delivery, collection and customer-pickup options.
Setup, teardown and turnaround time.
Weather restrictions and minimum booking notice.
Booking mode: instant booking, availability request or custom quote.
Do not treat imported product information as live inventory availability.

6. Editable products, services and packages
   We need admin tools to add and update offerings without a developer for each change.

Support:

Rental equipment.
Staffed services.
Retail products.
Personalized orders.
Packages.
Quote-only offerings.
Allow editable categories, descriptions, images, prices, options, suppliers, quantities, lead times and fulfilment methods.

Listings should have draft, approved/published and unavailable states. Bulk import/export can be added where it saves setup time.

Packages must reserve their actual components. An item appearing in several packages still represents the same physical stock.

7. Clear system responsibilities
   Please assess the following structure before implementing overlapping tools:

Responsibility

Proposed system

Inventory, availability, holds, buffers, delivery pricing and reservations

One booking backend: custom or InflatableOffice, following your comparison

Payment transactions

Existing Stripe account

Inquiries, opportunities, follow-ups and communication history

HighLevel, subject to assessment

Travel distance and duration

Google Maps

Retail stock, product orders and fulfilment

Assess retaining WooCommerce

Connections between systems

Direct integrations where practical; Make for suitable non-critical workflows

The booking backend must be the authoritative system for reservations. CRM or calendar entries must not independently promise trailer availability.

Stripe payment records must be reconciled to the correct booking or store order. A successful payment alone must not imply supplier approval or a signed agreement.

Please compare the focused custom-backend approach with IO integration, including implementation cost, recurring charges, limitations, maintenance and launch timing. Keep that assessment focused and time-limited so it doesn’t stall the launch.

8. Availability and shared inventory
   For our own inventory, automate:

Quantity and reservation checks.
Shared components across packages.
Required accessories.
Maintenance and manually blocked periods.
Temporary checkout holds and expiry.
Simultaneous booking protection.
Rechecking after dates, times, addresses or products change.
The same checks for staff-created bookings.
Check equipment and fulfilment capacity. Named crew assignment can remain manual initially, but the system must reserve approved truck/crew capacity or apply operating limits.

A trailer being free must not make it bookable if we cannot provide the required truck, driver or coach.

9. Partner bookings and calendar connections
   Initially, partner products can use “Request availability.”

The system should record the request, notify our team, track supplier approval and send the final quote/payment link after approval.

We need to investigate an authorized connection with Steve’s booking system so bookings, holds, changes and cancellations affect the same equipment on both sides.

A shared calendar can help visibility, but automatic booking requires dependable resource checking and reservation—not just calendar display.

Until this is tested, partner bookings remain manually approved.

For mixed carts, customers should be able to:

Confirm our trailer and request partner extras separately; or
Request confirmation of the entire combination before payment.
The interface must show what is confirmed and what remains pending.

10. Regional delivery and scheduling
    Our first two trailers retain the agreed standard delivery rules. Cambridge-based trailers and other suppliers require their own dispatch locations and charges.

Support configurable zones, included distance, per-kilometre pricing, minimum dispatch amounts, delivery/collection trips and eligible pickup options.

Use Google Maps travel estimates with configurable contingency, setup and teardown allowances.

Check both the previous and next bookings when inserting an event. Complex routes can require manual approval before payment in V1.

If a nearby trailer is unavailable, show suitable alternatives where possible:

Another time using a closer trailer.
The requested time using a farther trailer, with its delivery price.
A request for assistance.
Keep customer delivery fees separate from internal travel costs. Confirmed prices must remain fixed when we change assignments internally.

11. CRM and communication setup
    Please assess HighLevel and confirm whether our marketing retainer already includes suitable access.

Use one customer record with a separate opportunity for each event, linked by booking ID. A returning customer may have several events, so updates and reminders must remain specific to each booking.

Track the event details, products, source brand, referral partner, assigned staff, quote value, approval status, payment status and next action.

Suggested sales stages:

New inquiry → Details needed → Quote sent → Partner approval → Awaiting deposit → Confirmed → Completed.

Include lost and cancelled outcomes, with payment and fulfilment statuses tracked separately.

12. Manual versus automated work at launch
    Function

Automated

Manual

Own-inventory booking

Availability, pricing, holds and approved confirmation flow

Exceptions and operational review

Partner rentals

Request capture, notifications and approval tracking

Supplier confirmation

Standard delivery

Configured fee and travel calculations

Unusual routes/access

Quotes

Standard package totals

Larger corporate and custom events

Payments

Stripe processing and balance updates

Refund/adjustment approval

Resources

Equipment and approved capacity reservation

Named crew assignment

Product content

Display approved information

Entry, verification and approval

Event handoff

Generate brief and checklist

Dispatch and physical inspections

Supplier payments

Track amounts due

Reconcile and approve payouts

Custom gifts

Capture requirements and track status

Supplier approval, pricing and proofs

Manual tasks should have an assigned owner, deadline and visible status.

13. Essential launch automations
    Please include:

Inquiry acknowledgment and assignment.
Missing-information requests.
Quote follow-ups.
Partner-approval reminders and escalation.
Hold expiry and resource release.
Verified payment updates.
Booking confirmations.
Balance reminders.
Complimentary add-on selection reminders.
Event instructions and access-detail requests.
Alerts for unassigned resources or missing approvals.
Post-event thank-you and feedback requests.
Integration-failure alerts and safe retries.
Stop quote follow-ups when a customer replies, books or declines. Replace old reminders after rescheduling and stop inappropriate messages after cancellation.

Assign one system to send each message type. We should not send duplicate confirmations from the CRM, website and payment tools.

Cancelling a booking and issuing a refund must remain distinct actions.

14. Holiday store and personalized orders
    For standard products, launch with clear prices, options, stock/supplier controls, processing times, fulfilment methods, payment and confirmations.

For personalized orders, initially use:

Customer submits requirements.
Our team confirms supplier availability, price and deadline.
Customer approves any required proof.
We issue payment instructions according to the approved order process.
Production and fulfilment are tracked.
Custom requests must not trigger production without the required approval and payment conditions.

Track rentals by time-based availability and retail products by stock and production capacity. Orders containing both need separate fulfilment statuses and delivery promises.

Clearly distinguish shipping, pickup and delivery with an event crew. Affiliate products should direct customers to the external seller and remain outside our paid checkout.

15. Admin, customer and crew access
    V1 admin: inquiries, quotes, bookings, store orders, calendar, inventory, assignments, payments, supplier approvals and exception alerts.

Customer access: secure booking/order link, confirmed and pending items, balance, instructions, agreements and change requests.

Crew access: mobile-friendly event brief with schedule, address, contacts, access details, equipment and checklist. A full crew app can follow.

Vendor access: manual communication or a simple approval link initially; a fuller dashboard can follow.

Keep internal margins, supplier costs and private notes out of customer views. Apply appropriate staff permissions and maintain change history.

16. Marketing and holiday offers
    Prepare campaigns for eligible past customers, upcoming bookings and new visitors.

Potential offers include event bundles, personalized gifts, party-favour packages and holiday bookings. Only promote products after pricing, fulfilment and order cutoffs are confirmed.

Track source, campaign, inquiries, paid orders, add-on acceptance, average order value and contribution margin.

Preserve useful existing URLs, content and search visibility through a migration/redirect plan.

17. Later phases
    After launch, prioritize based on actual workload and sales:

Live partner inventory connections.
Vendor and crew dashboards.
Equipment check-in/out and maintenance tools.
Improved routing and assignments.
Expanded store and supplier fulfilment.
More detailed margin reporting.
Broader regional coverage.
Please keep the architecture ready for these additions without making them all launch requirements.

18. Acceptance tests and delivery plan
    Before rental launch, demonstrate:

Two customers attempting the same slot.
Shared equipment in packages and standalone orders.
Unavailable truck/crew capacity.
Travel conflicts between bookings.
Cambridge delivery pricing.
Mixed confirmed/pending orders.
Failed payments and expired holds.
Rescheduling and cancellation.
Integration failure and recovery.
Before store launch, demonstrate stock limits, order confirmation, custom-order approval, fulfilment deadlines and shipping versus event delivery.

GameZone should control the repository, hosting, database, domain, Stripe account and other core accounts. Confirm ownership, backups, documentation, training and support.

Please return one phased plan showing:

What already works versus demo functionality.
Minimum rental and store launch scope.
Manual tasks and their owners.
Decisions or information needed from me or Steve.
Setup and development costs.
Monthly subscriptions, messaging and usage charges.
Who maintains each connection.
Earliest achievable dates for rental launch, store launch and the first holiday campaign.
The aim is to get a focused, dependable version accepting orders quickly, then expand based on customer demand and operating results.

Thanks,
Zeeshan
GameZone Events
