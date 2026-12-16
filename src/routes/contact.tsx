import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { meta } from "@/components/site/PageHero";
import { saveContactMessage } from "@/lib/truck.functions";

// Layout follows the client's approved redesign (gamezoneevent.xo.je/contact/). The message is
// saved as a lead (Admin → Leads) and queues the team notice + the owner's acknowledgement;
// "sent" is shown only after the server has saved it.
export const Route = createFileRoute("/contact")({
  head: () =>
    meta("Contact", "Questions about a gaming truck party? Get in touch with Game Zone Events."),
  component: Contact,
});

function Contact() {
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", date: "", message: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [hp, setHp] = useState("");

  return (
    <section className="sec">
      <div className="wrap">
        <div className="sec-head">
          <p className="eyebrow">Contact</p>
          <h1 style={{ fontSize: "clamp(1.9rem,4vw,3rem)" }}>Talk to a real party planner</h1>
        </div>
        <div className="cartlayout">
          <div style={{ background: "var(--panel)", border: "1px solid var(--line)", padding: 28 }}>
            {sent ? (
              <>
                <h3>Thanks, {f.name}!</h3>
                <p style={{ color: "var(--gzmuted)" }}>
                  Thanks for reaching out! We&apos;ve received your enquiry and will be in touch
                  shortly. Enquiries received outside business hours may be answered the next
                  business day. Larger event quotes are reviewed during business hours.
                </p>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!f.name || !/^\S+@\S+\.\S+$/.test(f.email) || f.message.length < 10) {
                    setErr(
                      "Please fill in your name, a valid email and a message (10+ characters).",
                    );
                    return;
                  }
                  setErr("");
                  setBusy(true);
                  saveContactMessage({ data: { ...f, hp } })
                    .catch(() => ({ ok: false as const, error: "Network problem." }))
                    .then((r) => {
                      setBusy(false);
                      if (r.ok) setSent(true);
                      else
                        setErr(
                          `${r.error} Your message wasn't sent — please try again or call (437) 775-6910.`,
                        );
                    });
                }}
              >
                <div className="formgrid">
                  <div className="gzfield">
                    <label htmlFor="ctName">Your name</label>
                    <input
                      id="ctName"
                      placeholder="e.g. Priya Sharma"
                      required
                      value={f.name}
                      onChange={(e) => setF({ ...f, name: e.target.value })}
                    />
                  </div>
                  <div className="gzfield">
                    <label htmlFor="ctEmail">Email</label>
                    <input
                      id="ctEmail"
                      type="email"
                      placeholder="you@example.com"
                      required
                      value={f.email}
                      onChange={(e) => setF({ ...f, email: e.target.value })}
                    />
                  </div>
                  <div className="gzfield">
                    <label htmlFor="ctPhone">Phone (optional)</label>
                    <input
                      id="ctPhone"
                      type="tel"
                      placeholder="(___) ___-____"
                      value={f.phone}
                      onChange={(e) => setF({ ...f, phone: e.target.value })}
                    />
                  </div>
                  <div className="gzfield">
                    <label htmlFor="ctDate">Event date (optional)</label>
                    <input
                      id="ctDate"
                      type="date"
                      value={f.date}
                      onChange={(e) => setF({ ...f, date: e.target.value })}
                    />
                  </div>
                  <div className="gzfield full">
                    <label htmlFor="ctMsg">How can we help?</label>
                    <textarea
                      id="ctMsg"
                      rows={5}
                      placeholder="Tell us about your event — date, city, and what you're dreaming up."
                      required
                      value={f.message}
                      onChange={(e) => setF({ ...f, message: e.target.value })}
                    />
                  </div>
                </div>
                {/* Honeypot: hidden from people and screen readers; bots fill it. */}
                <div
                  aria-hidden
                  style={{ position: "absolute", left: -9999, height: 0, overflow: "hidden" }}
                >
                  <label>
                    Leave this blank
                    <input
                      tabIndex={-1}
                      autoComplete="off"
                      value={hp}
                      onChange={(e) => setHp(e.target.value)}
                    />
                  </label>
                </div>
                {err && (
                  <p role="alert" style={{ color: "#ff6b6b" }}>
                    {err}
                  </p>
                )}
                <p style={{ marginTop: 18 }}>
                  <button className="btn btn-lime" type="submit" disabled={busy}>
                    {busy ? "Sending…" : "Send message"}
                  </button>
                </p>
                <p style={{ color: "var(--muted2)", fontSize: ".85rem" }}>
                  We reply from our bookings inbox. Your details are used only to answer this
                  enquiry.
                </p>
              </form>
            )}
          </div>
          <div className="summary">
            <h3>Reach us directly</h3>
            <div className="srow">
              <span>Phone</span>
              <a href="tel:+14377756910" style={{ color: "var(--lime)", fontWeight: 800 }}>
                (437) 775-6910
              </a>
            </div>
            <div className="srow">
              <span>Email</span>
              <a
                href="mailto:info@gamezoneevents.ca"
                style={{ color: "var(--cyan)", fontWeight: 700 }}
              >
                info@gamezoneevents.ca
              </a>
            </div>
            <div className="srow">
              <span>WhatsApp</span>
              <a
                href="https://wa.me/14377756910"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "#25d366", fontWeight: 700 }}
              >
                Chat now
              </a>
            </div>
            <div className="srow">
              <span>Instagram</span>
              <a
                href="https://www.instagram.com/gamezoneevents"
                target="_blank"
                rel="noopener noreferrer"
              >
                @gamezoneevents
              </a>
            </div>
            <div className="srow">
              <span>Service area</span>
              <span>GTA and Ontario</span>
            </div>
            <div className="srow">
              <span>Travel fee</span>
              <span className="free">Shown before you pay</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
