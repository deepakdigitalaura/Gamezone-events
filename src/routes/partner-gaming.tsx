import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { meta } from "@/components/site/PageHero";
import { Crumbs } from "@/components/site/iz";
import { saveAvailabilityQuote } from "@/lib/truck.functions";
import { checkForm } from "@/lib/form-errors";

export const Route = createFileRoute("/partner-gaming")({
  head: () =>
    meta(
      "Partner Gaming",
      "Need another gaming setup? Tell us your date, location and group and we’ll check a suitable partner option. Quote only.",
    ),
  component: Partner,
});

const opt = <span className="opt">(optional)</span>;

// Ismail v2.8.1 partner(): enquiryForm(ctx, 'partner', …).
function Partner() {
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [err, setErr] = useState("");
  const [ref, setRef] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!checkForm(e.currentTarget)) return;
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();
    const extra = [
      s("address") && `Venue: ${s("address")}`,
      s("time") && `Preferred hours: ${s("time")}`,
      s("message"),
    ].filter(Boolean);
    setStatus("sending");
    setErr("");
    try {
      const r = await saveAvailabilityQuote({
        data: {
          name: s("name"),
          email: s("email"),
          phone: s("phone"),
          date: f.get("date_flexible") ? "Not sure yet" : s("event_date"),
          eventType: "Partner gaming",
          address: s("city"),
          guests: s("guests"),
          message: extra.join("\n"),
          marketing: f.get("marketing") === "1",
          hp: s("website"),
        },
      });
      if (r.ok) {
        setRef(`GZE-${r.id.slice(0, 8).toUpperCase()}`);
        setStatus("done");
      } else {
        setErr(r.error);
        setStatus("error");
      }
    } catch {
      setErr("Something went wrong. Please call 437-775-6910 or try again.");
      setStatus("error");
    }
  }

  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["/events", "Events"],
              ["", "Partner Gaming"],
            ]}
          />
          <h1>Need another gaming setup?</h1>
          <p className="lead">
            Tell us your date, location and group. We’ll check a suitable partner option and return
            the available scope and price.
          </p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap split">
          <div className="note-box">
            <h3>How partner gaming works</h3>
            <ul className="ticks">
              <li>Partner gaming is quote-only, never booked instantly</li>
              <li>We check availability, delivery and staffing with our partner</li>
              <li>You can book a GameZone trailer now and keep extra capacity pending</li>
              <li>Nothing is confirmed until you receive our written confirmation</li>
            </ul>
            <Link className="btn btn-ghost btn-sm" to="/booking-gaming-trailer">
              Book GameZone Only
            </Link>
          </div>
          {status === "done" ? (
            <div className="enq panel">
              <div className="enq-ok" role="status">
                <h3>Thanks, we’ve got your request.</h3>
                {ref && (
                  <p>
                    Your reference: <strong>{ref}</strong>
                  </p>
                )}
                <p>
                  We’ll check a suitable partner option and reply with the available scope and
                  price. Nothing is booked and no payment is taken.
                </p>
              </div>
            </div>
          ) : (
            <form className="enq panel" id="enq-partner" noValidate onSubmit={submit}>
              <h3 className="form-title">Request Partner Gaming</h3>
              {err && (
                <div className="err-summary" role="alert">
                  {err}
                </div>
              )}
              <div className="formgrid">
                <div className="field">
                  <label htmlFor="pg-name">Your name</label>
                  <input
                    id="pg-name"
                    name="name"
                    autoComplete="name"
                    required
                    aria-required="true"
                  />
                </div>
                <div className="field">
                  <label htmlFor="pg-email">Email</label>
                  <input
                    id="pg-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    aria-required="true"
                  />
                </div>
                <div className="field">
                  <label htmlFor="pg-phone">Phone {opt}</label>
                  <input id="pg-phone" name="phone" type="tel" autoComplete="tel" />
                </div>
                <div className="field">
                  <label htmlFor="pg-date">Event date {opt}</label>
                  <span className="date-row">
                    <input id="pg-date" name="event_date" type="date" min={today} />
                    <label className="check small">
                      <input type="checkbox" name="date_flexible" value="Not sure yet" /> Not sure
                      yet
                    </label>
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="pg-city">City</label>
                  <input id="pg-city" name="city" required aria-required="true" />
                </div>
                <div className="field">
                  <label htmlFor="pg-address">Venue or address {opt}</label>
                  <input id="pg-address" name="address" maxLength={200} />
                </div>
                <div className="field">
                  <label htmlFor="pg-guests">Total players {opt}</label>
                  <input id="pg-guests" name="guests" type="number" min={1} />
                </div>
                <div className="field">
                  <label htmlFor="pg-time">Preferred hours {opt}</label>
                  <input id="pg-time" name="time" maxLength={120} />
                </div>
                <div className="field full">
                  <label htmlFor="pg-msg">Tell us about the event {opt}</label>
                  <textarea id="pg-msg" name="message" rows={4} maxLength={3500} />
                </div>
                <div className="field full">
                  <label className="check">
                    <input type="checkbox" name="marketing" value="1" /> Send me occasional offers
                    and event ideas. {opt}
                  </label>
                </div>
                <div className="hp" aria-hidden="true">
                  <label>
                    Leave this blank
                    <input name="website" tabIndex={-1} autoComplete="off" />
                  </label>
                </div>
              </div>
              <p className="form-actions">
                <button className="btn btn-lime" type="submit" disabled={status === "sending"}>
                  {status === "sending" ? "Sending…" : "Request Partner Gaming"}
                </button>
              </p>
              <p className="fine">
                This sends an enquiry; it does not reserve equipment or take payment.
              </p>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
