# Current site admin audit (WordPress + WooCommerce): 2026-10-29

Read-only visual audit of the live `gamezoneevents.ca` admin, done to learn how bookings, coupons,
surcharges and orders work today. Nothing was saved or changed. Edit screens were not opened,
because WordPress writes an edit lock when one opens. No customer personal data is recorded here.

## What runs bookings today

A custom plugin, **"GTB" (Gaming Truck Booking)**, sits on top of WooCommerce. Its four admin pages:

| Page                 | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GTB Bookings Manager | Daily schedule per trailer (prev/next day), weekly view, **add manual/phone booking** (name, phone, date, any start time, duration 1.5/2/2.5/3/4/5 h, notes), **block a time range** (exact range, no auto buffer, with reason), **force-open a custom slot** on one date (e.g. 2:30 PM to reduce idle gaps; disappears once booked or the date passes), edit/cancel a booking, and package price editing that also updates the WooCommerce product price. |
| GTB Surcharges       | **Flat travel fee per city** (67 cities, $50 to $250), each city can be "Contact only (no online booking)". The customer's city is detected from the postal code (built-in map of 249 FSA prefixes, plus admin overrides like `L0R = Beamsville`).                                                                                                                                                                                                         |
| GTB Google Calendar  | Google Calendar sync settings, reCAPTCHA v3, Maps autocomplete key (blank). Says "Connected", but **only 9 of 270 bookings are synced (3%)**.                                                                                                                                                                                                                                                                                                              |
| GTB Leads            | **Abandoned-booking capture**: the contact is saved at step 1 of the booking form. Of the last 200 leads, 98 stopped at step 1 (contact), 27 at step 4 (time), 40 at step 6 (address), 35 completed (17.5%).                                                                                                                                                                                                                                               |

Only "Trailer 1" appears in the trailer pickers.

### Fixed rules in the current system

- **Packages:** 1.5 h $429 (Starter), 2 h $499 (Most Popular), 3 h $649 (Best Value), 4 h $749 (**Admin only**, not sold online).
- **Start times:** 8 fixed slots for all dates: 10:30, 11:00, 13:30, 14:00, 16:30, 17:00, 19:30, 20:00. Only the developer can change them. Admin can open one-off extra slots per date.
- **Payment:** "Deposit only" ($150 + 13% tax now; the rest of the price, the surcharge and their tax on event day) or "Full payment".
- **Add-ons** (stored per order): extra players, VR, VR extra, soccer dart, basketball ($149), driveway, second upgrade. Leads also show **free add-ons** ("Free: basketball", "Free: vr").
- **Tax:** WooCommerce tax is off. The Stripe Tax extension computes 13% HST.

## Coupons

One coupon exists: **`GZE50`, fixed cart discount $50, used 175 times, no usage limit, no expiry.**
With about 270 bookings, roughly 65% of customers use it. It works more like a standing discount
than a promotion.

## Orders

295 orders: Processing 266, Completed 1, Cancelled 19, Refunded 3, Failed 6. Past events stay
"Processing", so the order status does not track whether an event happened. Most recent orders
are $169.50, which is the $150 deposit plus tax.

## Problems found in the current system

1. **Tax is charged on the pre-coupon price.** Example: 2 h $499 with GZE50 gives a line of $449,
   plus a $50 surcharge, yet the total is $570.37 = $499 + 13% of $549. 13% of $499 would give
   $563.87. A second order matches the same pattern ($598 + $150 surcharge, total $851.74 = 13% of $798).
   So each coupon order seems to be **overcharged about $6.50 in tax**. Needs confirmation from
   the accountant or Stripe Tax settings, but the arithmetic is consistent.
2. **WooCommerce product prices are $100** for every package, while the real prices are $429 to
   $749. The GTB plugin overrides the price in the cart. If any path adds the product without the
   plugin's override (direct `add-to-cart` link, plugin update), it would sell at $100. Not tested,
   because testing would create a live order.
3. **Calendar sync is effectively broken** (3% synced), so Google Calendar can't be trusted as the
   schedule.
4. **Cities missing from the surcharge table get leads anyway:** for example Tottenham (6 leads) is
   not in the 67-city list. What the customer is charged then is unknown.
5. **Order status never reaches Completed**, so reports can't separate past events from upcoming ones.
6. **Manual blocks have no buffer** ("exact range, no auto-buffer"), so staff must remember the
   travel/setup gap themselves.
7. **Fixed slots can only be changed by a developer.**

## What the new system should take from this

