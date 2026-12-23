// One checkout for every product. Gaming trailer: the live WordPress flow (7 steps, fixed slots, add-on bundles and
// upgrades, deposit or full, coupon, 10-minute hold), priced only on the server.
// `?staff=1` = staff mode (admin-only package, custom start time, no notice); the server checks
// the staff session itself. `?coupon=CODE` pre-fills the coupon box.
// `?product=<listing id>` books any other product the same way: Length instead of Package,
// 30-minute start times inside its hours, no trailer add-ons step.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { Check, Clock, Gift, Lock, Phone, Star } from "lucide-react";
import { AddressInput } from "@/components/site/AddressInput";
import { dollars, PKG_COPY } from "@/components/site/iz";
import { meta } from "@/components/site/PageHero";
import { money } from "@/lib/pricing";
import {
  addonCharges,
  moneyTotals,
  CHECKOUT_DEFAULTS,
  dateClosed,
  type AddonRules,
  type CheckoutOptions,
} from "@/lib/truck-pricing";
import { getDeliveryQuote } from "@/lib/booking.functions";
import { slotLabel } from "@/lib/truck-slots";
import { clearErrors, showErrors } from "@/lib/form-errors";
import {
  cancelTruckHold,
  confirmTruckHold,
  getAddonsTaken,
  getTruckCatalog,
  getTruckSlots,
  holdTruck,
  retermsTruckHold,
  saveTruckLead,
  updateTruckLead,
  type TruckHold,
} from "@/lib/truck.functions";
import { torontoParts, torontoTime } from "@/lib/utils";

// `?hours=3&items=a,b` pre-picks that-length package and partner rentals (Party Packages links here);
// `?date=YYYY-MM-DD&city=…` carries the homepage availability form forward.
type Search = {
  staff?: boolean;
  coupon?: string;
  hours?: number;
  items?: string;
  product?: string;
  date?: string;
  city?: string;
  occasion?: string;
};

export const Route = createFileRoute("/booking-gaming-trailer")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(String(s["staff"]) === "1" || s["staff"] === true ? { staff: true } : {}),
    ...(typeof s["coupon"] === "string" && s["coupon"] ? { coupon: s["coupon"] } : {}),
    ...(Number(s["hours"]) > 0 ? { hours: Number(s["hours"]) } : {}),
    ...(typeof s["items"] === "string" && s["items"] ? { items: s["items"] } : {}),
    ...(typeof s["product"] === "string" && s["product"] ? { product: s["product"] } : {}),
    ...(typeof s["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["date"])
      ? { date: s["date"] }
      : {}),
    ...(typeof s["city"] === "string" && s["city"].trim()
      ? { city: s["city"].trim().slice(0, 80) }
      : {}),
    ...(typeof s["occasion"] === "string" && s["occasion"]
      ? { occasion: s["occasion"].slice(0, 40) }
      : {}),
  }),
  head: () =>
    meta(
      "Book a Gaming Trailer",
      "Pick your package, date and time, add VR or inflatables, and see your exact price before you book.",
    ),
  component: TruckCheckout,
});

// Ismail's v2.8.1 order: contact + event + time first, then extras, venue, review.
const STEPS = ["Event", "Add-ons", "More Rentals", "Venue", "Review"];

type Catalog = Extract<Awaited<ReturnType<typeof getTruckCatalog>>, { ok: true }>;
type Pkg = Catalog["packages"][number];
type Slot = Extract<Awaited<ReturnType<typeof getTruckSlots>>, { ok: true }>["slots"][number];

const EVENT_STEP = 0;
/** Extra-time add-ons start from the 3-hour package (owner rule, Dec 14 2026). */
const EXTRA_TIME_FROM_MINUTES = 180;
/** Travel shown in the estimate when the address can't be priced (his fallback). */
const TRAVEL_FALLBACK = 75;
const ADDON_STEP = 1;
const PARTNER_STEP = 2;
const VENUE_STEP = 3;
const REVIEW_STEP = 4;
/** "Need more time?": the 3-hour package plus up to this many extra hours (his max 8 h). */
const MAX_EXTRA_HOURS = 5;
/** His event types: value saved on the lead, label shown. */
const EVENT_TYPES = [
  ["Birthday", "Private party"],
  ["Family celebration", "Family celebration"],
  ["Graduation", "Graduation"],
  ["Corporate event", "Corporate"],
  ["School event", "School"],
  ["Summer camp", "Camp"],
] as const;
const GROUP_TYPES: string[] = ["Corporate event", "School event", "Summer camp"];
/** Lengths offered for a product that has none of its own (hours). */
const PRODUCT_HOURS = [2, 3, 4, 5, 6, 8];
const network = { ok: false as const, error: "Network problem. Please try again." };
const fmtDate = (d: string) => format(parseISO(d), "EEEE, MMMM d, yyyy");
const hours = (m: number) =>
  m % 60
    ? `${Math.floor(m / 60) ? `${Math.floor(m / 60)} hr ` : ""}${m % 60} min`
    : `${m / 60} ${m === 60 ? "hour" : "hours"}`;

