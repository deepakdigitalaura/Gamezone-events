import { createFileRoute, Link } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { Crumbs } from "@/components/site/iz";
import { GroupPrice, Steps } from "@/components/site/GroupForm";
import { getTruckCatalog } from "@/lib/truck.functions";

export const Route = createFileRoute("/groups")({
  head: () =>
    meta(
      "Corporate & School Gaming Events",
      "Hosted gaming for teams, schools and camps with rotation plans. Get a custom quote.",
    ),
  loader: () => getTruckCatalog({ data: { staff: false } }),
  component: Groups,
});

// Ismail v2.8.1 groupsHub() (/corporate-schools there). Rates from Admin → Trailer checkout.
function Groups() {
  const cat = Route.useLoaderData();
  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "Corporate & Schools"],
            ]}
          />
          <h1>Gaming for teams, schools and camps</h1>
          <p className="lead">
            Hosted gaming with rotation plans, invoices and a clear event-day plan. Every group
            event is scoped and quoted by our team.
          </p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          <div className="route-cards">
            <Link className="route-card" to="/corporate-events">
              <img src="/iz/corporate.webp" alt="" loading="lazy" width={600} height={400} />
              <span>
                <h3>Corporate events</h3>
                <p>Team socials, family days and company celebrations.</p>
                <b>Plan a corporate event</b>
              </span>
            </Link>
            <Link className="route-card" to="/schools-camps">
              <img src="/iz/photo-lounge.webp" alt="" loading="lazy" width={600} height={400} />
              <span>
                <h3>Schools &amp; camps</h3>
                <p>Reward days, fun fairs and camp highlights with group rotations.</p>
                <b>Plan a school or camp event</b>
              </span>
            </Link>
          </div>
          <div className="split hub-split">
            <GroupPrice
              rates={cat.ok ? cat.settings.checkout.corporateRates : []}
              extraHour={cat.ok ? cat.settings.checkout.corporateExtraHour : 0}
            />
            <div>
              <Steps
                list={[
                  ["Share the brief", "Date, venue, attendance and timetable."],
                  ["Review the scoped quote", "Gaming, extras, travel and HST."],
                  ["Confirm", "Payment and resources confirmed."],
                  ["Event day", "Arrival, access and on-site plan."],
                ]}
              />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
