import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Crumbs,
  FAQS,
  FaqList,
  InclusionNote,
  Logistics,
  PackageCards,
  SecHead,
  Steps,
  TrailerGallery,
} from "@/components/site/iz";
import { getTruckCatalog } from "@/lib/truck.functions";

// Ismail's approved v2.8.1 birthdays page (views/site.js birthdays()), on our URL
// (/events/birthdays; his /birthdays redirects here) and live trailer packages from the database.

const FAQ_WORDS = ["players", "ages", "food", "adults", "parking", "washroom"];

export const Route = createFileRoute("/events/birthdays")({
  loader: () => getTruckCatalog({ data: {} }),
  head: () => ({
    meta: [
      { title: "Gaming Birthday Parties | GameZone Events" },
      {
        name: "description",
        content:
          "Hosted gaming trailer birthday parties with a Game Coach. 1.5, 2 or 3 hours from $499 before travel and HST; see your full total before payment.",
      },
      { property: "og:title", content: "Gaming Birthday Parties | GameZone Events" },
      { property: "og:image", content: "/iz/photo-group.webp" },
    ],
  }),
  component: Birthdays,
});

function Birthdays() {
  const r = Route.useLoaderData();
  const faqs = FAQS.filter((f) => FAQ_WORDS.some((w) => f.q.toLowerCase().includes(w))).slice(0, 6);
  return (
    <>
      <section className="page-hero has-img">
        <div className="page-hero-img" style={{ backgroundImage: "url(/iz/photo-group.webp)" }} />
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["/events", "Events"],
              ["", "Birthday Parties"],
            ]}
          />
          <h1>A birthday party they can get into.</h1>
          <p className="lead">
            We bring the gaming setup to your event, with a Game Coach to help everyone get started.
            Choose your time, explore optional extras and see the total before payment.
          </p>
          <div className="row-actions">
            <Link
              className="btn btn-lime"
              to="/booking-gaming-trailer"
              search={{ occasion: "Birthday" }}
            >
              Check Birthday Availability
            </Link>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <SecHead title="How it works" />
          <Steps
            list={[
              [
                "Choose a date and gaming time",
                "See open start times and your travel fee for your city.",
              ],
              [
                "Add suitable extras if you want them",
                "Everything is optional, and nothing is pre-selected.",
              ],
              [
                "Review your plan and payment",
                "See the full total with HST, then pay 50% now or in full.",
              ],
              [
                "Receive confirmation and preparation details",
                "Our team checks the crew and route, then confirms.",
              ],
            ]}
          />
        </div>
      </section>

      <section className="sec alt">
        <div className="wrap">
          <SecHead title="Choose your gaming time" />
          <PackageCards packages={r.ok ? r.packages : []} occasion="Birthday" />
          <InclusionNote />
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <SecHead title="Real parties, real trailers" />
          <TrailerGallery n={3} />
        </div>
      </section>

      <section className="sec alt">
        <div className="wrap split">
          <Logistics />
          <div>
            <FaqList faqs={faqs} />
          </div>
        </div>
      </section>
    </>
  );
}
