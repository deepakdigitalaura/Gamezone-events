import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { requestBooking, type AlternativeOffer } from "@/lib/booking.functions";
import { getAttribution } from "@/lib/attribution";
import { torontoParts, torontoTime } from "@/lib/utils";
import { eventTypes, inquiryOnly, isTrailer, themes, trucksFirst } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { useCart } from "@/lib/cart";
import { money } from "@/lib/pricing";
import { DURATIONS, MULTI_DAY_HOURS, durationLabel } from "@/lib/durations";
import { OrderSummary } from "@/components/site/OrderSummary";
import { ProductCard } from "@/components/site/ProductCard";
import { meta } from "@/components/site/PageHero";
import { DateField } from "@/components/site/DateField";
import { AddressInput, CityInput } from "@/components/site/AddressInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/book")({
  head: () =>
    meta("Book Your Party", "Three quick steps: event details, build your party, review and pay."),
  component: Book,
});

const steps = ["Event details", "Add-ons", "Review & pay"];

const TRUCK_MULTI_DAY =
  "Overnight and multi-day are for other rentals. Gaming trailers can't be booked overnight.";

function Book() {
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<
    Partial<
      Record<
        "date" | "address" | "city" | "guests" | "items" | "name" | "email" | "phone" | "agree",
        string
      >
    >
  >({});
  const [contact, setContact] = useState({
    name: "",
    email: "",
    phone: "",
    notes: "",
    agree: false,
  });
  const { event, setEvent, lines, totals, clear, add, remove } = useCart();
  const { listings, packages } = useCatalog();
  // Only lines still in the public catalogue (a listing set to draft drops out of the cart).
  const items = lines.map((l) => l.item);
  const [sending, setSending] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [alternatives, setAlternatives] = useState<AlternativeOffer[] | null>(null);
  const navigate = useNavigate();
  const hasTruck = lines.some((l) => l.trailer);
  // Landed here with nothing picked: start them on a gaming trailer. Once only,
  // so emptying the cart on step 2 doesn't put it straight back.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || lines.length || !listings.length) return;
    const truck = trucksFirst(listings).find(isTrailer);
    if (!truck) return;
    seeded.current = true;
    add(truck.slug, 1);
  }, [listings, lines.length, add]);
  const [plan, setPlan] = useState<"full" | "deposit">("full");
  // Partner products' minimum deposits (Admin → product); trailers use their own checkout.
  const deposit = hasTruck
    ? 0
    : items.reduce(
        (s, i) => s + (listings.find((l) => l.slug === i.slug)?.deposit ?? 0) * i.qty,
        0,
      );
  // Lengths staff set on products in the party join the standard list.
  const lengths = [
    ...new Set([
      ...DURATIONS,
      ...items.flatMap(
        (i) =>
          listings.find((l) => l.slug === i.slug)?.ladder?.durations?.map((d) => d.minutes / 60) ??
          [],
      ),
    ]),
  ].sort((a, b) => a - b);
  const today = torontoParts(new Date()).date;
  // The longest notice any item needs (Admin → product); the server rechecks at submit.
  const noticeOf = (i: (typeof items)[number]) =>
    (i.packageId
      ? packages.find((p) => p.id === i.packageId)?.notice
      : listings.find((l) => l.slug === i.slug)?.notice) ?? 0;
  const slowest = items.reduce<(typeof items)[number] | null>(
    (a, i) => (noticeOf(i) > (a ? noticeOf(a) : 0) ? i : a),
    null,
  );
  const earliest = new Date(Date.now() + (slowest ? noticeOf(slowest) : 0) * 3_600_000);
  const tooSoon =
    slowest && event.date && torontoTime(event.date, event.startTime) < earliest
      ? `${lines.find((l) => l.item === slowest)?.name ?? "An item"} needs ${noticeOf(slowest)} hours' notice. Pick ${earliest.toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })} or later, or call us.`
      : "";

  const next = async () => {
    const e: Partial<
      Record<
        "date" | "address" | "city" | "guests" | "items" | "name" | "email" | "phone" | "agree",
        string
      >
    > = {};
    if (step === 0) {
      if (!event.date) e.date = "Choose your event date";
      else if (event.date < today) e.date = "Date must be in the future";
      else if (tooSoon) e.date = tooSoon;
      if (!event.address.trim()) e.address = "Enter the event address";
      if (!event.city.trim()) e.city = "Enter the city";
      if (event.guests < 1) e.guests = "Add at least one guest";
    }
    if (step === 1 && lines.length === 0) e.items = "Add at least one rental to continue";
    if (step === 1 && hasTruck && event.hours >= MULTI_DAY_HOURS) e.items = TRUCK_MULTI_DAY;
    if (step === 1 && tooSoon) e.items = tooSoon;
    if (step === 2) {
      if (!contact.name.trim()) e.name = "Enter your name";
      if (!/^\S+@\S+\.\S+$/.test(contact.email)) e.email = "Enter a valid email";
      if (contact.phone.replace(/\D/g, "").length < 10) e.phone = "Enter a 10-digit phone number";
      if (!contact.agree) e.agree = "Please accept the rental terms";
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    if (step < 2) {
      setStep(step + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    // A package runs its own length even if a shorter duration was picked.
    const hours = Math.max(
      event.hours,
      ...items.map((i) => packages.find((p) => p.id === i.packageId)?.hours ?? 0),
    );
    const start = torontoTime(event.date, event.startTime);
    setSending(true);
    setSubmitError("");
    setAlternatives(null);
    const res = await requestBooking({
      data: {
        customer: { name: contact.name, email: contact.email, phone: contact.phone },
        start: start.toISOString(),
        end: new Date(start.getTime() + hours * 3_600_000).toISOString(),
        address: event.address,
        city: event.city,
        ...(contact.notes.trim() && { accessNotes: contact.notes }),
        // Seeded listing ids: package id for packages, slug for everything else.
        lines: items.map((i) => ({ listingId: i.packageId ?? i.slug, qty: i.qty })),
        // One flow for every product; staff confirm partner items behind the scenes.
        mode: "together",
        plan: deposit ? plan : "full",
        source: getAttribution(),
      },
    }).catch(() => ({ ok: false as const, error: "Network problem. Please try again." }));
    setSending(false);
    if (!res.ok) {
      setAlternatives(("alternatives" in res && res.alternatives) || null);
      return setSubmitError(res.error);
    }
    sessionStorage.setItem(
      "gze-last-booking",
      JSON.stringify({
        bookings: res.bookings,
        lines: lines.map((l) => ({
          id: l.item.packageId ?? l.item.slug,
          name: l.name,
          own: l.own,
        })),
        mode: "together",
        event,
        name: contact.name,
        email: contact.email,
      }),
    );
    clear();
    navigate({ to: "/confirmation" });
  };

  return (
    <section className="sec" style={{ paddingBottom: 140 }}>
      <div className="wrap">
        <div className="wizsteps">
          {steps.map((s, i) => (
            <span
              key={s}
              className={i < step ? "done" : i === step ? "on" : undefined}
              onClick={() => i < step && setStep(i)}
              role={i < step ? "button" : undefined}
              tabIndex={i < step ? 0 : undefined}
              onKeyDown={(e) => i < step && e.key === "Enter" && setStep(i)}
              style={i < step ? { cursor: "pointer" } : undefined}
            >
              {i + 1}. {s}
            </span>
          ))}
        </div>
        <div className="cartlayout">
          <div>
            {step === 0 && (
              <section className="gzb-panel">
                <h1 style={{ fontSize: "clamp(1.5rem,3vw,2rem)", marginBottom: 20 }}>
                  Tell us about your event
                </h1>
                <div className="formgrid">
                  <F label="Event date" err={errors.date}>
                    <DateField
                      value={event.date}
                      onChange={(date) => setEvent({ date })}
                      min={torontoParts(earliest).date}
                    />
                  </F>
                  <F label="Start time">
                    <input
                      type="time"
                      value={event.startTime}
                      onChange={(e) => setEvent({ startTime: e.target.value })}
                    />
                  </F>
                  <F label="Duration">
                    <Select
                      value={String(event.hours)}
                      onValueChange={(v) => setEvent({ hours: +v })}
                    >
                      <SelectTrigger className="field h-auto">
                        <SelectValue>{durationLabel(event.hours)}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {lengths.map((h) => (
                          <SelectItem key={h} value={String(h)}>
                            {durationLabel(h)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {event.hours >= MULTI_DAY_HOURS && (
                      <span className="meta">{TRUCK_MULTI_DAY}</span>
                    )}
                  </F>
                  <F label="Event type">
                    <Select
                      value={event.eventType}
                      onValueChange={(eventType) => setEvent({ eventType })}
                    >
                      <SelectTrigger className="field h-auto">
                        <SelectValue>
                          {eventTypes.find((t) => t.slug === event.eventType)?.name}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {eventTypes.map((t) => (
                          <SelectItem key={t.slug} value={t.slug}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </F>
                  <F label="Delivery address" err={errors.address} wide>
                    <AddressInput value={event.address} onChange={setEvent} />
                  </F>
                  <F label="City" err={errors.city}>
                    <CityInput value={event.city} onChange={(city) => setEvent({ city })} />
                  </F>
                  <F label="Guests" err={errors.guests}>
                    <input
                      type="number"
                      min={1}
                      value={event.guests}
                      onChange={(e) => setEvent({ guests: +e.target.value })}
                    />
                  </F>
                  <F label="Main guest&rsquo;s age (optional)">
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={event.age ?? ""}
                      onChange={(e) =>
                        setEvent({ age: e.target.value === "" ? undefined : +e.target.value })
                      }
                    />
                  </F>
                  <F label="Party theme (optional)">
                    <Select
                      value={event.theme ?? "any"}
                      onValueChange={(v) => setEvent({ theme: v === "any" ? undefined : v })}
                    >
                      <SelectTrigger className="field h-auto">
                        <SelectValue>
                          {themes.find((t) => t.id === event.theme)?.name ?? "No theme"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">No theme</SelectItem>
                        {themes.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </F>
                  <F label="Budget before tax &amp; delivery (optional)">
                    <input
                      type="number"
                      min={0}
                      step={50}
                      placeholder="$"
                      value={event.budget ?? ""}
                      onChange={(e) =>
                        setEvent({ budget: e.target.value === "" ? undefined : +e.target.value })
                      }
                    />
                  </F>
                  <p className="meta" style={{ alignSelf: "end" }}>
                    Age, theme and budget only shape the add-ons we suggest.
                  </p>
                  <p className="meta" style={{ gridColumn: "1/-1" }}>
                    We keep a 1-hour gap between bookings for setup and teardown.
                  </p>
                </div>
              </section>
            )}
            {step === 1 && (
              <section>
                <h1 style={{ fontSize: "clamp(1.5rem,3vw,2rem)" }}>Add-ons</h1>
                <p style={{ color: "var(--gzmuted)", margin: "8px 0 0" }}>
                  Add anything else for the same event, or continue.
                  {!hasTruck && (
                    <>
                      {" "}
                      Want a gaming trailer too?{" "}
                      <Link to="/booking-gaming-trailer" className="is-link">
                        Book one here
                      </Link>
                      .
                    </>
                  )}
                </p>
                {errors.items && <p className="required">{errors.items}</p>}
                <div className="gzgrid" style={{ marginTop: 24 }}>
                  {/* Inquiry-only items can't be added here; they have their own form. */}
                  {trucksFirst(listings)
                    .filter((l) => !inquiryOnly(l))
                    .map((l) => (
                      <ProductCard key={l.slug} l={l} addon />
                    ))}
                </div>
              </section>
            )}
            {step === 2 && (
              <section className="gzb-panel">
                <h1 style={{ fontSize: "clamp(1.5rem,3vw,2rem)", marginBottom: 20 }}>
                  Review &amp; pay
                </h1>
                <div className="formgrid">
                  <F label="Full name" err={errors.name}>
                    <input
                      value={contact.name}
                      onChange={(e) => setContact({ ...contact, name: e.target.value })}
                    />
                  </F>
                  <F label="Email" err={errors.email}>
                    <input
                      type="email"
                      value={contact.email}
                      onChange={(e) => setContact({ ...contact, email: e.target.value })}
                    />
                  </F>
                  <F label="Phone" err={errors.phone}>
                    <input
                      type="tel"
                      value={contact.phone}
                      onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                    />
                  </F>
                  <F label="Notes: rental options (panel, surface...), access, parking">
                    <input
                      value={contact.notes}
                      onChange={(e) => setContact({ ...contact, notes: e.target.value })}
                    />
                  </F>
                  {deposit > 0 && (
                    <fieldset style={{ gridColumn: "1/-1", border: 0, padding: 0, margin: 0 }}>
                      <legend className="eyebrow">Payment</legend>
                      {(
                        [
                          ["full", "Pay in full"],
                          [
                            "deposit",
                            `Pay a ${money(deposit)} deposit (+ tax) now, the rest before your event`,
                          ],
                        ] as const
                      ).map(([value, label]) => (
                        <label key={value} className={`radio-card${plan === value ? " sel" : ""}`}>
                          <input
                            type="radio"
                            name="plan"
                            value={value}
                            checked={plan === value}
                            onChange={() => setPlan(value)}
                          />
                          {label}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  <p className="woocommerce-info" style={{ gridColumn: "1/-1" }}>
                    Online card payment is not connected yet — submitting places a booking request
                    and our team will confirm and send a secure payment link.
                  </p>
                  <label
                    className="radio-card"
                    style={{ gridColumn: "1/-1", marginBottom: 0, alignItems: "center" }}
                  >
                    <input
                      type="checkbox"
                      checked={contact.agree}
                      onChange={(e) => setContact({ ...contact, agree: e.target.checked })}
                    />
                    <span>
                      I agree to the{" "}
                      <Link to="/terms" className="is-link">
                        rental terms
                      </Link>
                      .
                    </span>
                  </label>
                  {errors.agree && (
                    <p className="required" style={{ gridColumn: "1/-1" }}>
                      {errors.agree}
                    </p>
                  )}
                </div>
              </section>
            )}
            <div className="gzb-actions" style={{ marginTop: 24 }}>
              <button
                onClick={() => setStep(Math.max(0, step - 1))}
                disabled={step === 0}
                className="btn btn-ghost"
              >
                Back
              </button>
              <button onClick={next} disabled={sending} className="btn btn-lime">
                {step === 2 ? (sending ? "Sending…" : "Request booking") : "Continue"}
              </button>
            </div>
            {submitError && (
              <p role="alert" className="required" style={{ marginTop: 16 }}>
                {submitError}
              </p>
            )}
            {alternatives && (
              <Alternatives
                offers={alternatives}
                pick={(a) => {
                  const { date, time } = torontoParts(new Date(a.start));
                  setEvent({ date, startTime: time });
                  if (a.swap) {
                    const qty = items.find((i) => i.slug === a.swap!.from)?.qty ?? 1;
                    remove(a.swap.from);
                    add(a.swap.to, qty);
                  }
                  setAlternatives(null);
                  setSubmitError("Updated. Check your summary, then send the request again.");
                }}
              />
            )}
          </div>
          <OrderSummary />
        </div>
      </div>
      {/* Mobile keeps the sticky total bar the booking flow already used. */}
      <div className="gzb-mobilebar">
        {step > 0 && (
          <button onClick={() => setStep(step - 1)} className="btn btn-ghost btn-sm">
            Back
          </button>
        )}
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="meta" style={{ margin: 0 }}>
            {lines.length} items
          </p>
          <b>{money(totals.total)}</b>
        </div>
        <button onClick={next} disabled={sending} className="btn btn-lime btn-sm">
          {step === 2 ? (sending ? "Sending…" : "Request") : "Continue"}
        </button>
      </div>
    </section>
  );
}

/** §10: other times / another trailer that the server says would book, plus a way to ask us. */
function Alternatives({
  offers,
  pick,
}: {
  offers: AlternativeOffer[];
  pick: (a: AlternativeOffer) => void;
}) {
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-CA", {
      timeZone: "America/Toronto",
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  return (
    <div className="gzb-panel" style={{ marginTop: 18 }}>
      {offers.length > 0 && (
        <>
          <b>These would work:</b>
          <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 0" }}>
            {offers.map((a) => (
              <li key={`${a.start}-${a.swap?.to ?? ""}`} style={{ marginBottom: 8 }}>
                <button
                  onClick={() => pick(a)}
                  className="btn btn-ghost"
                  style={{ width: "100%", justifyContent: "space-between" }}
                >
                  <span style={{ textAlign: "left" }}>
                    {a.swap ? `${a.swap.name} at your time, ` : "Same party, "}
                    {when(a.start)}
                    {a.swap && ` (delivery ${money(a.delivery)})`}
                  </span>
                  <b>{money(a.total)}</b>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="meta" style={{ marginTop: 14 }}>
        Need a hand finding a slot? Call us at{" "}
        <a href="tel:+14377756910" className="is-link">
          (437) 775-6910
        </a>
        .
      </p>
    </div>
  );
}

function F({
  label,
  err,
  wide,
  children,
}: {
  label: string;
  err?: string | undefined;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={`gzfield${wide ? " full" : ""}`}>
      <span>{label}</span>
      {children}
      {err && <span className="required">{err}</span>}
    </label>
  );
}
