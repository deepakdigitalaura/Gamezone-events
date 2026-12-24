import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { meta } from "@/components/site/PageHero";
import { Crumbs } from "@/components/site/iz";
import { saveContactMessage } from "@/lib/truck.functions";
import { checkForm } from "@/lib/form-errors";

// Ismail v2.8.1 contact(). Saved as a lead (Admin → Leads); "sent" shows only after the server
// saved it. Topic and city have no column, so they lead the message text.
export const Route = createFileRoute("/contact")({
  head: () => meta("Contact", "Ask about gaming, rentals or an existing booking."),
  component: Contact,
});

const TOPICS = [
  "Gaming trailer",
  "Rentals & attractions",
  "Corporate, school or camp",
  "An existing booking",
  "Something else",
];

function Contact() {
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!checkForm(e.currentTarget)) return;
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();
    const head = [
      `Enquiry type: ${s("topic")}`,
      s("city") && `City: ${s("city")}`,
      f.get("marketing") === "1" && "Marketing: yes, send offers and event ideas",
    ]
      .filter(Boolean)
      .join("\n");
    setStatus("sending");
    setErr("");
    const r = await saveContactMessage({
      data: {
        name: s("name"),
        email: s("email"),
        phone: s("phone"),
        date: f.get("date_flexible") ? "Not sure yet" : s("event_date"),
        message: `${head}\n\n${s("message")}`,
        hp: s("website"),
      },
    }).catch(() => ({ ok: false as const, error: "Network problem." }));
    if (r.ok) setStatus("done");
    else {
      setErr(`${r.error} Your message wasn't sent. Please try again or call (437) 775-6910.`);
      setStatus("idle");
    }
  }

  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs list={[["/", "Home"], ["", "Contact"]]} />
          <h1>Let’s plan your event</h1>
          <p className="lead">Ask about gaming, rentals or an existing booking.</p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap quote-layout">
          {status === "done" ? (
            <div className="enq panel">
              <div className="enq-ok" role="status">
                <h3>Thanks, we’ve got your message.</h3>
                <p>
                  Enquiries received outside business hours may be answered the next business
                  day.
                </p>
              </div>
            </div>
          ) : (
            <form className="enq panel" noValidate onSubmit={submit}>
              {err && (
                <div className="err-summary" role="alert">
                  {err}
                </div>
              )}
              <div className="formgrid">
                <div className="field">
                  <label htmlFor="c-name">Full name</label>
                  <input id="c-name" name="name" autoComplete="name" required maxLength={200} />
                </div>
                <div className="field">
                  <label htmlFor="c-email">Email</label>
                  <input id="c-email" name="email" type="email" autoComplete="email" required />
                </div>
                <div className="field">
                  <label htmlFor="c-phone">
                    Phone <span className="opt">(optional)</span>
                  </label>
                  <input id="c-phone" name="phone" type="tel" autoComplete="tel" maxLength={40} />
                </div>
                <div className="field">
                  <label htmlFor="c-topic">Enquiry type</label>
                  <select id="c-topic" name="topic">
                    {TOPICS.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="c-date">
                    Event date <span className="opt">(optional)</span>
                  </label>
                  <span className="date-row">
                    <input id="c-date" name="event_date" type="date" />
                    <label className="check small">
                      <input type="checkbox" name="date_flexible" value="Not sure yet" /> Not sure
                      yet
                    </label>
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="c-city">
                    City <span className="opt">(optional)</span>
                  </label>
                  <input id="c-city" name="city" maxLength={120} />
                </div>
                <div className="field full">
                  <label htmlFor="c-msg">How can we help?</label>
                  <textarea id="c-msg" name="message" rows={5} required minLength={10} />
                </div>
                <div className="field full">
                  <label className="check">
                    <input type="checkbox" name="marketing" value="1" /> Send me occasional offers
                    and event ideas. <span className="opt">(optional)</span>
                  </label>
                </div>
              </div>
              <div className="hp" aria-hidden="true">
                <label>
                  Leave this blank
                  <input name="website" tabIndex={-1} autoComplete="off" />
                </label>
              </div>
              <p className="row-actions">
                <button className="btn btn-lime" type="submit" disabled={status === "sending"}>
                  {status === "sending" ? "Sending…" : "Send Enquiry"}
                </button>
              </p>
              <p className="fine">
                This sends an enquiry; it does not reserve equipment or take payment.
              </p>
            </form>
          )}
          <aside className="panel contact-card">
            <h2>Reach us directly</h2>
            <p>
              <a className="big-link" href="tel:+14377756910">
                (437) 775-6910
              </a>
            </p>
            <p>
              <a href="mailto:info@gamezoneevents.ca">info@gamezoneevents.ca</a>
            </p>
            <p>
              <a href="https://wa.me/14377756910" target="_blank" rel="noopener noreferrer">
                WhatsApp us
              </a>
            </p>
            <p className="fine">
              Enquiries received outside business hours may be answered the next business day.
              For urgent event-day matters, please call.
            </p>
            <p className="fine">Serving the GTA and selected surrounding Ontario areas.</p>
          </aside>
        </div>
      </section>
    </>
  );
}
