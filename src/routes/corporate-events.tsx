import { createFileRoute, Link } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { Crumbs, SecHead } from "@/components/site/iz";
import { GroupForm, GroupPrice, Steps } from "@/components/site/GroupForm";
import { getTruckCatalog } from "@/lib/truck.functions";

export const Route = createFileRoute("/corporate-events")({
  head: () =>
    meta(
      "Corporate Gaming Events",
      "Hosted gaming for team events and company celebrations. From $799 for 2 hours before travel and HST; get a custom quote.",
    ),
  loader: () => getTruckCatalog({ data: { staff: false } }),
  component: Corporate,
});

const USES = [
  ["Team socials", "Shared play and friendly competition."],
  ["Family days", "Activities for different groups."],
  ["Community events", "A rotation plan matched to your schedule."],
];

// Ismail v2.8.1 corporate().
function Corporate() {
  const cat = Route.useLoaderData();
  const rates = cat.ok ? cat.settings.checkout.corporateRates : [];
  return (
    <>
      <section className="page-hero has-img">
        <div className="page-hero-img" style={{ backgroundImage: "url(/iz/corporate.webp)" }} />
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["/groups", "Corporate & Schools"],
              ["", "Corporate Events"],
            ]}
          />
          <h1>Bring your team together through play.</h1>
          <p className="lead">
            Hosted gaming for team events, company celebrations and community gatherings. Tell us
            your schedule, group and venue, and we’ll build a practical event plan.
          </p>
          <div className="row-actions">
            <a className="btn btn-lime" href="#corporate-quote">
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
            <GroupPrice
              rates={rates}
              extraHour={cat.ok ? cat.settings.checkout.corporateExtraHour : 0}
            />
          </div>
          <div>
            <SecHead
              title="A plan for the whole group"
              lead="Each trailer supports up to 24 simultaneous players with suitable games. Tell us total attendance and the event timetable so we can quote rotations, longer sessions or additional verified equipment."
            />
          </div>
        </div>
      </section>
      <section className="sec alt">
        <div className="wrap">
          <SecHead title="Make it fit your event" />
          <div className="use-cases">
            {USES.map(([t, d]) => (
              <article className="use" key={t}>
                <h3>{t}</h3>
                <p>{d}</p>
                <a className="link-btn" href="#corporate-quote">
                  Plan This Event
                </a>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="sec">
        <div className="wrap split">
          <div>
            <SecHead title="One clear plan from enquiry to event day" />
            <Steps
              list={[
                ["Share the brief", "Date, venue, attendance and timetable."],
                ["Review the scoped quote", "Gaming, extras, travel and HST in one quote."],
                ["Confirm payment and resources", "We confirm the crew, trailer and route."],
                ["Receive the event-day plan", "Arrival, access and on-site contact."],
              ]}
            />
            <div className="note-box">
              <h3>Add more to your event</h3>
              <p>
                Explore approved inflatables, interactive attractions and event essentials. We
                confirm supplier availability and the complete scope before those items are booked.
              </p>
              <Link className="link-btn" to="/rentals">
                Explore Event Rentals
              </Link>
            </div>
          </div>
          <GroupForm id="corporate-quote" orgType="Corporate" rates={rates} />
        </div>
      </section>
    </>
  );
}
