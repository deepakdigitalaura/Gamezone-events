# One checkout for every product: decisions so far (2026-10-29, evening)

Status: **brainstorming in progress, not yet implemented.** Continue in a new chat from here.
Demo is the morning of 2026-10-30.

## Why

The user's manager wants the checkout to be the same for every product. Today there are two:

- `/booking-gaming-trailer`: the 7-step wizard matching gamezoneevents.ca (trailer only). Built and deployed;
  see `2026-10-29-truck-checkout-v2-design.md`.
- `/book`: the old 3-step Lovable cart checkout ("Build Your Event"), used when the cart holds
  partner rentals. It still has a free-text time, a 2–5 h dropdown and a customer-dragged distance
  slider. The user mistook it for a revert of the 7-step UI.

## Decisions (user-approved)

1. **One checkout for all products**, in the 7-step style:
   Contact → Your party → Date → Time → Add-ons → Address → Review.
   Any product can be booked on its own. The gaming trailer is optional and can be added like any
   item. "Book a Gaming Trailer" pre-selects the trailer. Product-page "Book now" and the cart both
   land in this checkout.
2. **Time = one event time (option A).** One date, one start slot. Rentals get a rental length
   (hours or full day) that drives their price. A trailer runs from the start time for its package
   length; rentals are set up before and collected after.
3. **Import the 26 real Grand River products** from `material/selected_inventory.json`, with real
   names, photos, descriptions and per-length prices (2–16 h tiers + day rate, parsed from
   `raw_price_blocks`). Booking mode: request (`manual_confirmation`). Hide (status `unavailable`,
   don't delete) the Lovable placeholder partner listings and their fake vendors (BounceHouse GTA,
   Sweet Treats Carts, SnapBox Booths, Peak Tent & Event).

## Facts found

- GRI prices are length-tiered, e.g. Purple Castle Combo: $425 up to 4 h, then +$50/h, day $1,425.
  Big Jenga: $65 flat across 2–16 h. "per hour" in the source is the minimum, not an hourly rate.
- **`dispatch_address` and `quantity` are empty for all 26 records.** The GRI base address is
  unknown. Proposed placeholder "Cambridge, ON", labelled pending in Admin → Delivery. This needs the
  user's OK. Quantity defaults to 1 per item.
- Server gaps to close in this work: the 10% partner discount with a truck is shown on screen but
  never applied on the server; partner items have no dispatch base, so the server prices their
  delivery at $0.

## Still to decide (ask one at a time)

- Rental length choices offered (e.g. 4, 5, 6, 8 h, full day?) and the default.
- Mixed cart with a trailer and partner items: keep both modes (book the trailer now and request the
  rest, or request everything together) or pick one.
- Cambridge placeholder for the GRI base (above).
- What happens to `/book`: redirect it to the unified checkout.

## Local dev note

Port 8080 was running `vite dev` without `NODE_OPTIONS=--experimental-websocket`, so every page
returned 500 (Neon driver, Node 20.18). Restart with the flag.
