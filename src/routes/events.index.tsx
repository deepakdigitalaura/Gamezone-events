import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { eventTypes, inquiryOnly, trucksFirst } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { useCart } from "@/lib/cart";

// Layout and copy follow the client's approved redesign (gamezoneevent.xo.je/events/).
export const Route = createFileRoute("/events/")({
  head: () => ({
    meta: [
      { title: "Event Bundles & Occasions | Game Zone Events" },
      {
        name: "description",
        content:
          "Start with an event bundle — a gaming truck plus our most-loved add-ons — then make it yours.",
      },
      { property: "og:title", content: "Start with a bundle, then make it yours" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EventsIndex,
});

function EventsIndex() {
  const { listings } = useCatalog();
  const { add } = useCart();
  const navigate = useNavigate();
  // The bundle is the two most-booked add-ons, not a hardcoded product list.
  // Only items we can actually add to a cart: the rest go through the inquiry form.
  const bundle = trucksFirst(listings)
    .filter((l) => l.category !== "gaming-trucks" && !inquiryOnly(l))
    .slice(0, 2);

  return (
    <section className="sec">
      <div className="wrap">
        <div className="sec-head">
          <p className="eyebrow">Events</p>
          <h1 style={{ fontSize: "clamp(1.9rem,4vw,3rem)" }}>
            Start with a bundle, then make it yours
          </h1>
          <p>
            Every event bundle pairs a gaming truck with our most-loved add-ons. Book a gaming truck
            and rentals are <strong style={{ color: "var(--lime)" }}>10% off</strong>.
          </p>
        </div>

        {bundle[0] && bundle[1] && (
          <div
            style={{
              background: "var(--panel)",
              border: "1px solid var(--lime)",
              padding: 28,
              marginBottom: 30,
            }}
          >
            <h3 style={{ marginBottom: 8 }}>Recommended bundle · The Full Party</h3>
            <p style={{ color: "var(--gzmuted)", margin: "0 0 20px" }}>
              A gaming truck package plus {bundle[0].name} and {bundle[1].name}. The combination our
              birthday families book most.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-lime"
                onClick={() => {
                  bundle.forEach((l) => add(l.slug, 1));
                  navigate({ to: "/book" });
                }}
              >
                Add the bundle &amp; pick a date
              </button>
              <span style={{ alignSelf: "center", color: "var(--cyan)", fontWeight: 700 }}>
                Rentals 10% off with a truck in your cart
              </span>
            </div>
          </div>
        )}

        <div className="occ">
          {eventTypes.map((e) => (
            <Link key={e.slug} to="/events/$type" params={{ type: e.slug }}>
              <img src={e.image} alt={e.name} loading="lazy" />
              <span className="ov">
                <h3>{e.name}</h3>
                <p>{e.headline}</p>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