| From the current site                                         | New system today                                | Action                                                                                                                                                                   |
| ------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Manual/phone booking with the same calendar                   | Missing                                         | Build: admin "New booking", same server checks as online (req. §8)                                                                                                       |
| Block a time range with reason                                | DB supports `blocked` reservations, no admin UI | Build the admin UI; add the resource buffer automatically                                                                                                                |
| Force-open a one-off slot                                     | Start time is free-form                         | Not needed if we keep free-form times within operating hours; decide                                                                                                     |
| Fixed start slots                                             | Free-form `<input type="time">`                 | Decide: admin-editable slot list per trailer, or operating hours                                                                                                         |
| Package prices edited in one place                            | Listings editor                                 | Done                                                                                                                                                                     |
| Flat city surcharge + postal code map + "contact only" cities | Per-km dispatch profiles                        | **Decide**: import the 67 city amounts as the trucks' flat-city override (allowed by the brief), or switch to per-km. Unknown cities must fall back to a rule, not to $0 |
| Deposit $150 / full payment choice                            | Deposit concept, no fixed amount                | Make the deposit amount configurable per listing                                                                                                                         |
| Paid and free add-ons                                         | Recommendations only                            | Make add-ons configurable, including "free with package"                                                                                                                 |
| Abandoned-booking leads                                       | Missing                                         | Consider: save contact + progress at step 1                                                                                                                              |
| `GZE50` used by most customers                                | No coupons                                      | Coupons must exist at launch and `GZE50` must keep working                                                                                                               |
| Tax on the pre-coupon price                                   | Server totals have no discount step yet         | Coupons subtract before tax (tax on the discounted amount); confirm with the client                                                                                      |
| Google Calendar sync                                          | Our own calendar is the source of truth         | Keep ours; sync is optional, one-way                                                                                                                                     |

## Gap found in the new system during this audit

The client-side estimate (`src/lib/pricing.ts`) shows a **10% bundle discount** on partner items
when a truck is in the cart, but the server totals (`totalsOf` in `src/server/booking.server.ts`)
apply no discount. A customer would see one price and be charged a higher one. Fix this together
with coupons, so both discounts run on the server.

## Customer checkout: live site vs new `/book`

Read from the live page's DOM and its `GTB` config object; no form was filled, because step 1
saves a lead.

Live flow, 7 steps: **Contact → Package → Date → Time → Add-ons → Address → Payment.**

| Topic        | Live site                                                                                                                                                                               | New `/book` today                                                               | Gap                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Contact      | Step 1 (first name, phone, city, email), honeypot + reCAPTCHA; saved as a lead                                                                                                          | Last step                                                                       | No lead capture, no bot protection                                                       |
| Packages     | Cards: Starter 1.5 h $429, Most Popular 2 h $499, Best Value 3 h $649 (+1 free upgrade), 4 h $749 admin only. Each card: label, hours, price, one-line description, "+ travel fee" note | "Duration" dropdown 2/3/4/5 h                                                   | **1.5 h missing**, no package cards/labels, no admin-only package                        |
| Free upgrade | 3 h includes 1 free (VR / Soccer Dart / Basketball, $149 value); 2nd upgrade $99                                                                                                        | None                                                                            | Missing                                                                                  |
| Add-ons      | Extra players (up to 32) $75, VR $150, extra VR headset $75, Soccer Dart $149, Basketball $149, Driveway Games $79; "No thanks" skip                                                    | Recommendations from catalogue                                                  | Missing as configured truck add-ons                                                      |
| Date         | Calendar, past dates off, "book 4–6 weeks ahead" hint                                                                                                                                   | Calendar, past dates off (fixed today)                                          | OK                                                                                       |
| Time         | 8 fixed slots, only free ones shown; "within 24 h, call us"; custom time = contact                                                                                                      | Free-form time input                                                            | Decide: slots vs operating hours                                                         |
| Address      | City/postal lookup → instant flat fee; full address autocomplete; "request a call about parking"                                                                                        | Address + city text, **distance slider the customer drags**, Maps on the server | Slider is confusing and lets the customer set their own estimate; no parking-call option |
| Far zones    | Zone 5 needs at least a 2 h package; cities can be "contact only"                                                                                                                       | No such rule                                                                    | Missing                                                                                  |
| Hold         | "Your slot is held for 10 minutes" shown                                                                                                                                                | 15-minute hold, not shown                                                       | Show the timer                                                                           |
| Payment      | Full payment or $150 deposit; summary split into "due now" and "due on event day"                                                                                                       | One total; team sends a payment link (Stripe not wired)                         | Missing deposit choice and split summary                                                 |
| Coupon       | `GZE50` $50 off, **full payment only**, shown on steps 2, 6 and 7, pre-applied                                                                                                          | None                                                                            | Missing                                                                                  |
| Buffer copy  | n/a                                                                                                                                                                                     | "We reserve a 1-hour setup buffer" hard-coded                                   | Should come from the resource setting                                                    |
| Min notice   | Within 24 h: call                                                                                                                                                                       | `min_notice_hours` default 48                                                   | Confirm 24 or 48                                                                         |
| Trust        | Rating, events hosted, testimonial, "No hidden fees"                                                                                                                                    | Partial                                                                         | Copy/content                                                                             |
