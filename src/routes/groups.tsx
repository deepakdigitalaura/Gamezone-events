import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { torontoParts } from "@/lib/utils";
import { meta } from "@/components/site/PageHero";
import { Crumbs, SecHead, dollars } from "@/components/site/iz";
import { getTruckCatalog, saveGroupQuote } from "@/lib/truck.functions";
import { checkForm } from "@/lib/form-errors";

export const Route = createFileRoute("/groups")({
  head: () =>
    meta(
      "Corporate & School Gaming Events",
      "Hosted gaming for teams, schools and camps with rotation plans. Get a custom quote.",
    ),
  loader: () => getTruckCatalog({ data: { staff: false } }),
  component: Groups,
});

const orgTypes = ["Corporate", "School", "Camp", "Church", "Community group", "Other"];
const STEPS: [string, string][] = [
  ["Share the brief", "Date, venue, attendance and timetable."],
  ["Review the scoped quote", "Gaming, extras, travel and HST in one quote."],
  ["Confirm payment and resources", "We confirm the crew, trailer and route."],
  ["Receive the event-day plan", "Arrival, access and on-site contact."],
];

// Ismail v2.8.1 groupsHub() + corporate() merged onto our one /groups URL. Rates come from
// Admin → Trailer checkout → School & corporate starting rates; hidden if the catalog failed.
function Groups() {
  const cat = Route.useLoaderData();
  const rates = cat.ok ? cat.settings.checkout.corporateRates : [];
  const extraHour = cat.ok ? cat.settings.checkout.corporateExtraHour : 0;
  const base = rates[0];
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    orgType: "Corporate",
    org: "",
    name: "",
    email: "",
    phone: "",
    date: "",
    guests: "",
    duration: "",
    message: "",
    hp: "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  return (
    <>
      <section className="page-hero has-img">
        <div className="page-hero-img" style={{ backgroundImage: "url(/iz/corporate.webp)" }} />
        <div className="wrap">
          <Crumbs list={[["/", "Home"], ["", "Corporate & Schools"]]} />
          <h1>Gaming for teams, schools and camps</h1>
          <p className="lead">
            Hosted gaming with rotation plans, invoices and a clear event-day plan. Every group
            event is scoped and quoted by our team.
          </p>
          <div className="row-actions">
            <a className="btn btn-lime" href="#group-quote">
              Get a Custom Quote
            </a>
            <Link className="btn btn-ghost" to="/gaming-trucks">
              View Gaming Options
            </Link>
          </div>
        </div>
      </section>
      <section className="sec">
        <div className="wrap split">
          <div>
            <SecHead title="Start with the gaming" />
            {base && (
              <div className="start-price">
                <p className="big">
                  From {dollars(base.price)} <small>for {base.hours} hours</small>
                </p>
                <p>
                  {extraHour > 0 && <>Additional hours {dollars(extraHour)} each, </>}before
                  travel, HST and agreed extras. Larger groups, multiple attractions and specialist
                  staffing receive a custom quote.
                </p>
              </div>
            )}
          </div>
          <div>
            <SecHead
              title="A plan for the whole group"
              lead="Each trailer supports up to 24 simultaneous players with suitable games. Tell us total attendance and the event timetable so we can quote rotations, longer sessions or additional verified equipment."
            />
            <p className="fine">
              Our Game Coach runs the gaming; your adult organizers remain responsible for
              supervision. No child names or class rosters are needed for a quote.
            </p>
          </div>
        </div>
      </section>
      <section className="sec alt">
        <div className="wrap split">
          <div>
            <SecHead title="One clear plan from enquiry to event day" />
            <ol className="steps">
              {STEPS.map(([t, d]) => (
                <li key={t}>
                  <h3>{t}</h3>
                  <p>{d}</p>
                </li>
              ))}
            </ol>
            <div className="note-box">
              <h3>Add more to your event</h3>
              <p>
                Explore approved inflatables, interactive attractions and event essentials. We
                confirm supplier availability and the complete scope before those items are
                booked.
              </p>
              <Link className="link-btn" to="/rentals">
                Explore Event Rentals
              </Link>
            </div>
          </div>
          {sent ? (
            <div className="enq panel" id="group-quote">
              <div className="enq-ok" role="status">
                <h3>Thanks, {f.name}. We’ve got your request.</h3>
                <p>
                  Our team reviews group quotes during business hours and confirms resources and
                  scope before sending a payable quote.
                </p>
              </div>
            </div>
          ) : (
            <form
              className="enq panel"
              id="group-quote"
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                if (!checkForm(e.currentTarget)) return;
                setErr("");
                setBusy(true);
                const r = await saveGroupQuote({ data: f }).catch(() => ({
                  ok: false as const,
                  error: "Network problem. Please try again.",
                }));
                setBusy(false);
                if (r.ok) setSent(true);
                else setErr(r.error);
              }}
            >
              <h3>Get a custom quote</h3>
              {err && (
                <div className="err-summary" role="alert">
                  {err}
                </div>
              )}
              <div className="formgrid">
                <div className="field">
                  <label htmlFor="g-type">Group type</label>
                  <select id="g-type" value={f.orgType} onChange={set("orgType")}>
                    {orgTypes.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="g-org">Organization</label>
                  <input id="g-org" required value={f.org} onChange={set("org")} />
                </div>
                <div className="field">
                  <label htmlFor="g-name">Full name</label>
                  <input
                    id="g-name"
                    autoComplete="name"
                    required
                    value={f.name}
                    onChange={set("name")}
                  />
                </div>
                <div className="field">
                  <label htmlFor="g-email">Email</label>
                  <input
                    id="g-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={f.email}
                    onChange={set("email")}
                  />
                </div>
                <div className="field">
                  <label htmlFor="g-phone">Phone</label>
                  <input
                    id="g-phone"
                    type="tel"
                    autoComplete="tel"
                    value={f.phone}
                    onChange={set("phone")}
                  />
                </div>
                <div className="field">
                  <label htmlFor="g-date">Event date</label>
                  <input
                    id="g-date"
                    type="date"
                    min={torontoParts(new Date()).date}
                    value={f.date}
                    onChange={set("date")}
                  />
                </div>
                <div className="field">
                  <label htmlFor="g-hours">Hours of gaming</label>
                  <select id="g-hours" value={f.duration} onChange={set("duration")}>
                    <option value="">Not sure yet</option>
                    {rates.map((r) => (
                      <option key={r.hours} value={String(r.hours)}>
                        {r.hours} hours, from {dollars(r.price)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="g-guests">Total attendance</label>
                  <input
                    id="g-guests"
                    type="number"
                    min={1}
                    value={f.guests}
                    onChange={set("guests")}
                  />
                </div>
                <div className="field full">
                  <label htmlFor="g-msg">Message</label>
                  <textarea id="g-msg" rows={3} value={f.message} onChange={set("message")} />
                </div>
              </div>
              <div className="hp" aria-hidden="true">
                <label>
                  Leave this blank
                  <input tabIndex={-1} autoComplete="off" value={f.hp} onChange={set("hp")} />
                </label>
              </div>
              <p className="row-actions">
                <button className="btn btn-lime" type="submit" disabled={busy}>
                  {busy ? "Sending…" : "Send Enquiry"}
                </button>
              </p>
              <p className="fine">
                One request, reviewed by our team. We confirm resources and scope before sending a
                payable quote.
              </p>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
