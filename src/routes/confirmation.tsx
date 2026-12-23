import { format, parseISO } from "date-fns";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PartyPopper } from "lucide-react";
import { money } from "@/lib/pricing";
import { meta } from "@/components/site/PageHero";
import type { RequestBookingResult } from "@/lib/booking.functions";

export const Route = createFileRoute("/confirmation")({
  head: () => ({
    ...meta("Booking Request Received", "Your Game Zone Events booking request has been received."),
    meta: [
      ...meta("Booking Request Received", "Your booking request has been received.").meta,
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Confirmation,
});

interface Saved {
  bookings: Extract<RequestBookingResult, { ok: true }>["bookings"];
  lines: { id?: string; name: string; own: boolean }[];
  mode: "together" | "split";
  event: { date: string; startTime: string; city: string };
  name: string;
  email: string;
  /** True when the customer was sent to Stripe Checkout and came back without paying. */
  payPending?: boolean;
}

// Classes follow the client's approved redesign (src/styles/gamezone.css): .panel for the
// confirmation banner, .panel/.srow for the totals.
function Confirmation() {
  const [b, setB] = useState<Saved | null>(null);
  useEffect(() => {
    const r = sessionStorage.getItem("gze-last-booking");
    if (r) setB(JSON.parse(r));
  }, []);
  // Our own items are only ever pending for a §10 route check; partner items always are.
  const pending = new Set(
    b?.bookings
      ?.flatMap((x) => x.items.filter((i) => i.approval === "pending"))
      .map((i) => i.listingId),
  );
  const routeCheck = (l: Saved["lines"][number]) => l.own && !!l.id && pending.has(l.id);
  if (!b?.bookings)
    return (
      <section className="sec">
        <div className="wrap" style={{ textAlign: "center" }}>
          <h1>No recent booking</h1>
          <Link to="/book" className="btn btn-lime" style={{ marginTop: 24 }}>
            Start a booking
          </Link>
        </div>
      </section>
    );
  return (
    <section className="sec">
      <div className="wrap" style={{ maxWidth: 760 }}>
        <div className="panel" style={{ textAlign: "center" }}>
          <PartyPopper size={44} style={{ color: "var(--lime)" }} aria-hidden />
          <h2>Request received, {b.name.split(" ")[0]}!</h2>
          <p>
            Reference{b.bookings.length > 1 ? "s" : ""}{" "}
            <b>{b.bookings.map((x) => ref(x.id)).join(", ")}</b>.{" "}
            {b.payPending
              ? "Your payment wasn't completed, so nothing has been charged. We'll confirm and send you a secure payment link"
              : "Our team will confirm and email a secure payment link"}{" "}
            to {b.email}. Your items are held until{" "}
            {new Date(b.bookings[0]?.holdExpiresAt ?? "").toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            .
          </p>
        </div>
        <div className="panel">
          <p className="meta">
            {format(parseISO(b.event.date), "MMM d, yyyy")} · {b.event.startTime} · {b.event.city}
          </p>
          <ul style={{ margin: "12px 0", paddingLeft: 18 }}>
            {b.lines.map((l) => (
              <li key={l.name}>
                {l.name}
                {routeCheck(l) && <b> · Waiting for a route check</b>}
              </li>
            ))}
          </ul>
          {b.lines.some(routeCheck) && (
            <p className="meta">
              Your address is a long drive from our base, so we&apos;ll check the route before
              asking for payment.
            </p>
          )}
          <p className="meta">
            We&apos;ll confirm every item before asking for payment on the whole party.
          </p>
          {b.bookings.map((x) => (
            <div key={x.id} style={{ marginTop: 18, borderTop: "1px solid var(--line)" }}>
              {b.bookings.length > 1 && (
                <p className="eyebrow" style={{ marginTop: 14 }}>
                  {ref(x.id)}
                </p>
              )}
              <Row k="Rentals" v={money(x.subtotal)} />
              <Row k="Delivery" v={money(x.delivery)} />
              <Row k="Tax" v={money(x.tax)} />
              <Row k="Total" v={money(x.total)} strong />
            </div>
          ))}
          <p className="meta" style={{ marginTop: 12 }}>
            All prices are included; if an item isn&apos;t available, it comes off your total.
          </p>
        </div>
        <Link to="/" className="btn btn-ghost" style={{ marginTop: 26 }}>
          Back home
        </Link>
      </div>
    </section>
  );
}

const ref = (id: string) => `GZE-${id.slice(0, 8).toUpperCase()}`;

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={strong ? "srow total" : "srow"}>
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}