function TruckCheckout() {
  const {
    staff = false,
    coupon: couponParam,
    hours: hoursParam,
    items,
    product: productId,
    date: dateParam,
    city: cityParam,
    occasion: occasionParam,
  } = Route.useSearch();
  const navigate = useNavigate();
  const [cat, setCat] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState("");
  const [step, setStep] = useState(0);
  const [sumOpen, setSumOpen] = useState(false);
  const [err, setErr] = useState("");

  const [contact, setContact] = useState({
    name: "",
    phone: "",
    email: "",
    city: cityParam ?? "",
    hp: "",
  });
  const [partnerItems, setPartnerItems] = useState<string[]>([]);
  /** Quote-only items the customer is interested in: saved on the lead, never priced or booked. */
  const [quoteItems, setQuoteItems] = useState<string[]>([]);
  const [leadId, setLeadId] = useState<string>();
  // The lead is saved on the step right before Review, so the next step change runs in the
  // same render as setLeadId — read the id from a ref so that step is still recorded.
  const leadRef = useRef<string | undefined>(undefined);
  const [pkgId, setPkgId] = useState("");
  const [date, setDate] = useState(dateParam ?? "");
  const [time, setTime] = useState("");
  const [addons, setAddons] = useState<string[]>([]);
  const [upgrades, setUpgrades] = useState<string[]>([]);
  const [removedNote, setRemovedNote] = useState("");
  const [place, setPlace] = useState({ address: "", city: cityParam ?? "", notes: "" });
  const [event, setEvent] = useState({
    type: EVENT_TYPES.some(([v]) => v === occasionParam) ? occasionParam! : "Birthday",
    attendees: "",
    players: "",
    ages: "",
  });
  const [venue, setVenue] = useState({
    postal: "",
    unit: "",
    parking: "",
    generator: "",
    games: "",
    onsite: "",
  });
  /** Extra gaming hours on the 3-hour package ("Need more time?"). */
  const [extraHours, setExtraHours] = useState(0);
  /** Step 1 shows start times once its contact/event part is saved. */
  const [timesShown, setTimesShown] = useState(false);
  /** The live review hold, so "Back" can release it. */
  const holdRef = useRef<string | undefined>(undefined);
  /** The review step's server-priced hold; the side summary shows it as the final total. */
  const [held, setHeld] = useState<TruckHold | null>(null);
  const [consent, setConsent] = useState({ marketing: false, media: false });

  useEffect(() => {
    getTruckCatalog({ data: { staff } })
      .catch(() => network)
      .then((r) => {
        if (!r.ok) return setLoadError(r.error);
        setCat(r);
        // Only ids that are actually bookable right now; anything unknown is ignored.
        // Longer than the 3-hour package (home "More time (4+ hours)") = 3 h + extra hours, his way.
        const extra = Math.min(
          MAX_EXTRA_HOURS,
          Math.max(0, Math.round((hoursParam ?? 0) - EXTRA_TIME_FROM_MINUTES / 60)),
        );
        const p =
          r.packages.find(
            (p) => p.minutes === (extra ? EXTRA_TIME_FROM_MINUTES : (hoursParam ?? 0) * 60),
          ) ?? r.packages.find((p) => PKG_COPY[p.minutes]?.rec);
        if (p) setPkgId(p.id);
        if (extra && p?.minutes === EXTRA_TIME_FROM_MINUTES) setExtraHours(extra);
        const ok = new Set((r.partnerListings ?? []).map((l) => l.id));
        setPartnerItems((items ?? "").split(",").filter((id) => ok.has(id)));
      });
  }, [staff, hoursParam, items]);

  // Product mode: the "packages" are the product's lengths; its listing id is what's booked.
  const product = productId ? cat?.partnerListings?.find((l) => l.id === productId) : undefined;
  const lengths: Pkg[] = product
    ? (product.durations.length ? product.durations : PRODUCT_HOURS.map((h) => h * 60)).map(
        (m) => ({
          id: `len-${m}`,
          name: product.name,
          label: "",
          blurb: "",
          perks: [],
          minutes: m,
          price: 0,
          minNoticeHours: product.minNoticeHours,
        }),
      )
    : [];
  const pkg = (product ? lengths : cat?.packages)?.find((p) => p.id === pkgId);
  const bookedId = product ? product.id : pkg?.id;
  const rules = cat?.settings.addons;
  const prices = useMemo(
    () => Object.fromEntries((cat?.addons ?? []).map((a) => [a.id, a.price])),
    [cat],
  );
  const isUpgradePkg = !!pkg && !!rules && pkg.minutes / 60 === rules.upgradeHours;
  const preview = useMemo(() => {
    if (!pkg || !rules) return null;
    try {
      return addonCharges(pkg.minutes / 60, { addons, upgrades }, prices, rules);
    } catch {
      return null;
    }
  }, [pkg, rules, addons, upgrades, prices]);
  const hourAddon = cat?.addons.find((a) => a.extraMinutes > 0);
  const extraMinutes =
    addons.reduce((s, id) => s + (cat?.addons.find((a) => a.id === id)?.extraMinutes ?? 0), 0) +
    extraHours * (hourAddon?.extraMinutes ?? 0);

  // Changing package keeps the add-ons that still fit and says which were dropped.
  const pickPackage = (p: Pkg) => {
    if (!rules) return;
    setPkgId(p.id);
    const toUpgrades = p.minutes / 60 === rules.upgradeHours;
    const all = [...upgrades, ...addons];
    const upKeys = all.filter((k) => rules.upgradeKeys.includes(k));
    const others = all.filter((k) => !rules.upgradeKeys.includes(k));
    if (toUpgrades) {
      const kept = upKeys.slice(0, rules.upgradePrices.length);
      const dropped = upKeys.slice(rules.upgradePrices.length);
      setUpgrades(kept);
      setAddons(others);
      setRemovedNote(
        dropped.length ? `Removed (only ${kept.length} upgrades fit): ${names(dropped)}` : "",
      );
    } else {
      setUpgrades([]);
      setAddons([...others, ...upKeys]);
      setRemovedNote("");
    }
  };
  const names = (ids: string[]) =>
    ids.map((id) => cat?.addons.find((a) => a.id === id)?.name ?? id).join(", ");

  const track = (s: string, id = leadRef.current ?? leadId) => {
    if (id)
      void updateTruckLead({
        data: {
          id,
          step: s,
          data: {
            pkgId,
            date,
            time,
            addons,
            upgrades,
            quoteItems: quoteItems.map(
              (id) => cat?.quoteListings?.find((q) => q.id === id)?.name ?? id,
            ),
            city: place.city || contact.city,
            address: place.address,
            notes: place.notes,
            eventType: event.type,
            attendees: event.attendees,
            players: event.players,
            ages: event.ages,
            extraHours,
            ...venue,
            ...consent,
          },
        },
      }).catch(() => undefined);
  };

  const opts = cat?.settings.checkout ?? CHECKOUT_DEFAULTS;
  const phone = opts.phone;
  // Trailers: extra rentals live in the extras step's "Want more attractions?" fold-out (Ismail).
  const hidden = product
    ? [ADDON_STEP, ...(opts.partnerStep ? [] : [PARTNER_STEP])]
    : [PARTNER_STEP];
  const go = (n: number) => {
    while (hidden.includes(n)) n += step < n ? 1 : -1;
    setErr("");
    clearErrors(document.querySelector(".bk-main"));
    setStep(n);
    track(STEPS[n]!.toLowerCase());
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const next = async () => {
    setErr("");
    // Ismail's validate(): every bad field at once, in the red summary + under each field.
    const scope = document.querySelector<HTMLElement>(".bk-main");
    const check = (list: [string, string, boolean][]) =>
      showErrors(
        scope,
        list.filter((c) => !c[2]).map(([id, m]) => [id, m]),
      );
    if (step === EVENT_STEP) {
      const closed = !staff && date ? dateClosed(opts, date, torontoParts(new Date()).date) : "";
      const email = contact.email.trim();
      if (
        !check([
          ["bName", "Enter your full name.", !!contact.name.trim()],
          [
            "bEmail",
            email ? "Enter a valid email address." : "Enter your email.",
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
          ],
          [
            "bPhone",
            "Enter a 10-digit phone number.",
            staff || contact.phone.replace(/\D/g, "").length >= 10,
          ],
          [
            "bDate",
            closed ? `${closed}. Choose another date.` : "Choose your event date.",
            !!date && !closed,
          ],
          ["bCity", "Enter your city or postal code.", !!contact.city.trim()],
          ["bDurs", "Choose your gaming time.", !!pkg],
        ])
      )
        return;
      if (!staff && !leadId) {
        const r = await saveTruckLead({ data: contact }).catch(() => network);
        // Carry the event and items already picked onto the new lead.
        if (r.ok) {
          leadRef.current = r.id;
          setLeadId(r.id);
        }
        // A lead that fails to save never stops the booking.
      }
      if (!timesShown) {
        setTimesShown(true);
        track("event");
        return;
      }
      if (!check([["bTimes", "Choose a start time.", !!time]])) return;
      if (!place.city) setPlace((p) => ({ ...p, city: contact.city.trim() }));
    }
    if (step === ADDON_STEP && !preview) return setErr("Please check your add-ons.");
    if (step === VENUE_STEP) {
      const pc = venue.postal.toUpperCase().replace(/\s+/g, "");
      if (
        !check([
          ["bAddr", "Enter the street address.", place.address.trim().length > 4],
          ["bCity2", "Enter the city.", !!place.city.trim()],
          [
            "bPostal",
            "Enter a valid postal code, e.g. L5B 1M2.",
            /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/.test(pc),
          ],
          ["b-parking", "Tell us about parking.", !!venue.parking],
          ["b-generator", "Tell us about generator restrictions.", !!venue.generator],
        ])
      )
        return;
    }
    // More Rentals has no required fields — skipping it is fine.
    if (step < REVIEW_STEP) go(step + 1);
  };

  if (loadError)
    return (
      <Shell>
        <div className="bk-pane" style={{ textAlign: "center" }}>
          <p className="font-semibold">{loadError}</p>
          <p className="mt-2 text-muted-foreground">
            You can always book by phone at {phone}.
            {staff && (
              <>
                {" "}
                <Link to="/admin" className="text-primary underline">
                  Sign in to admin
                </Link>
              </>
            )}
          </p>
        </div>
      </Shell>
    );
  if (!cat || !rules)
    return (
      <Shell>
        <p className="py-20 text-center text-muted-foreground">Loading…</p>
      </Shell>
    );
  if (productId && !product)
    return (
      <Shell>
        <div className="bk-pane" style={{ textAlign: "center" }}>
          <p className="font-semibold">That product can&apos;t be booked online right now.</p>
          <p className="mt-2 text-muted-foreground">Call us at {phone} and we&apos;ll help.</p>
        </div>
      </Shell>
    );

  const review = step === REVIEW_STEP;
  return (
    <Shell staff={staff} {...(product && { title: `Book the ${product.name}` })}>
      <Progress
        step={step}
        hide={hidden}
        go={(i) => i < step && (review ? leaveReview(i) : go(i))}
      />
      <div className="bk-layout">
        <div className={`bk-main${step === EVENT_STEP || step === ADDON_STEP ? " bk-pane" : ""}`}>
          {step === EVENT_STEP && (
            <EventStep
              contact={contact}
              setContact={setContact}
              event={event}
              setEvent={setEvent}
              date={date}
              setDate={(d) => {
                setDate(d);
                setTime("");
              }}
              minDate={
                torontoParts(
                  new Date(
                    Date.now() +
                      (staff ? 0 : ((pkg ?? cat.packages[0])?.minNoticeHours ?? 0)) * 3_600_000,
                  ),
                ).date
              }
              isClosed={(d) => !staff && !!dateClosed(opts, d, torontoParts(new Date()).date)}
              packages={product ? lengths : cat.packages}
              product={!!product}
              picked={pkgId}
              pick={(p) => {
                setExtraHours(0);
                if (product) setPkgId(p.id);
                else pickPackage(p);
              }}
              extraHours={extraHours}
              setExtraHours={(n) => {
                const three = cat.packages.find((p) => p.minutes === EXTRA_TIME_FROM_MINUTES);
                if (n && three && three.id !== pkgId) pickPackage(three);
                setExtraHours(n);
              }}
              threePrice={cat.packages.find((p) => p.minutes === EXTRA_TIME_FROM_MINUTES)?.price}
              hourPrice={hourAddon?.price}
            />
          )}
          {step === EVENT_STEP && timesShown && pkg && date && (
            <TimeStep
              pkg={pkg}
              listingId={bookedId!}
              minutes={pkg.minutes + extraMinutes}
              date={date}
              staff={staff}
              time={time}
              setTime={setTime}
              popular={product ? null : cat.settings.popularSlot}
              phone={phone}
              address={contact.city}
            />
          )}
          {step === ADDON_STEP && pkg && (
            <AddonStep
              catalog={cat}
              rules={rules}
              upgradeMode={isUpgradePkg}
              date={date}
              time={time}
              minutes={pkg.minutes + extraMinutes}
              addons={addons}
              setAddons={setAddons}
              upgrades={upgrades}
              setUpgrades={setUpgrades}
              preview={preview}
              removedNote={removedNote}
            />
          )}
          {step === ADDON_STEP &&
            ((cat.quoteListings ?? []).length > 0 || (cat.partnerListings ?? []).length > 0) && (
              <details className="more-attr" open={quoteItems.length + partnerItems.length > 0}>
                <summary>Want more attractions?</summary>
                <p className="muted">
                  {(cat.partnerListings ?? []).length > 0
                    ? "Items with a price are added to your booking. Anything else goes on a separate quote; it isn’t charged or reserved today."
                    : "Tick anything you’re interested in. We’ll add it to a separate quote; it isn’t charged or reserved today."}
                </p>
                <div className="chips">
                  {(cat.partnerListings ?? []).map((l) => (
                    <label key={l.id} className="chip">
                      <input
                        type="checkbox"
                        checked={partnerItems.includes(l.id)}
                        onChange={() =>
                          setPartnerItems((prev) =>
                            prev.includes(l.id) ? prev.filter((x) => x !== l.id) : [...prev, l.id],
                          )
                        }
                      />{" "}
                      {l.name} (+{dollars(l.price)})
                    </label>
                  ))}
                  {(cat.quoteListings ?? []).map((l) => (
                    <label key={l.id} className="chip">
                      <input
                        type="checkbox"
                        checked={quoteItems.includes(l.id)}
                        onChange={() =>
                          setQuoteItems((prev) =>
                            prev.includes(l.id) ? prev.filter((x) => x !== l.id) : [...prev, l.id],
                          )
                        }
                      />{" "}
                      {l.name}
                    </label>
                  ))}
                </div>
              </details>
            )}
          {step === PARTNER_STEP && (
            <PartnerStep
              listings={(cat.partnerListings ?? []).filter((l) => l.id !== product?.id)}
              intro={opts.partnerIntro}
              picked={partnerItems}
              toggle={(id) =>
                setPartnerItems((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                )
              }
              quotes={(cat.quoteListings ?? []).filter((l) => l.id !== product?.id)}
              quotesPicked={quoteItems}
              toggleQuote={(id) =>
                setQuoteItems((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                )
              }
            />
          )}
          {step === VENUE_STEP && (
            <VenueStep place={place} setPlace={setPlace} venue={venue} setVenue={setVenue} />
          )}
          {review && pkg && (
            <ReviewStep
              key={`${pkgId}|${date}|${time}|${addons.join()}|${upgrades.join()}|${partnerItems.join()}|${place.address}`}
              catalog={cat}
              opts={opts}
              staff={staff}
              deposit={
                product
                  ? (product.deposit ?? 0) +
                    partnerItems.reduce(
                      (s, id) => s + (cat.partnerListings?.find((l) => l.id === id)?.deposit ?? 0),
                      0,
                    )
                  : opts.depositEnabled
                    ? cat.settings.deposit
                    : 0
              }
              // Products: `deposit` above is a flat dollar amount. Trailers: it's a fraction of
              // the total (e.g. 0.5 = 50%), per the client's Dec 14 instruction.
              depositIsPercent={!product}
              request={{
                customer: {
                  name: contact.name.trim(),
                  email: contact.email.trim(),
                  ...(contact.phone.trim() && { phone: contact.phone.trim() }),
                },
                start: torontoTime(date, time).toISOString(),
                end: new Date(
                  torontoTime(date, time).getTime() + (pkg.minutes + extraMinutes) * 60_000,
                ).toISOString(),
                address: place.address.trim(),
                city: place.city.trim(),
                ...(venueNotes(place.notes, venue, event) && {
                  accessNotes: venueNotes(place.notes, venue, event),
                }),
                // Every product is confirmed automatically now, so one booking holds them all.
                lines: [
                  ...[bookedId!, ...addons, ...partnerItems].map((listingId) => ({
                    listingId,
                    qty: 1,
                  })),
                  ...(extraHours && hourAddon
                    ? [{ listingId: hourAddon.id, qty: extraHours }]
                    : []),
                ],
                upgrades,
              }}
              initialCoupon={couponParam ?? ""}
              holdRef={holdRef}
              onBooked={(h) => {
                sessionStorage.setItem(
                  "gze-last-booking",
                  JSON.stringify({
                    bookings: [
                      {
                        id: h.id,
                        status: h.status,
                        subtotal: h.subtotal,
                        delivery: h.delivery,
                        tax: h.tax,
                        total: h.total,
                        holdExpiresAt: h.holdExpiresAt,
                        items: h.lines.map((l) => ({
                          listingId: l.listingId,
                          approval: l.approval,
                        })),
                      },
                    ],
                    lines: h.lines.map((l) => ({
                      id: l.listingId,
                      name: nameOf(cat, l.listingId),
                      own: true,
                    })),
                    mode: "together",
                    event: { date, startTime: slotLabel(time), city: place.city },
                    name: contact.name,
                    email: contact.email,
                    payPending: !!h.payUrl,
                  }),
                );
                // Master p11/p16: pay at the end of the booking. Saved first, so a cancelled
                // Checkout still leaves the customer a confirmation to come back to.
                if (h.payUrl) window.location.href = h.payUrl;
                else void navigate({ to: "/confirmation" });
              }}
              leadId={leadId}
              rows={reviewRows()}
              edit={(n) => leaveReview(n)}
              onBack={() => leaveReview(VENUE_STEP)}
              onHold={setHeld}
              consent={consent}
              setConsent={setConsent}
              beforeBook={() => track("review")}
            />
          )}

          {err && (
            <div className="err-summary" role="alert">
              <p>
                <b>{err}</b>
              </p>
            </div>
          )}
          {!review && (
            <div className="bk-nav">
              {step > 0 && (
                <button onClick={() => go(step - 1)} className="btn btn-ghost">
                  Back
                </button>
              )}
              <button onClick={next} className="btn btn-lime">
                {step === EVENT_STEP
                  ? timesShown
                    ? "Continue to Extras"
                    : "See Available Times"
                  : step === VENUE_STEP
                    ? "Review Booking"
                    : step === PARTNER_STEP || hidden.includes(PARTNER_STEP)
                      ? "Continue to Venue Details"
                      : "Continue"}
              </button>
            </div>
          )}
          {step === ADDON_STEP && !addons.length && !upgrades.length && (
            <p className="skip-row">
              <button
                type="button"
                className="btn-link"
                onClick={() => go(hidden.includes(PARTNER_STEP) ? VENUE_STEP : PARTNER_STEP)}
              >
                Skip extras for now
              </button>
            </p>
          )}
          {step === EVENT_STEP && !timesShown && (
            <p className="fine">
              This saves your contact and event details so we can help with your booking. Nothing is
              charged.
            </p>
          )}
        </div>
        <Summary
          open={sumOpen}
          setOpen={setSumOpen}
          final={review}
          pkg={pkg}
          date={date}
          time={time}
          catalog={cat}
          city={place.city || contact.city}
          listingId={bookedId}
          extraHours={extraHours}
          hourAddon={hourAddon}
          charges={preview}
          bundles={rules?.bundles ?? []}
          partnerItems={partnerItems}
          taxRate={opts.taxRate}
          taxLabel={opts.taxLabel}
          deposit={!product && opts.depositEnabled ? cat.settings.deposit : 0}
          held={review ? held : null}
        />
      </div>
    </Shell>
  );

  /** Ismail's renderReview rows: [label, value, step its Edit goes back to]. */
  function reviewRows(): [string, React.ReactNode, number][] {
    const yn = (x: string) => (x === "unsure" ? "not sure" : x);
    const extras = [...addons, ...upgrades, ...partnerItems].map((id) => nameOf(cat!, id));
    if (extraHours && hourAddon) extras.push(`${hourAddon.name} × ${extraHours}`);
    return [
      [
        "Event",
        <>
          {event.type || "Private party"} · {fmtDate(date)}
          <br />
          {timeText(time)} · {hoursText(pkg!.minutes + extraMinutes)}
        </>,
        EVENT_STEP,
      ],
      [
        "Trailer",
        [
          "Any suitable trailer",
          event.players && `${event.players} players at once`,
          event.attendees && `${event.attendees} guests`,
        ]
          .filter(Boolean)
          .join(" · "),
        EVENT_STEP,
      ],
      [
        "Extras",
        extras.length ? extras.map((x, i) => (i ? [<br key={i} />, x] : x)) : "Gaming only",
        ADDON_STEP,
      ],
      [
        "Location",
        <>
          {place.address}
          {venue.unit && `, ${venue.unit}`}
          <br />
          {place.city} {venue.postal.toUpperCase()}
        </>,
        VENUE_STEP,
      ],
      [
        "Site",
        `Parking: ${yn(venue.parking)} · Generator restrictions: ${yn(venue.generator)}`,
        VENUE_STEP,
      ],
      [
        "Contact",
        <>
          {contact.name}
          <br />
          {contact.email} · {contact.phone}
        </>,
        EVENT_STEP,
      ],
    ];
  }

  /** Leaving review frees the held trailer at once instead of in 10 minutes. */
  function leaveReview(to: number) {
    setHeld(null);
    const id = holdRef.current;
    holdRef.current = undefined;
    if (id) void cancelTruckHold({ data: { bookingId: id } }).catch(() => undefined);
    go(to);
  }
}

const nameOf = (cat: Catalog, id: string) =>
  cat.packages.find((p) => p.id === id)?.name ??
  cat.addons.find((a) => a.id === id)?.name ??
  cat.partnerListings?.find((l) => l.id === id)?.name ??
  id;

function Shell({
  children,
  staff,
  title = "Book a gaming trailer",
}: {
  children: React.ReactNode;
  staff?: boolean;
  title?: string;
}) {
  return (
    <div className="wrap bk" style={{ paddingBottom: 120 }}>
      <h1 className="bk-title">{title}</h1>
      {staff && (
        <p className="woocommerce-info">
          Staff booking: all packages, any start time, no minimum notice. Availability is still
          checked.
        </p>
      )}
      {children}
    </div>
  );
}

/** Ismail's 4-step bar; our 8 steps are grouped under it. */
const GROUPS = [
  ["Event & Contact", [EVENT_STEP]],
  ["Optional Extras", [ADDON_STEP, PARTNER_STEP]],
  ["Venue Details", [VENUE_STEP]],
  ["Review & Payment", [REVIEW_STEP]],
] as const;

function Progress({ step, hide, go }: { step: number; hide: number[]; go: (i: number) => void }) {
  const shown = GROUPS.map(
    ([label, steps]) => [label, steps.filter((i) => !hide.includes(i))] as const,
  ).filter(([, steps]) => steps.length);
  return (
    <ol className="bk-steps" aria-label="Booking progress">
      {shown.map(([label, steps], n) => {
        const first = steps[0]!;
        const on = (steps as readonly number[]).includes(step);
        const done = !on && first < step;
        return (
          <li
            key={label}
            aria-current={on ? "step" : undefined}
            className={done ? "done" : undefined}
            onClick={() => done && go(first)}
            onKeyDown={(e) => done && e.key === "Enter" && go(first)}
            role={done ? "button" : undefined}
            tabIndex={done ? 0 : undefined}
            style={done ? { cursor: "pointer" } : undefined}
          >
            <span>{n + 1}</span> {label}
          </li>
        );
      })}
    </ol>
  );
}

function Field({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={`gzfield${wide ? " full" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

type Contact = { name: string; phone: string; email: string; city: string; hp: string };
type GuestInfo = { type: string; attendees: string; players: string; ages: string };
type Venue = {
  postal: string;
  unit: string;
  parking: string;
  generator: string;
  games: string;
  onsite: string;
};
type Place = { address: string; city: string; notes: string };

/** Ismail's step 1: your details, your event, gaming time, guest details. */
function EventStep(p: {
  contact: Contact;
  setContact: (c: Contact) => void;
  event: GuestInfo;
  setEvent: (e: GuestInfo) => void;
  date: string;
  setDate: (d: string) => void;
  minDate: string;
  isClosed: (d: string) => boolean;
  packages: Pkg[];
  /** Product mode: the "packages" are the product's lengths. */
  product: boolean;
  picked: string;
  pick: (p: Pkg) => void;
  extraHours: number;
  setExtraHours: (n: number) => void;
  threePrice: number | undefined;
  hourPrice: number | undefined;
}) {
  const c = (k: keyof Contact) => ({
    value: p.contact[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      p.setContact({ ...p.contact, [k]: e.target.value }),
  });
  const g = (k: keyof GuestInfo) => ({
    value: p.event[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      p.setEvent({ ...p.event, [k]: e.target.value }),
  });
  const more =
    !p.product && p.threePrice != null && p.hourPrice
      ? Array.from({ length: MAX_EXTRA_HOURS }, (_, i) => i + 1)
      : [];
  const [moreOpen, setMoreOpen] = useState(p.extraHours > 0);
  return (
    <>
      <h2 id="h1s">Event &amp; Contact</h2>
      <p className="muted">
        Your details, date and gaming time. Then we show the start times we can offer.
      </p>
      <div className="bk-group">
        <h3 className="bk-gh">Your details</h3>
        <div className="formgrid three">
          <div className="field">
            <label htmlFor="bName">Full name</label>
            <input id="bName" autoComplete="name" required maxLength={120} {...c("name")} />
          </div>
          <div className="field">
            <label htmlFor="bEmail">Email</label>
            <input
              id="bEmail"
              type="email"
              autoComplete="email"
              required
              maxLength={190}
              {...c("email")}
            />
          </div>
          <div className="field">
            <label htmlFor="bPhone">Phone</label>
            <input
              id="bPhone"
              type="tel"
              autoComplete="tel"
              required
              maxLength={40}
              placeholder="(___) ___-____"
              {...c("phone")}
            />
          </div>
        </div>
        {/* Honeypot: hidden from people and screen readers; bots fill it. */}
        <div className="hp" aria-hidden="true">
          <label>
            Leave this blank
            <input tabIndex={-1} autoComplete="off" {...c("hp")} />
          </label>
        </div>
      </div>
      <div className="bk-group">
        <h3 className="bk-gh">Your event</h3>
        <div className="formgrid three">
          <div className="field">
            <label htmlFor="bOcc">Event type</label>
            <select id="bOcc" {...g("type")}>
              {EVENT_TYPES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="bDate">Event date</label>
            <input
              id="bDate"
              type="date"
              required
              value={p.date}
              min={p.minDate}
              onChange={(e) => {
                const v = e.target.value;
                e.target.setCustomValidity(
                  v && p.isClosed?.(v) ? "We are closed that day. Please pick another date." : "",
                );
                e.target.reportValidity();
                p.setDate(v);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="bCity">City or postal code</label>
            <input
              id="bCity"
              autoComplete="off"
              placeholder="e.g. Mississauga or L5B"
              required
              {...c("city")}
            />
          </div>
        </div>
        {GROUP_TYPES.includes(p.event.type) && (
          <small className="kind-help">
            Group events are quoted by our team before payment.{" "}
            <Link to="/groups">See corporate &amp; school rates</Link>
          </small>
        )}
        <fieldset className="field full dur-set">
          <legend>{p.product ? "How long?" : "Gaming time"}</legend>
          <div className="durs" id="bDurs" role="radiogroup">
            {p.packages.map((k) => {
              const on = k.id === p.picked && !p.extraHours;
              return (
                <label key={k.id} className={`dur${on ? " on" : ""}`}>
                  <input type="radio" name="dur" checked={on} onChange={() => p.pick(k)} />
                  <span className="dur-name">
                    {p.product ? hours(k.minutes) : `${k.minutes / 60} hours`}
                  </span>
                  {!p.product && <span className="dur-price">{dollars(k.price)}</span>}
                  {!p.product && PKG_COPY[k.minutes]?.rec && (
                    <span className="rec-flag">Recommended</span>
                  )}
                  {!p.product && k.minutes >= EXTRA_TIME_FROM_MINUTES && (
                    <span className="dur-note">Includes one activity</span>
                  )}
                </label>
              );
            })}
          </div>
          {more.length > 0 && (
            <p className="more-time-row">
              <button
                type="button"
                className="btn-link"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((o) => !o)}
              >
                Need more time?
              </button>
              {moreOpen && (
                <label className="more-time">
                  <span className="sr">More time</span>
                  <select
                    aria-label="More time"
                    value={p.extraHours || ""}
                    onChange={(e) => p.setExtraHours(Number(e.target.value) || 0)}
                  >
                    <option value="">Choose…</option>
                    {more.map((n) => (
                      <option key={n} value={n}>
                        {3 + n} hours · {dollars(p.threePrice! + n * p.hourPrice!)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </p>
          )}
        </fieldset>
        <details className="bk-more">
          <summary>
            Guest details <span className="opt">(optional, helps us plan)</span>
          </summary>
          <div className="formgrid three">
            <div className="field">
              <label htmlFor="bAttendees">Total attendees</label>
              <input
                id="bAttendees"
                type="number"
                min={1}
                max={5000}
                inputMode="numeric"
                placeholder="e.g. 20"
                {...g("attendees")}
              />
            </div>
            <div className="field">
              <label htmlFor="bPlayers">Players at one time</label>
              <input
                id="bPlayers"
                type="number"
                min={1}
                max={500}
                inputMode="numeric"
                placeholder="e.g. 14"
                {...g("players")}
              />
              <small>Up to 24 per trailer with suitable games.</small>
            </div>
            <div className="field">
              <label htmlFor="bAges">Age range</label>
              <input id="bAges" maxLength={60} placeholder="e.g. 8–11" {...g("ages")} />
            </div>
          </div>
        </details>
      </div>
    </>
  );
}

function Seg({
  name,
  value,
  set,
  options,
}: {
  name: string;
  value: string;
  set: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <div className="seg" id={`b-${name}`}>
      {options.map(([v, l]) => (
        <label key={v}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => set(v)} />{" "}
          {l}
        </label>
      ))}
    </div>
  );
}

/** Ismail's step 3. The full address here is what the server prices travel and the route on. */
function VenueStep({
  place,
  setPlace,
  venue,
  setVenue,
}: {
  place: Place;
  setPlace: React.Dispatch<React.SetStateAction<Place>>;
  venue: Venue;
  setVenue: React.Dispatch<React.SetStateAction<Venue>>;
}) {
  const v = (k: keyof Venue) => ({
    value: venue[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setVenue((x) => ({ ...x, [k]: e.target.value })),
  });
  return (
    <section className="bk-pane" aria-labelledby="h3s">
      <h2 id="h3s">Venue details</h2>
      <p className="muted">Help us check access and prepare your event.</p>
      <div className="formgrid">
        <div className="field full">
          <label htmlFor="bAddr">Event address</label>
          <AddressInput
            id="bAddr"
            value={place.address}
            onChange={(e) =>
              setPlace((p) => ({ ...p, address: e.address, ...(e.city && { city: e.city }) }))
            }
          />
        </div>
        <div className="field">
          <label htmlFor="bCity2">City</label>
          <input
            id="bCity2"
            autoComplete="address-level2"
            required
            maxLength={120}
            value={place.city}
            onChange={(e) => setPlace((p) => ({ ...p, city: e.target.value }))}
          />
        </div>
        <div className="field">
          <label htmlFor="bPostal">Postal code</label>
          <input
            id="bPostal"
            autoComplete="postal-code"
            required
            maxLength={7}
            placeholder="L5B 1M2"
            {...v("postal")}
          />
        </div>
        <div className="field">
          <label htmlFor="bVenue">
            Venue or unit <span className="opt">(optional)</span>
          </label>
          <input id="bVenue" maxLength={120} {...v("unit")} />
        </div>
      </div>
      <fieldset className="field full ynq">
        <legend>
          Is there clear, firm and level parking for about 3–5 car lengths (truck and trailer)?
        </legend>
        <Seg
          name="parking"
          value={venue.parking}
          set={(x) => setVenue((s) => ({ ...s, parking: x }))}
          options={[
            ["yes", "Yes"],
            ["no", "No"],
            ["unsure", "Not sure"],
          ]}
        />
      </fieldset>
      <fieldset className="field full ynq">
        <legend>Does your venue restrict generators or noise?</legend>
        <Seg
          name="generator"
          value={venue.generator}
          set={(x) => setVenue((s) => ({ ...s, generator: x }))}
          options={[
            ["no", "No"],
            ["yes", "Yes"],
            ["unsure", "Not sure"],
          ]}
        />
        <small>We provide power for gaming. Tell us about venue restrictions.</small>
      </fieldset>
      <div className="formgrid">
        <div className="field full">
          <label htmlFor="bAccess">
            Access notes <span className="opt">(optional)</span>
          </label>
          <textarea
            id="bAccess"
            rows={2}
            maxLength={1000}
            placeholder="Gates, slopes, overhead wires, street parking…"
            value={place.notes}
            onChange={(e) => setPlace((p) => ({ ...p, notes: e.target.value }))}
          />
        </div>
        <div className="field full">
          <label htmlFor="bGames">
            Game preferences <span className="opt">(optional)</span>
          </label>
          <input
            id="bGames"
            maxLength={600}
            placeholder="Favourite games or things to avoid. Requests, not guarantees."
            {...v("games")}
          />
        </div>
        <div className="field">
          <label htmlFor="bContact">
            On-site contact if different <span className="opt">(optional)</span>
          </label>
          <input id="bContact" maxLength={160} placeholder="Name and phone" {...v("onsite")} />
        </div>
      </div>
    </section>
  );
}

/** Everything staff need on the day, folded into the booking's access notes. */
function venueNotes(notes: string, v: Venue, e: GuestInfo) {
  const yn = (x: string) => ({ yes: "Yes", no: "No", unsure: "Not sure" })[x] ?? "";
  return [
    notes.trim(),
    v.postal.trim() && `Postal code: ${v.postal.trim()}`,
    v.unit.trim() && `Venue/unit: ${v.unit.trim()}`,
    v.parking && `Level parking for 3–5 car lengths: ${yn(v.parking)}`,
    v.generator && `Generator/noise restrictions: ${yn(v.generator)}`,
    v.games.trim() && `Game preferences: ${v.games.trim()}`,
    v.onsite.trim() && `On-site contact: ${v.onsite.trim()}`,
    `Event type: ${e.type}`,
    e.attendees && `Attendees: ${e.attendees}`,
    e.players && `Players at one time: ${e.players}`,
    e.ages.trim() && `Ages: ${e.ages.trim()}`,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2000);
}

function TimeStep({
  pkg,
  listingId,
  minutes,
  date,
  staff,
  time,
  setTime,
  popular,
  phone,
  address,
}: {
  pkg: Pkg;
  /** What's booked: the package, or the product in product mode. */
  listingId: string;
  /** Product mode: the length picked (packages have their own). */
  minutes?: number;
  date: string;
  staff: boolean;
  time: string;
  setTime: (t: string) => void;
  popular: string | null;
  phone: string;
  /** Asked before this step, so a start no trailer can drive to is shown as unavailable. */
  address: string;
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState("");
  const [custom, setCustom] = useState("");
  useEffect(() => {
    let live = true;
    setSlots(null);
    getTruckSlots({ data: { date, listingId, staff, address, ...(minutes && { minutes }) } })
      .catch(() => network)
      .then((r) => {
        if (!live) return;
        if (!r.ok) return setError(r.error);
        setSlots(r.slots);
        // Keep a still-free pick; otherwise pre-select the first free slot (live-site behaviour).
        const free = r.slots.filter((s) => s.free).map((s) => s.time);
        if (!(time && (free.includes(time) || (staff && !r.slots.some((s) => s.time === time)))))
          setTime(free[0] ?? "");
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only when the question changes
  }, [date, listingId, minutes, staff, address]);

  const allNotice = slots?.length && slots.every((s) => !s.free && s.reason !== "taken");
  return (
    <fieldset className="bk-sub">
      <legend>
        Available start times{" "}
        <span className="muted">
          {fmtDate(date)} · {hours(minutes ?? pkg.minutes)}
        </span>
      </legend>
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      {!slots && !error && <p className="mt-6 text-muted-foreground">Checking availability…</p>}
      {slots && slots.length === 0 && (
        <p className="mt-6">No start times are open on this date. Please pick another day.</p>
      )}
      {slots && slots.length > 0 && (
        <div className="times" id="bTimes" role="radiogroup" aria-label="Start times">
          {slots.map((s) => {
            const on = s.time === time;
            return (
              <button
                key={s.time}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!s.free}
                onClick={() => setTime(s.time)}
                className={`time${on ? " on" : ""}`}
                style={{ position: "relative" }}
              >
                {s.time === popular && s.free && (
                  <span className="rec-flag" style={{ position: "absolute", top: -10, right: 8 }}>
                    Most popular
                  </span>
                )}
                <b>{slotLabel(s.time)}</b>
                <small>
                  {s.free
                    ? `to ${slotLabel(s.end)}`
                    : s.reason === "taken"
                      ? "Booked"
                      : s.reason === "route"
                        ? "Too far from our last event"
                        : "Too soon"}
                </small>
              </button>
            );
          })}
        </div>
      )}
      {allNotice ? (
        <p className="mt-5 flex items-center gap-2 text-sm">
          <Phone className="h-4 w-4 text-primary" /> Less than {pkg.minNoticeHours} hours away? Call
          us at {phone} and we'll do our best.
        </p>
      ) : (
        slots &&
        slots.length > 0 &&
        !slots.some((s) => s.free) && (
          <p className="mt-5 text-sm">This day is fully booked. Please try another date.</p>
        )
      )}
      {staff && (
        <div className="mt-6 max-w-xs">
          <Field label="Staff: custom start time">
            <input
              type="time"
              className="field"
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value);
                if (e.target.value) setTime(e.target.value);
              }}
            />
          </Field>
        </div>
      )}
      <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
        <Clock className="h-3.5 w-3.5" /> Times are Ontario time. We arrive early to set up.
      </p>
    </fieldset>
  );
}

function AddonStep(p: {
  catalog: Catalog;
  rules: AddonRules;
  upgradeMode: boolean;
  date: string;
  time: string;
  minutes: number;
  addons: string[];
  setAddons: (a: string[]) => void;
  upgrades: string[];
  setUpgrades: (u: string[]) => void;
  preview: { savings: number; label: string | null } | null;
  removedNote: string;
}) {
  const { catalog, rules, addons, upgrades } = p;
  const [taken, setTaken] = useState<string[]>([]);
  useEffect(() => {
    getAddonsTaken({ data: { date: p.date, time: p.time, minutes: p.minutes } })
      .catch(() => null)
      .then((r) => r?.ok && setTaken(r.taken));
  }, [p.date, p.time, p.minutes]);

  const byId = (id: string) => catalog.addons.find((a) => a.id === id);
  const picked = new Set([...addons, ...upgrades]);
  const blocked = (id: string) => taken.includes(id) && !picked.has(id);
  const needs = (id: string) => {
    const need = rules.requires[id];
    return need && !picked.has(need) ? need : null;
  };
  // Removing an add-on also removes what depends on it (extra VR headset without VR).
  const prune = (a: string[], u: string[]) => {
    const all = new Set([...a, ...u]);
    const ok = (k: string) => !rules.requires[k] || all.has(rules.requires[k]!);
    p.setAddons(a.filter(ok));
    p.setUpgrades(u.filter(ok));
  };
  const toggle = (id: string) =>
    addons.includes(id)
      ? prune(
          addons.filter((x) => x !== id),
          upgrades,
        )
      : p.setAddons([...addons, id]);

  // Owner rule (Dec 14): extra gaming hours only after the 3-hour package; the server enforces it.
  const allowed = catalog.addons.filter(
    (a) => !a.extraMinutes || p.minutes >= EXTRA_TIME_FROM_MINUTES,
  );
  const extras = allowed.filter((a) => !rules.upgradeKeys.includes(a.id)).map((a) => a.id);
  /** The add-on's price at this package length (some cost more on longer packages). */
  const priceOf = (id: string) =>
    (rules.lengthPrices?.[id] ?? [])
      .filter((t) => p.minutes / 60 >= t.hours)
      .reduce((best, t) => (t.hours >= best.hours ? t : best), {
        hours: 0,
        price: byId(id)!.price,
      }).price;
  const setUpgrade = (i: number, k: string) => {
    const head = upgrades.slice(0, i);
    prune(addons, [
      ...head,
      k,
      ...upgrades.slice(i + 1).filter((x) => x !== k && !head.includes(x)),
    ]);
  };

  // Ismail's selector: one bundle at a time; its items leave the list below.
  const bundle = rules.bundles.find((b) => b.items.every((k) => addons.includes(k)));
  const covered = bundle?.items ?? [];
  const pickBundle = (label: string) => {
    const next = rules.bundles.find((b) => b.label === label);
    const rest = addons.filter((k) => !covered.includes(k));
    prune(next ? [...new Set([...rest, ...next.items])] : rest, upgrades);
  };
  const list = (p.upgradeMode ? extras : allowed.map((a) => a.id)).filter(
    (id) => !byId(id)?.extraMinutes && !covered.includes(id),
  );
  const row = (id: string) => {
    const a = byId(id)!;
    const need = needs(id);
    const out = blocked(id);
    const on = addons.includes(id);
    const off = !on && (!!need || out);
    return (
      <label key={id} className={`extra-opt${on ? " on" : ""}${off ? " off" : ""}`}>
        <input type="checkbox" checked={on} disabled={off} onChange={() => toggle(id)} />
        <span className="eo-main">
          <b>{a.name}</b>
          <small>
            {out ? "Not available at this time" : need ? `Needs ${byId(need)?.name}` : a.blurb}
          </small>
        </span>
        <span className="eo-price">+{dollars(priceOf(id))}</span>
      </label>
    );
  };

  return (
    <>
      <h2>Optional extras</h2>
      <p className="muted">
        Nothing extra is selected unless you choose it. You can skip this step.
      </p>
      {p.removedNote && <p className="mt-2 text-sm text-warning-foreground">{p.removedNote}</p>}
      {p.upgradeMode && (
        <div className="bk-pane" style={{ display: "grid", gap: 16, borderColor: "var(--lime)" }}>
          <p className="flex items-center gap-2 font-bold">
            <Gift className="h-5 w-5 text-primary" /> Your party upgrades
          </p>
          {rules.upgradePrices.map((_, i) => {
            if (i > upgrades.length) return null;
            const choices = rules.upgradeKeys.filter((k) => !upgrades.slice(0, i).includes(k));
            return (
              <fieldset key={i}>
                <legend className="text-sm font-semibold">
                  {i === 0 ? "1st upgrade: FREE" : `${i === 1 ? "2nd" : "3rd"} upgrade (optional)`}
                  {i > 0 && upgrades[i] && (
                    <button
                      type="button"
                      onClick={() => prune(addons, upgrades.slice(0, i))}
                      className="ml-3 text-xs font-normal text-primary underline"
                    >
                      Remove
                    </button>
                  )}
                </legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {choices.map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={upgrades[i] === k}
                      disabled={blocked(k)}
                      onClick={() => setUpgrade(i, k)}
                      className={`rounded-full border px-3 py-1.5 text-sm disabled:opacity-40 ${upgrades[i] === k ? "border-primary bg-primary/10 font-semibold" : "border-border hover:border-primary/60"}`}
                    >
                      {byId(k)?.name ?? k}
                      {blocked(k) && " (booked)"}
                    </button>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}

      {!p.upgradeMode && rules.bundles.length > 0 && (
        <fieldset>
          <legend>Keep it gaming-only or add more</legend>
          <div className="bundle-row" role="radiogroup">
            <label className={`bopt${!bundle ? " on" : ""}`}>
              <input type="radio" name="bundle" checked={!bundle} onChange={() => pickBundle("")} />
              <b>{addons.length ? "No bundle" : "No extras"}</b>
              <small>$0 added</small>
            </label>
            {rules.bundles.map((b) => {
              const on = bundle?.label === b.label;
              const out = !on && b.items.some(blocked);
              return (
                <label key={b.label} className={`bopt${on ? " on" : ""}${out ? " off" : ""}`}>
                  <input
                    type="radio"
                    name="bundle"
                    checked={on}
                    disabled={out}
                    onChange={() => pickBundle(b.label)}
                  />
                  <b>{b.label}</b>
                  <small>{out ? "Unavailable" : `+${dollars(b.price)}`}</small>
                </label>
              );
            })}
          </div>
          {bundle && (
            <div className="bundle-inc" aria-live="polite">
              <p>
                <b>Included in your selection:</b>{" "}
                {bundle.items.map((k) => byId(k)?.name).join(", ")}.
              </p>
            </div>
          )}
        </fieldset>
      )}

      <fieldset>
        <legend>
          {p.upgradeMode
            ? "More add-ons"
            : bundle
              ? "Other optional activities"
              : "Individual activities"}
        </legend>
        <div className="extra-list">
          {list.length ? (
            list.map(row)
          ) : (
            <p className="muted">Everything else is already in your selection.</p>
          )}
        </div>
      </fieldset>
    </>
  );
}

type PartnerListing = {
  id: string;
  name: string;
  categoryId: string;
  price: number;
  unit: string;
  description: string;
  category: string;
  /** Partner's opening hours, e.g. "9:00 AM–6:00 PM"; null = not set. */
  hours: string | null;
};

function PartnerStep({
  listings,
  intro,
  picked,
  toggle,
  quotes,
  quotesPicked,
  toggleQuote,
}: {
  listings: PartnerListing[];
  intro: string;
  picked: string[];
  toggle: (id: string) => void;
  /** Quote-only extras: no price, not added to the order — the team quotes them after. */
  quotes: { id: string; name: string; category: string }[];
  quotesPicked: string[];
  toggleQuote: (id: string) => void;
}) {
  // Category names come from Admin → Categories & partners (already in display order).
  const byCat = listings.reduce<Record<string, PartnerListing[]>>((acc, l) => {
    (acc[l.category] ??= []).push(l);
    return acc;
  }, {});
  const cats = Object.keys(byCat);
  const [cat, setCat] = useState(cats[0] ?? "");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  // Searching spans every category; otherwise show only the chosen tab.
  const shown: [string, PartnerListing[]][] = needle
    ? Object.entries(byCat)
        .map(
          ([c, items]) =>
            [c, items.filter((i) => i.name.toLowerCase().includes(needle))] as [
              string,
              PartnerListing[],
            ],
        )
        .filter(([, items]) => items.length > 0)
    : byCat[cat]
      ? [[cat, byCat[cat]]]
      : [];

  return (
    <section className="bk-pane">
      <h2 className="text-2xl font-bold">
        {listings.length === 0 ? "Anything else for the party?" : "Add more rentals"}
      </h2>
      {/* The bookable intro promises same-booking pricing, which is wrong when only quotes exist. */}
      {intro && listings.length > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">{intro}</p>
      )}
      {listings.length === 0 && quotes.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">
          More rentals are being set up — check back soon, or call us to add extras.
        </p>
      )}
      {listings.length > 0 && (
        <>
          <p className="mt-2 text-xs text-muted-foreground">
            Each item is checked against its own calendar for your date and time before you book.
          </p>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search rentals…"
            aria-label="Search rentals"
            className="mt-4 w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
          {!needle && (
            <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Categories">
              {cats.map((c) => {
                const n = (byCat[c] ?? []).filter((i) => picked.includes(i.id)).length;
                return (
                  <button
                    key={c}
                    type="button"
                    role="tab"
                    aria-selected={c === cat}
                    onClick={() => setCat(c)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      c === cat
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:border-primary/40"
                    }`}
                  >
                    {c} ({byCat[c]?.length ?? 0}){n > 0 && ` · ${n} ✓`}
                  </button>
                );
              })}
            </div>
          )}
          {needle && shown.length === 0 && (
            <p className="mt-6 text-sm text-muted-foreground">No rentals match “{q}”.</p>
          )}
        </>
      )}
      {shown.map(([c, items]) => (
        <div key={c} className="mt-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {c}
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {items.map((item) => {
              const on = picked.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggle(item.id)}
                  className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                    on
                      ? "border-primary bg-primary/5"
                      : "border-border bg-card hover:border-primary/40"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 ${
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/40"
                    }`}
                  >
                    {on && <Check className="h-3 w-3" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium leading-snug">{item.name}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      from ${item.price.toLocaleString()}
                    </span>
                    {item.hours && (
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Available {item.hours}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {picked.length > 0 && (
        <p className="mt-4 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          {picked.length} item{picked.length > 1 ? "s" : ""} requested. Our team will confirm each
          one before your event.
        </p>
      )}
      {quotes.length > 0 && (
        <div className={listings.length > 0 ? "mt-8 border-t border-border pt-6" : "mt-4"}>
          {listings.length > 0 && (
            <h2 className="text-sm font-semibold">Want anything else quoted?</h2>
          )}
          <p className="mt-1 text-sm text-muted-foreground">
            Tick anything you'd like. These aren't added to today's total — we'll price and confirm
            them with you after you book.
          </p>
          <div className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {quotes.map((item) => (
              <label key={item.id} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={quotesPicked.includes(item.id)}
                  onChange={() => toggleQuote(item.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
                />
                <span className="min-w-0">
                  <span className="block leading-snug">{item.name}</span>
                  <span className="block text-xs text-muted-foreground">{item.category}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function ReviewStep({
  catalog,
  opts,
  staff,
  deposit,
  depositIsPercent = false,
  request,
  initialCoupon,
  holdRef: ref,
  onBooked,
  leadId,
  rows,
  edit,
  onBack,
  onHold,
  consent,
  setConsent,
  beforeBook,
}: {
  rows: [string, React.ReactNode, number][];
  edit: (step: number) => void;
  onBack: () => void;
  onHold: (h: TruckHold) => void;
  consent: { marketing: boolean; media: boolean };
  setConsent: React.Dispatch<React.SetStateAction<{ marketing: boolean; media: boolean }>>;
  beforeBook: () => void;
  catalog: Catalog;
  opts: CheckoutOptions;
  staff: boolean;
  /** Deposit before tax (0 = full payment only), or a 0–1 fraction when `depositIsPercent`. */
  deposit: number;
  depositIsPercent?: boolean;
  request: Record<string, unknown>;
  initialCoupon: string;
  holdRef: { current: string | undefined };
  onBooked: (h: TruckHold & { payUrl?: string | null }) => void;
  leadId: string | undefined;
}) {
  const [hold, setHold] = useState<TruckHold | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(initialCoupon.toUpperCase());
  const [agree, setAgree] = useState(false);
  const [left, setLeft] = useState(0);
  const deadline = useRef(0);
  const plan = useRef<"full" | "deposit">("full");

  const place = async () => {
    setBusy(true);
    setError("");
    setNote("");
    const r = await holdTruck({
      data: { ...request, staff, plan: plan.current, ...(code && { coupon: code }) },
    }).catch(() => network);
    // A coupon that doesn't apply shouldn't stop the hold: retry without it and say why.
    if (!r.ok && code && /coupon/i.test(r.error)) {
      const again = await holdTruck({
        data: { ...request, staff, plan: plan.current },
      }).catch(() => network);
      setBusy(false);
      if (again.ok) {
        setNote(r.error);
        return show(again);
      }
      return setError(again.error);
    }
    setBusy(false);
    if (!r.ok) return setError(r.error);
    show(r);
  };
  const show = (h: TruckHold) => {
    ref.current = h.id;
    plan.current = h.paymentPlan as "full" | "deposit";
    deadline.current = Date.now() + (Date.parse(h.holdExpiresAt ?? h.now) - Date.parse(h.now));
    setHold(h);
    onHold(h);
  };

  useEffect(() => {
    void place();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one hold per visit (key resets this step)
  }, []);
  useEffect(() => {
    if (!hold) return;
    const tick = () => setLeft(Math.max(0, deadline.current - Date.now()));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [hold]);

  const reterms = async (next: { plan?: "full" | "deposit"; coupon?: string | null }) => {
    if (!hold) return;
    setBusy(true);
    setError("");
    setNote("");
    const coupon =
      next.coupon === undefined ? (hold.couponCode ?? undefined) : (next.coupon ?? undefined);
    const r = await retermsTruckHold({
      data: { bookingId: hold.id, plan: next.plan ?? plan.current, ...(coupon && { coupon }) },
    }).catch(() => network);
    setBusy(false);
    if (!r.ok) return setNote(r.error);
    plan.current = r.paymentPlan as "full" | "deposit";
    setHold({ ...hold, ...r });
    onHold({ ...hold, ...r });
  };

  const book = async () => {
    if (!hold) return;
    if (
      !showErrors(
        document.querySelector<HTMLElement>(".bk-main"),
        agree ? [] : [["bAgree", "Accept the booking terms and cancellation policy to continue."]],
      )
    )
      return;
    beforeBook();
    setBusy(true);
    const r = await confirmTruckHold({
      data: { bookingId: hold.id, ...(leadId && { leadId }) },
    }).catch(() => network);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    ref.current = undefined;
    onBooked({ ...hold, ...r });
  };

  const expired = !!hold && left === 0;
  if (!hold)
    return (
      <section className="bk-pane" aria-labelledby="h4s">
        <h2 id="h4s">Review &amp; Payment</h2>
        {busy && <p className="muted">Holding your time and pricing your party…</p>}
        {error && (
          <div className="err-summary" role="alert">
            <p>
              <b>{error}</b>
            </p>
            <p className="retry-row">
              <button type="button" onClick={place} className="btn btn-ghost btn-sm">
                Try Again
              </button>{" "}
              <a className="btn btn-text btn-sm" href={`tel:${opts.phone.replace(/\D/g, "")}`}>
                Call {opts.phone}
              </a>
            </p>
          </div>
        )}
        <p className="bk-nav">
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            Back
          </button>
        </p>
      </section>
    );

  // A preview only, before the customer picks a plan — the server reprices the real deposit
  // on selection (reterms) and at booking time either way.
  // The early full-payment saving is full-payment only, so the deposit is a share of the total
  // without it (tax re-added at the hold's own rate).
  const taxRate = hold.tax / Math.max(0.01, hold.subtotal - hold.discount + hold.delivery);
  const earlyOff = Math.round(hold.earlySaving * (1 + taxRate) * 100) / 100;
  const depositPreview = depositIsPercent
    ? Math.round((hold.total + earlyOff) * deposit * 100) / 100
    : deposit;
  const mm = Math.floor(left / 60_000);
  const ss = String(Math.floor((left % 60_000) / 1000)).padStart(2, "0");
  const srow = (label: string, v: number, cls = "") => (
    <div key={label} className={`srow${cls ? ` ${cls}` : ""}`}>
      <span>{label}</span>
      <b>{v < 0 ? `−${money(-v)}` : money(v)}</b>
    </div>
  );
  // Ismail v2.8.1 renderReview + #bPayWrap / .promo / .consents markup, on our server hold.
  return (
    <section className="bk-pane" aria-labelledby="h4s">
      <h2 id="h4s">Review &amp; Payment</h2>
      {error && (
        <div className="err-summary" role="alert">
          <p>
            <b>{error}</b>
          </p>
        </div>
      )}
      <div className="review">
        {rows.map(([k, v, to]) => (
          <div key={k} className="rv-row">
            <span className="rv-k">{k}</span>
            <span className="rv-v">{v}</span>
            <button
              type="button"
              className="btn-link"
              aria-label={`Edit ${k.toLowerCase()}`}
              onClick={() => edit(to)}
            >
              Edit
            </button>
          </div>
        ))}
        <div className="rv-price">
          {hold.lines.map((l) =>
            srow(`${nameOf(catalog, l.listingId)}${l.qty > 1 ? ` × ${l.qty}` : ""}`, l.lineTotal),
          )}
          {hold.discount - hold.couponDiscount > 0 &&
            srow(
              hold.bundleLabel ?? "Bundle saving",
              -(hold.discount - hold.couponDiscount),
              "save",
            )}
          {hold.couponDiscount > 0 &&
            srow(`Promo (${hold.couponCode})`, -hold.couponDiscount, "save")}
          {srow("Travel", hold.delivery)}
          {srow(`${opts.taxLabel} (${Math.round(opts.taxRate * 10_000) / 100}%)`, hold.tax)}
          {srow("Total (CAD)", hold.total, "total")}
        </div>
      </div>

      <p className="fine" aria-live="polite">
        {expired ? (
          <>
            Your {opts.holdMinutes}-minute hold ran out, so the time may have been taken.{" "}
            <button type="button" className="btn-link" onClick={place}>
              Check again
            </button>
          </>
        ) : (
          `Your time is held for ${mm}:${ss} while you finish.`
        )}
      </p>
      {opts.paymentNotice && (
        <div className="note warn" style={{ whiteSpace: "pre-line" }}>
          {opts.paymentNotice}
        </div>
      )}

      {(deposit > 0 || hold.paymentPlan === "deposit") && (
        <fieldset id="bPayWrap">
          <legend>Payment</legend>
          <label className="radio-card">
            <input
              type="radio"
              name="pay"
              checked={hold.paymentPlan === "deposit"}
              disabled={busy || expired}
              onChange={() => void reterms({ plan: "deposit" })}
            />
            <span>
              <b>
                {depositIsPercent
                  ? `Pay ${Math.round(deposit * 100)}% now`
                  : `Pay ${money(depositPreview)} + tax now`}
              </b>{" "}
              — balance on arrival before gameplay.
            </span>
          </label>
          <label className="radio-card">
            <input
              type="radio"
              name="pay"
              checked={hold.paymentPlan === "full"}
              disabled={busy || expired}
              onChange={() => void reterms({ plan: "full" })}
            />
            <span>
              <b>
                Pay in full ·{" "}
                {money(hold.paymentPlan === "full" ? hold.total : hold.total - earlyOff)}
              </b>{" "}
              {earlyOff > 0 && (
                <span className="muted">
                  Includes the {money(earlyOff)} early full-payment saving.
                </span>
              )}
            </span>
          </label>
        </fieldset>
      )}

      <details className="promo" open={!!initialCoupon || !!hold.couponCode}>
        <summary>Have a promo code?</summary>
        <div className="promo-row">
          <label htmlFor="bPromo" className="sr">
            Promo code
          </label>
          <input
            id="bPromo"
            maxLength={40}
            autoCapitalize="characters"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter" && code.trim()) {
                e.preventDefault();
                void reterms({ coupon: code.trim() });
              }
            }}
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy || expired || !code.trim()}
            onClick={() => void reterms({ coupon: code.trim() })}
          >
            Apply
          </button>
          {hold.couponCode && (
            <button
              type="button"
              className="btn btn-text btn-sm"
              disabled={busy || expired}
              onClick={() => {
                setCode("");
                void reterms({ coupon: null });
              }}
            >
              Remove
            </button>
          )}
        </div>
        <p
          className={`promo-msg${note ? " err" : hold.couponCode ? " ok" : ""}`}
          aria-live="polite"
        >
          {note ||
            (hold.couponCode ? `${hold.couponCode} applied: −${money(hold.couponDiscount)}.` : "")}
        </p>
      </details>

      <fieldset className="consents">
        <legend className="sr">Agreements</legend>
        <div className="field">
          <label className="check">
            <input
              type="checkbox"
              id="bAgree"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
            />{" "}
            <span>
              I agree to the{" "}
              <a href={opts.termsUrl} target="_blank" rel="noopener noreferrer">
                booking terms
              </a>{" "}
              and cancellation policy.
            </span>
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={consent.marketing}
            onChange={(e) => setConsent((c) => ({ ...c, marketing: e.target.checked }))}
          />{" "}
          <span>
            Send me occasional offers and event ideas. <span className="opt">(optional)</span>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={consent.media}
            onChange={(e) => setConsent((c) => ({ ...c, media: e.target.checked }))}
          />{" "}
          <span>
            GameZone may use photos or video of our setup at my event in its marketing.{" "}
            <span className="opt">(optional)</span>
          </span>
        </label>
      </fieldset>
      <p className="bk-nav">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          Back
        </button>
        <button type="button" onClick={book} disabled={busy || expired} className="btn btn-lime">
          {busy
            ? "Working…"
            : opts.paymentNotice
              ? `Book Now · ${money(hold.depositDue)} due`
              : `Pay ${money(hold.depositDue)} Securely`}
        </button>
      </p>
      {!opts.paymentNotice && (
        <p className="fine">
          Your payment receipt is followed by our team’s final booking confirmation. Payments are
          processed securely by Stripe.
        </p>
      )}
    </section>
  );
}

// Ismail's renderSummary (v2.8.1 booking.js), on our prices. Display only: the review hold
// reprices everything on the server.
const hoursText = (m: number) => `${m / 60} hour${m === 60 ? "" : "s"}`;
const timeText = (t: string) => {
  const [h = 0, m = 0] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a.m." : "p.m."}`;
};

function Summary({
  open,
  setOpen,
  final,
  pkg,
  date,
  time,
  catalog,
  city,
  listingId,
  extraHours,
  hourAddon,
  charges,
  bundles,
  partnerItems,
  taxRate,
  taxLabel,
  deposit,
  held,
}: {
  open: boolean;
  setOpen: (f: (o: boolean) => boolean) => void;
  final: boolean;
  pkg: Pkg | undefined;
  date: string;
  time: string;
  catalog: Catalog;
  city: string;
  listingId: string | undefined;
  extraHours: number;
  hourAddon: { name: string; price: number } | undefined;
  charges: {
    lines: { listingId: string; charge: number }[];
    savings: number;
    label: string | null;
  } | null;
  bundles: { label: string; items: string[] }[];
  partnerItems: string[];
  taxRate: number;
  taxLabel: string;
  /** Fraction of the total due today (0.5 = 50%); 0 = pay in full. */
  deposit: number;
  held?: TruckHold | null;
}) {
  const [travel, setTravel] = useState<number | null>(null);
  useEffect(() => {
    setTravel(null);
    const where = city.trim();
    if (!listingId || where.length < 3) return;
    let live = true;
    const t = setTimeout(() => {
      getDeliveryQuote({ data: { listingIds: [listingId], address: where, city: where } })
        .catch(() => null)
        // His v2.8.1: a place we can't price still shows the base travel fee as the estimate.
        // ponytail: fixed $75, read the tariff minimum from the catalog if it ever changes.
        .then((q) => live && setTravel(q ? q.delivery : TRAVEL_FALLBACK));
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [listingId, city]);

  const bundle = charges?.label ? bundles.find((b) => b.label === charges.label) : undefined;
  const lines: [string, number][] = [];
  if (pkg) {
    lines.push([`Gaming — ${hoursText(pkg.minutes)}`, pkg.price]);
    const extras = charges?.lines ?? [];
    if (bundle) {
      const inB = extras.filter((l) => bundle.items.includes(l.listingId));
      lines.push([
        `${bundle.label} bundle`,
        inB.reduce((s, l) => s + l.charge, 0) - (charges?.savings ?? 0),
      ]);
    }
    for (const l of extras)
      if (!bundle?.items.includes(l.listingId))
        lines.push([nameOf(catalog, l.listingId), l.charge]);
    if (extraHours && hourAddon)
      lines.push([`${hourAddon.name} × ${extraHours}`, hourAddon.price * extraHours]);
    for (const id of partnerItems) {
      const l = catalog.partnerListings?.find((x) => x.id === id);
      if (l) lines.push([l.name, l.price]);
    }
  }
  if (held) {
    lines.length = 0;
    for (const l of held.lines)
      lines.push([`${nameOf(catalog, l.listingId)}${l.qty > 1 ? ` × ${l.qty}` : ""}`, l.lineTotal]);
    if (held.discount > 0) lines.push(["Savings", -held.discount]);
  }
  const quote = held
    ? {
        tax: held.tax,
        total: held.total,
        dueNow: held.depositDue,
        balance: Math.round((held.total - held.depositDue) * 100) / 100,
      }
    : pkg && travel !== null
      ? (() => {
          const subtotal = lines.reduce((s, [, v]) => s + v, 0);
          const t = moneyTotals({ subtotal, discount: 0, delivery: travel, taxRate });
          const dueNow = deposit > 0 ? Math.ceil(t.total * deposit * 100) / 100 : t.total;
          return { ...t, dueNow, balance: Math.round((t.total - dueNow) * 100) / 100 };
        })()
      : null;
  const label = quote && final ? "Final total" : "Estimated total";

  return (
    <aside className={`bk-summary${open ? " open" : ""}`} aria-label="Price summary">
      <h2 className="sum-title">{label}</h2>
      <button
        type="button"
        className="sum-toggle"
        aria-expanded={open}
        aria-controls="bSummary"
        onClick={() => setOpen((o) => !o)}
      >
        <span>
          <span>{label}</span>
          <small>View breakdown</small>
        </span>
        <b>{quote ? money(quote.total) : "—"}</b>
      </button>
      <div className="sum-body" id="bSummary">
        {!quote ? (
          <p className="muted">Choose a gaming time and enter your city to see your estimate.</p>
        ) : (
          <>
            {date && (
              <p className="sum-when">
                {fmtDate(date)}
                {time && pkg && (
                  <>
                    <br />
                    {timeText(time)} · {hoursText(pkg.minutes)}
                  </>
                )}
              </p>
            )}
            {lines.map(([l, v]) => (
              <div key={l} className={`srow${v < 0 ? " save" : ""}`}>
                <span>{l}</span>
                <b>{v < 0 ? `−${money(-v)}` : money(v)}</b>
              </div>
            ))}
            <div className="srow">
              <span>Travel</span>
              <b>{money(held ? held.delivery : travel!)}</b>
            </div>
            <div className="srow">
              <span>
                {taxLabel} ({Math.round(taxRate * 100)}%)
              </span>
              <b>{money(quote.tax)}</b>
            </div>
            <div className="srow total">
              <span>Total (CAD)</span>
              <b>{money(quote.total)}</b>
            </div>
            <div className="srow now">
              <span>{quote.balance > 0 ? "Deposit due today" : "Due today"}</span>
              <b>{money(quote.dueNow)}</b>
            </div>
            {quote.balance > 0 && (
              <>
                <div className="srow later">
                  <span>Balance on arrival</span>
                  <b>{money(quote.balance)}</b>
                </div>
                <p className="fine">The deposit is part of the total, not the full event price.</p>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
