import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { torontoParts } from "@/lib/utils";
import { PageHero, meta } from "@/components/site/PageHero";
import { getTruckCatalog, saveGroupQuote } from "@/lib/truck.functions";
import { money } from "@/lib/pricing";

export const Route = createFileRoute("/groups")({
  head: () =>
    meta(
      "Schools, Corporate & Groups",
      "Gaming truck events for schools, corporate teams, churches, camps and community groups. Request a quote.",
    ),
  loader: () => getTruckCatalog({ data: { staff: false } }),
  component: Groups,
});

const orgTypes = ["School", "Corporate", "Church", "Camp", "Community group", "Other"];

// Form shell/classes follow the client's approved redesign (src/styles/gamezone.css).
function Groups() {
  const cat = Route.useLoaderData();
  // Admin → Trailer checkout → School & corporate starting rates. No rates if the catalog failed.
  const rates = cat.ok ? cat.settings.checkout.corporateRates : [];
  const extraHour = cat.ok ? cat.settings.checkout.corporateExtraHour : 0;
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    orgType: "",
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
      <PageHero
        eyebrow="Schools, Corporate & Groups"
        title="Events for schools, teams and groups"
        intro="Reward days, fun fairs, team building, camps and church events. Tell us about your group and we'll put together a quote."
      />
      {rates.length > 0 && (
        <section className="sec" style={{ paddingTop: 10, paddingBottom: 10 }}>
          <div className="wrap">
            <h2>Starting rates</h2>
            <p className="tag" style={{ margin: "8px 0 20px" }}>
              Before travel and HST. Your quote confirms the scope, attendance, rotations and
              staffing.
              {extraHour > 0 && <> Each additional hour is {money(extraHour)}.</>}
            </p>
            <div
              className="pkgs"
              style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}
            >
              {rates.map((r) => (
                <article key={r.hours} className="pkg">
                  <h3>{r.hours} hours</h3>
                  <div className="amt">{money(r.price)}</div>
                  <span className="beforetax">Starting rate · + travel · + HST</span>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          {sent ? (
            <div className="gzb-thanks">
              <h2>Thanks, {f.name}!</h2>
              <p>
                Thanks for reaching out! We&apos;ve received your enquiry and will be in touch
                shortly. Enquiries received outside business hours may be answered the next business
                day. Larger event quotes are reviewed during business hours.
              </p>
            </div>
          ) : (
            <form
              className="gzb-panel"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!f.orgType || !f.name || !/^\S+@\S+\.\S+$/.test(f.email)) {
                  setErr("Please choose a group type and enter your name and a valid email.");
                  return;
                }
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
              <div className="formgrid">
                <label className="gzfield">
                  <span>Group type</span>
                  <select className="field" value={f.orgType} onChange={set("orgType")}>
                    <option value="">Choose…</option>
                    {orgTypes.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label className="gzfield">
                  <span>Organization</span>
                  <input className="field" value={f.org} onChange={set("org")} />
                </label>
                <label className="gzfield">
                  <span>Your name</span>
                  <input className="field" value={f.name} onChange={set("name")} />
                </label>
                <label className="gzfield">
                  <span>Email</span>
                  <input className="field" type="email" value={f.email} onChange={set("email")} />
                </label>
                <label className="gzfield">
                  <span>Phone</span>
                  <input className="field" type="tel" value={f.phone} onChange={set("phone")} />
                </label>
                <label className="gzfield">
                  <span>Event date (if known)</span>
                  <input
                    className="field"
                    type="date"
                    min={torontoParts(new Date()).date}
                    value={f.date}
                    onChange={set("date")}
                  />
                </label>
                <label className="gzfield">
                  <span>Event length</span>
                  <select className="field" value={f.duration} onChange={set("duration")}>
                    <option value="">Not sure yet</option>
                    {rates.map((r) => (
                      <option key={r.hours} value={String(r.hours)}>
                        {r.hours} hours — from {money(r.price)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="gzfield">
                  <span>Number of participants</span>
                  <input
                    className="field"
                    type="number"
                    min={1}
                    value={f.guests}
                    onChange={set("guests")}
                  />
                </label>
                <label className="gzfield full">
                  <span>Tell us about your event</span>
                  <textarea
                    className="field"
                    style={{ minHeight: 128 }}
                    value={f.message}
                    onChange={set("message")}
                  />
                </label>
                {/* Honeypot: hidden from people and screen readers; bots fill it. */}
                <div
                  aria-hidden
                  style={{
                    position: "absolute",
                    left: -9999,
                    width: 0,
                    height: 0,
                    overflow: "hidden",
                  }}
                >
                  <label>
                    Leave this blank
                    <input tabIndex={-1} autoComplete="off" value={f.hp} onChange={set("hp")} />
                  </label>
                </div>
                {err && (
                  <p className="required full" role="alert">
                    {err}
                  </p>
                )}
              </div>
              <button className="btn btn-lime" style={{ marginTop: 20 }} disabled={busy}>
                {busy ? "Sending…" : "Request a quote"}
              </button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
