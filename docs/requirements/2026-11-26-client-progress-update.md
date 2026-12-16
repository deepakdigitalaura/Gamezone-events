# Game Zone Events — V1 Progress Update

**Date:** 26 November 2026
**Test site:** https://gamezone-events-phi.vercel.app
**Governing document:** *GameZone Website Updates v.1* (25 Nov 2026)

---

## 1. In short

All five conflicts we raised against your V1 master are now resolved and live on the
test site. Your full booking history from the old WordPress site has been imported and
checked. Customers can now book a trailer and pay at the end of the booking, with staff
approval before anything is confirmed.

**One thing still blocks launch: we have no email/SMS sender.** Everything else is either
done or waiting on information from you.

---

## 2. Done and live on the test site

**Pricing — new rate ladder applied**
90 min $499 · 2 h $575 · 3 h $699 (was $429 / $499 / $649). New bookings use the new
rates; bookings already taken keep the price they were quoted, exactly as you asked.
No 4-hour rate is published to customers — that package is staff-only and we confirmed
it cannot be reached from anywhere on the public site.

**Travel fee — $50 minimum enforced**
Previously a nearby address could show $0 travel. It now never falls below $50, inside
or outside the 25 km included radius. Beyond the radius it is $2.50 per one-way km, as
your document specifies. Both figures are editable in the admin panel.

Your two worked examples in the master now reproduce to the cent on the live site:
$499 + $50 + HST = **$620.37**, and $575 + $50 + HST = **$706.25**.

**Payment, then your approval, then confirmation**
The customer pays at the end of the booking — $150 deposit, or pay in full and take $50
off (the GZE50 offer). Payment sends them a **receipt** only. The booking then waits in
an approval queue in the admin panel; a staff member presses *Approve & confirm*, and
only then does the customer get the **confirmation**. Two separate messages, as your
document requires.

**Capacity figures corrected**
Customer-facing copy now says 24 players (24 ft / 6 TVs) instead of the old "up to 28".
The XL figure of 30 goes in once we have the XL trailer's specs — see §4.

**Booking gaps**
We re-tested the scheduling engine against your "one shared 60-minute buffer" rule. The
engine was already correct — one 60-minute gap, before and after each event. Only the
wording on the site was wrong (it read as two hours blocked) and has been reworded.

**Address is now asked before date and time**
Previously a customer could pick a time slot that our trailer physically could not reach
in time from its previous event, and only found out at the final step. The address is now
collected earlier, so unreachable slots simply don't appear as available.

**Old site's history imported**
283 customers, 298 bookings, 1,874 enquiries, with every payment amount matching the old
records. The admin dashboard reads 281 payments totalling $127,649.72 and 20 upcoming
confirmed bookings. The December calendar was checked booking by booking — the back-to-back
events on 12 December sit on alternating trailers, so nothing is double-booked. The
calendar can be trusted as a day-to-day dispatch view.

We also removed 14 leftover test bookings so your dashboard numbers are clean.

---

## 3. The one blocker: email and SMS

The site currently writes every message it needs to send into a queue, and nothing leaves
the building — because no email or SMS provider has been chosen or paid for yet.

That queue includes the payment receipt, the booking confirmation, and all the reminder
and follow-up workflows in your document. **Until a sender is connected, customers who
book will not hear anything automatically.** Staff can see and act on everything inside
the admin panel in the meantime, but that is manual.

**What we need from you:** approval to connect an email sender (and an SMS sender if you
want text reminders). This is the single item standing between the current test site and
a real launch.

---

## 4. Waiting on information from you

| # | What we need | What it unblocks |
|---|---|---|
| 1 | **XL trailer:** photos, measured dimensions, access/clearance specs | The XL unit currently exists as a copy of Trailer 1. It cannot go live honestly until it has its own specs, photos and the 30-player figure. |
| 2 | **Five paid bookings named "test test"** (1 Dec 2025 $592.12, 9 Dec 2025 $225, 14 Dec 2025 $535.62, 16 May 2026 $1,038.47, 25 Jan 2030 $931.12) | These came in from the old site, fully paid. They may be real customers a staff member entered badly. We have left them alone. Tell us whether to keep, rename or remove them. The 2030 date is a typo either way. |
| 3 | **Travel city table and billing origin** — which address we measure from | Lets us pre-set flat city amounts instead of measuring every address. |
| 4 | **Customer terms text** | Stripe is in sandbox (test) mode. Your own document ties going live to the terms being final. Once we have the text, we switch to real keys and the site can take real money. |
| 5 | **$900 vs $1,000 threshold** for the manual-review rule | Minor, one number. |
| 6 | **Whether the holiday store (/shop) stays live** at launch | Affects what the navigation shows on day one. |

---

## 5. Action for launch day — please note

**The old site's booking form must be switched off or redirected before the new site goes
live.** If both are accepting bookings at once, two customers can take the same trailer on
the same day and neither system will know. We can help with the redirect, but somebody with
access to the old WordPress site needs to action it.

---

## 6. What happens next, in order

1. You approve an email/SMS sender → we connect it and test a real receipt and confirmation end to end.
2. You send the customer terms text → we switch Stripe from test to live.
3. You send the XL trailer photos and specs → the second trailer goes live with its own 30-player capacity.
4. Final walkthrough of a real booking, start to finish, with you watching.
5. Old booking form disabled, new site pointed at the live domain.

Steps 1 and 2 are both waiting on you and are the only things that still need to happen
before the site can take a real, paid, confirmed booking.
