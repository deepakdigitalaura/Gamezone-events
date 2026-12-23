import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { SITE } from "@/components/site/ContentPage";
import { meta } from "@/components/site/PageHero";
import { Crumbs, SecHead } from "@/components/site/iz";
import { listContent } from "@/lib/content.functions";
import { getTravelZones, saveAvailabilityQuote } from "@/lib/truck.functions";
import { checkForm } from "@/lib/form-errors";

// Ismail v2.8.1 serviceAreas(), on our old-site URL. Zones = the yard's flat city fees in the DB
// (same table checkout prices from), grouped by fee; city links go to our migrated city pages.
export const Route = createFileRoute("/locations")({
  loader: async () => {
    const [cities, travel] = await Promise.all([listContent({ data: "city" }), getTravelZones()]);
    return { cities, travel };
  },
  head: () => ({
    ...meta(
      "Service Areas",
      "Gaming trailer travel rates across the GTA and selected Ontario areas, from $75. Your travel is shown before payment.",
    ),
    links: [{ rel: "canonical", href: `${SITE}/locations` }],
  }),
  component: Locations,
});

const titleCase = (s: string) => s.replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const opt = <span className="opt">(optional)</span>;

function Locations() {
  const { cities, travel } = Route.useLoaderData();
  const pages = new Set(cities.map((c) => c.path.slice(1)));
  const byFee = new Map<number, string[]>();
  for (const [name, fee] of Object.entries(travel.flatByCity))
    byFee.set(fee, [...(byFee.get(fee) ?? []), titleCase(name)]);
  const zones = [...byFee].sort((a, b) => a[0] - b[0]);

  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "Service Areas"],
            ]}
          />
          <h1>Find options for your event location</h1>
          <p className="lead">
            GameZone serves the GTA and selected surrounding Ontario areas. Availability and
            delivery depend on the equipment, assigned fulfilment location and route. Travel for
            your address is always shown before payment.
          </p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          {zones.map(([fee, list]) => (
            <div className="zone" key={fee}>
              <div className="zone-h">
                <h2>
                  {list.slice(0, 3).join(", ")}
                  {list.length > 3 ? " and nearby" : ""}
                </h2>
                <p>
                  Travel ${fee}
                  {fee >= travel.longTripFee
                    ? ` · minimum ${travel.longTripMinHours} hours or approved group scope`
                    : ""}
                </p>
              </div>
              <p className="citylist">
                {list.map((c) =>
                  pages.has(slug(c)) ? (
                    <Link key={c} to="/$city" params={{ city: slug(c) }}>
                      {c}
                    </Link>
                  ) : (
                    <span key={c}>{c}</span>
                  ),
                )}
              </p>
            </div>
          ))}
          <div className="split">
            <SecHead
              title="Not listed?"
              lead={`Unlisted Ontario addresses use road-distance pricing ($${travel.perKm.toFixed(2)} per km, minimum $${travel.minimumFee}) after a route check. Long or complex trips go to our logistics team. We never assume travel is free.`}
            />
            <TravelQuote />
          </div>
        </div>
      </section>
    </>
  );
}

function TravelQuote() {
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [err, setErr] = useState("");
  const [ref, setRef] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!checkForm(e.currentTarget)) return;
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();
    setStatus("sending");
    setErr("");
    try {
      const r = await saveAvailabilityQuote({
        data: {
          name: s("name"),
          email: s("email"),
          phone: s("phone"),
          date: f.get("date_flexible") ? "Not sure yet" : s("event_date"),
          eventType: "Travel quote",
          address: `${s("address")}, ${s("city")}`,
          guests: "",
          message: "",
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

  if (status === "done")
    return (
      <div className="enq panel">
        <div className="enq-ok" role="status">
          <h3>Thanks, we’ve got your request.</h3>
          {ref && (
            <p>
              Your reference: <strong>{ref}</strong>
            </p>
          )}
          <p>We’ll check the route and reply with your travel price. Nothing is booked.</p>
        </div>
      </div>
    );

  return (
    <form className="enq panel" id="enq-delivery" noValidate onSubmit={submit}>
      <h3 className="form-title">Request a Travel Quote</h3>
      {err && (
        <div className="err-summary" role="alert">
          {err}
        </div>
      )}
      <div className="formgrid">
        <div className="field">
          <label htmlFor="tq-name">Your name</label>
          <input id="tq-name" name="name" autoComplete="name" required aria-required="true" />
        </div>
        <div className="field">
          <label htmlFor="tq-email">Email</label>
          <input
            id="tq-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-required="true"
          />
        </div>
        <div className="field">
          <label htmlFor="tq-phone">Phone {opt}</label>
          <input id="tq-phone" name="phone" type="tel" autoComplete="tel" />
        </div>
        <div className="field full">
          <label htmlFor="tq-address">Event address</label>
          <input id="tq-address" name="address" maxLength={200} required aria-required="true" />
        </div>
        <div className="field">
          <label htmlFor="tq-city">City</label>
          <input id="tq-city" name="city" required aria-required="true" />
        </div>
        <div className="field">
          <label htmlFor="tq-date">Event date {opt}</label>
          <span className="date-row">
            <input id="tq-date" name="event_date" type="date" min={today} />
            <label className="check small">
              <input type="checkbox" name="date_flexible" value="Not sure yet" /> Not sure yet
            </label>
          </span>
        </div>
        <div className="field full">
          <label className="check">
            <input type="checkbox" name="marketing" value="1" /> Send me occasional offers and event
            ideas. {opt}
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
          {status === "sending" ? "Sending…" : "Request a Travel Quote"}
        </button>
      </p>
      <p className="fine">This sends an enquiry; it does not reserve equipment or take payment.</p>
    </form>
  );
}
