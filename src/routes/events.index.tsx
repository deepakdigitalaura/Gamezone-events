import { createFileRoute, Link } from "@tanstack/react-router";
import { Crumbs } from "@/components/site/iz";

// Ismail's approved v2.8.1 events hub (views/site.js events()), on our URLs.

export const Route = createFileRoute("/events/")({
  head: () => ({
    meta: [
      { title: "Events | GameZone Events" },
      {
        name: "description",
        content:
          "Find the right gaming setup for birthdays, corporate events, schools and camps, community celebrations and graduations.",
      },
      { property: "og:title", content: "Find the right setup for your event | GameZone Events" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EventsIndex,
});

type Card = { title: string; desc: string; img: string; cta: string } & (
  | { to: "/events/birthdays" | "/corporate-events" | "/schools-camps" | "/partner-gaming" }
  | { to: "/build-your-event"; occasion: string }
);

const CARDS: Card[] = [
  {
    to: "/events/birthdays",
    title: "Birthdays",
    desc: "Book online and see your total first.",
    img: "photo-group-sm",
    cta: "See Birthdays",
  },
  {
    to: "/corporate-events",
    title: "Corporate",
    desc: "Team events with a custom quote.",
    img: "corporate",
    cta: "See Corporate",
  },
  {
    to: "/schools-camps",
    title: "Schools & Camps",
    desc: "Rotations built around your timetable.",
    img: "photo-lounge-sm",
    cta: "See Schools & Camps",
  },
  {
    to: "/build-your-event",
    occasion: "Community event",
    title: "Community & celebrations",
    desc: "Gaming rotations plus partner attractions.",
    img: "photo-back-wall-sm",
    cta: "Request an Event Plan",
  },
  {
    to: "/build-your-event",
    occasion: "Graduation",
    title: "Graduations & youth groups",
    desc: "A shared celebration sized for your group.",
    img: "photo-screens-sm",
    cta: "Request an Event Plan",
  },
  {
    to: "/partner-gaming",
    title: "Partner gaming",
    desc: "Extra gaming capacity, quote only.",
    img: "photo-wide-sm",
    cta: "See Partner gaming",
  },
];

function EventsIndex() {
  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "Events"],
            ]}
          />
          <h1>Find the right setup for your event</h1>
          <p className="lead">Start with gaming or tell us the wider plan.</p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          <div className="route-grid">
            {CARDS.map((c) => {
              const inner = (
                <>
                  <img src={`/iz/${c.img}.webp`} alt="" loading="lazy" width={600} height={400} />
                  <span>
                    <h3>{c.title}</h3>
                    <p>{c.desc}</p>
                    <b>{c.cta}</b>
                  </span>
                </>
              );
              return "occasion" in c ? (
                <Link
                  key={c.title}
                  className="route-card"
                  to={c.to}
                  search={{ occasion: c.occasion }}
                >
                  {inner}
                </Link>
              ) : (
                <Link key={c.title} className="route-card" to={c.to}>
                  {inner}
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
