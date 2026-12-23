import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import izRentals from "@/data/iz-rentals.json";
import { useCatalog } from "@/lib/use-catalog";
import { getTruckCatalog } from "@/lib/truck.functions";
import {
  Bento,
  dollars,
  FAQS,
  FaqList,
  InclusionNote,
  PackageCards,
  PartnerCard,
  PlannerForm,
  RatingBadge,
  SecHead,
} from "@/components/site/iz";

// Ismail's approved v2.8.1 home (views/site.js home()), on our live data: packages from the
// trailer catalogue, rentals from the listings table, availability through our own popup.

export const Route = createFileRoute("/")({
  loader: () => getTruckCatalog({ data: {} }),
  head: () => ({
    meta: [
      { title: "Gaming Trailer Parties & Event Rentals | GameZone Events" },
      {
        name: "description",
        content:
          "Hosted gaming trailer parties with a Game Coach, climate control and power supplied. See prices, travel and HST before you pay.",
      },
      { property: "og:title", content: "Gaming Trailer Parties & Event Rentals | GameZone Events" },
      { property: "og:image", content: "/iz/hero-wide.webp" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

// His availability-card event types, mapped to our lead/event values.
const OCCASIONS = [
  { label: "Private Party", value: "Birthday" },
  { label: "Corporate", value: "Corporate event" },
  { label: "Schools & Camps", value: "School event" },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** His home video: tall cut on phones, skipped for reduced motion / data saver; poster stays if blocked. */
function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const v = ref.current;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!v || matchMedia("(prefers-reduced-motion: reduce)").matches || conn?.saveData) return;
    const tall = matchMedia("(max-width: 760px)").matches;
    if (tall) v.poster = "/iz/hero-tall.webp";
    v.src = tall ? "/iz/hero-tall-v2.mp4" : "/iz/hero-wide-v2.mp4";
    v.play()?.catch(() => undefined);
  }, []);
  return (
    <video
      ref={ref}
      className={`hero-video${ready ? " ready" : ""}`}
      muted
      loop
      playsInline
      preload="none"
      poster="/iz/hero-wide.webp"
      onPlaying={() => setReady(true)}
    />
  );
}

function Index() {
  const cat = Route.useLoaderData();
  const packages = cat.ok ? cat.packages.filter((p) => [90, 120, 180].includes(p.minutes)) : [];
  const capacity = cat.ok ? (cat.settings.playerCapacity ?? 24) : 24;
  const fromPrice = packages.length ? Math.min(...packages.map((p) => p.price)) : 499;
  const { listings, categories } = useCatalog();
  const catName = (id: string) => categories.find((c) => c.id === id)?.name;

  // His featured flags (1 = large attractions, 2 = family rentals), matched to our rows by name.
  const [big, fam] = useMemo(() => {
    const pick = (f: number) =>
      izRentals
        .filter((r) => r.featured === f)
        .flatMap((r) => listings.filter((l) => norm(l.name) === norm(r.name)).slice(0, 1));
    return [pick(1), pick(2)];
  }, [listings]);
  // His famCat: the category with the most family rentals.
  const famCat = useMemo(() => {
    const n: Record<string, number> = {};
    fam.forEach((l) => (n[l.category] = (n[l.category] ?? 0) + 1));
    return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [fam]);

  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <section className="hero">
        <div className="hero-media" aria-hidden="true">
          <HeroVideo />
        </div>
        <div className="hero-shade" />
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <h1>
              Gaming <span className="hl">parties.</span> At your door.
            </h1>
            <p className="lead">
              Mobile gaming parties for birthdays, schools and corporate events—with a Game Coach,
              climate-controlled trailers and power supplied.
            </p>
            <div className="row-actions">
              <Link className="btn btn-lime" to="/booking-gaming-trailer">
                Book a Gaming Trailer
              </Link>
              <a className="btn btn-text" href="#attractions">
                Plan a Larger Event
              </a>
            </div>
            <p className="hero-price">From {dollars(fromPrice)} before travel and HST</p>
          </div>
          {/* His flow: plain GET to the booking page (?occasion&date&hours&city), no popup. */}
          <form
            className="avail"
            action="/booking-gaming-trailer"
            method="get"
            aria-labelledby="avail-h"
          >
            <h2 id="avail-h">Find your gaming party</h2>
            <div className="avail-grid">
              <div className="field full">
                <label htmlFor="av-type">Event type</label>
                <select id="av-type" name="occasion">
                  {OCCASIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="av-date">Event date</label>
                <input id="av-date" type="date" name="date" min={today} required />
              </div>
              <div className="field">
                <label htmlFor="av-hours">Duration</label>
                <select id="av-hours" name="hours" defaultValue="2">
                  {packages.map((p) => (
                    <option key={p.id} value={p.minutes / 60}>
                      {p.minutes / 60} hours · {dollars(p.price)}
                    </option>
                  ))}
                  <option value="4">More time (4+ hours)</option>
                </select>
              </div>
              <div className="field full">
                <label htmlFor="av-city">City or postal code</label>
                <input
                  id="av-city"
                  name="city"
                  autoComplete="postal-code"
                  placeholder="e.g. Mississauga or L5B"
                  required
                />
              </div>
            </div>
            <button className="btn btn-lime btn-block" type="submit">
              Check Availability
            </button>
            <p className="fine">Travel and your complete total are shown before payment.</p>
          </form>
        </div>
      </section>

      <section className="benefits fx-edge" aria-label="What every booking includes">
        <div className="wrap benefit-grid">
          <div>
            <h3>Game Coach included</h3>
            <p>Friendly help with games and player rotations.</p>
          </div>
          <div>
            <h3>Up to {capacity} players at once</h3>
            <p>With suitable games and layout; individual titles vary.</p>
          </div>
          <div>
            <h3>Climate controlled</h3>
            <p>Comfortable indoor gaming, with access and weather checks where needed.</p>
          </div>
          <div>
            <h3>Power supplied</h3>
            <p>We bring the power for gaming. Tell us about venue restrictions.</p>
          </div>
        </div>
      </section>

      <section className="sec fx fx-1">
        <div className="wrap">
          <SecHead title="Choose your gaming time" />
          {packages.length ? (
            <PackageCards packages={packages} />
          ) : (
            <p>
              Packages couldn't load just now. Call (437) 775-6910 or{" "}
              <Link to="/booking-gaming-trailer">open the booking page</Link>.
            </p>
          )}
          <InclusionNote />
        </div>
      </section>

      <section className="sec alt fx fx-2">
        <div className="wrap">
          <div className="proof-head">
            <SecHead
              title="See the party setup"
              lead="A real look inside our trailers: wall-to-wall screens, shared games and room for the group."
            />
            <Link className="btn btn-ghost" to="/gaming-trucks">
              Meet Our Trailers
            </Link>
          </div>
          <Bento />
          <div className="proof-reviews">
            <RatingBadge cls="big" />
            <div className="rating-copy">
              <h3>Parents and party hosts rate us 5 stars</h3>
              <p className="muted">
                Every party includes a Game Coach, climate control and power supplied by us.
              </p>
              <div className="row-actions">
                <Link className="btn btn-lime btn-sm" to="/booking-gaming-trailer">
                  Book a Gaming Trailer
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {big.length > 0 && (
        <section className="sec fx fx-4 fx-edge" id="attractions">
          <div className="wrap">
            <div className="proof-head">
              <SecHead
                title="Large attractions for bigger events"
                lead="From company family days and school fairs to community festivals and larger celebrations, choose one attraction or build a complete event. A gaming trailer is optional."
              />
              <Link className="btn btn-ghost hide-sm" to="/rentals" hash="catalogue">
                View All Attractions
              </Link>
            </div>
            <div className="chips-scroll">
              <div className="chips" role="group" aria-label="Rental categories">
                <Link className="chip" to="/rentals" hash="catalogue">
                  All
                </Link>
                {categories
                  .filter(
                    (c) => c.id !== "gaming-trucks" && listings.some((l) => l.category === c.id),
                  )
                  .map((c) => (
                    <Link
                      key={c.id}
                      className="chip"
                      to="/rentals"
                      search={{ cat: c.id }}
                      hash="catalogue"
                    >
                      {c.name}
                    </Link>
                  ))}
              </div>
            </div>
            <div className="pgrid">
              {big.map((l) => (
                <PartnerCard key={l.slug} l={l} cat={catName(l.category)} />
              ))}
            </div>
            <p className="center-actions">
              <Link className="btn btn-lime" to="/rentals" hash="catalogue">
                View All Attractions
              </Link>
            </p>
            <p className="fine center">
              Attractions are supplied by our partner Grand River Party Rentals and quoted with your
              event. Nothing is reserved or charged until you accept your quote.
            </p>
          </div>
        </section>
      )}

      {fam.length > 0 && (
        <section className="sec alt fx fx-3" id="family-rentals">
          <div className="wrap">
            <div className="proof-head">
              <SecHead
                title="Family party rentals"
                lead="Bounce combos, toddler play and party extras for smaller celebrations. Rent one on its own or add it to a gaming party."
              />
              <Link
                className="btn btn-ghost hide-sm"
                to="/rentals"
                search={famCat ? { cat: famCat } : {}}
                hash="catalogue"
              >
                View Family Rentals
              </Link>
            </div>
            <div className="pgrid pgrid-4">
              {fam.map((l) => (
                <PartnerCard key={l.slug} l={l} cat={catName(l.category)} />
              ))}
            </div>
            <p className="center-actions show-sm">
              <Link
                className="btn btn-ghost"
                to="/rentals"
                search={famCat ? { cat: famCat } : {}}
                hash="catalogue"
              >
                View Family Rentals
              </Link>
            </p>
          </div>
        </section>
      )}

      <section className="sec fx fx-2b" id="build-event">
        <div className="wrap split">
          <div>
            <SecHead
              title="Build your event with us"
              lead="Tell us your date, location and what you have in mind. We’ll help put together a suitable plan. No need to know every detail yet."
            />
            <ul className="ticks">
              <li>One enquiry for gaming and partner rentals</li>
              <li>We check dates, delivery and setup together</li>
              <li>No payment until you approve a quote</li>
            </ul>
          </div>
          <PlannerForm />
        </div>
      </section>

      <section className="sec">
        <div className="wrap route-cards">
          <Link className="route-card" to="/rentals">
            <img
              src="/iz/rentals/dragon-castle-combo.jpg"
              alt=""
              loading="lazy"
              width={600}
              height={400}
            />
            <span>
              <h3>Inflatables &amp; Event Rentals</h3>
              <p>
                Mechanical bull, climbing wall, obstacle courses, bouncers and more for your event
                quote.
              </p>
              <b>Browse rentals</b>
            </span>
          </Link>
          <Link className="route-card" to="/groups">
            <img src="/iz/corporate.webp" alt="" loading="lazy" width={600} height={400} />
            <span>
              <h3>Corporate &amp; Schools</h3>
              <p>Team events, school days and camps from $799 for 2 hours.</p>
              <b>Plan a group event</b>
            </span>
          </Link>
        </div>
      </section>

      <section className="sec alt fx fx-3 fx-soft">
        <div className="wrap faq-wrap">
          <SecHead title="Good to know" />
          <FaqList faqs={FAQS.filter((f) => f.home).slice(0, 7)} />
          <p className="row-actions">
            <Link className="btn btn-ghost btn-sm" to="/faq">
              View All FAQs
            </Link>
            <Link className="btn btn-text btn-sm" to="/locations">
              See service areas
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
