import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import tourPoster from "@/assets/gz/trailer-tour-poster.jpg";
import tourVideo from "@/assets/gz/trailer-tour.mp4";
import truckNeon from "@/assets/gz/trailer-a-wide.jpg";
import truckVolt from "@/assets/gz/trailer-b-wide.jpg";
import { meta } from "@/components/site/PageHero";
import { money } from "@/lib/pricing";
import { getTruckCatalog } from "@/lib/truck.functions";

// Layout and copy follow the client's approved redesign (gamezoneevent.xo.je/gaming-trucks/).
// Packages and add-ons are the live ones from the database, not the design's sample prices.

export const Route = createFileRoute("/gaming-trucks")({
  head: () =>
    meta(
      "Gaming Trailers",
      "Two climate-controlled gaming trailers, 24 ft and 40 ft, with our own power and a Game Coach on every booking.",
    ),
  component: GamingTrucks,
});

type Catalog = Extract<Awaited<ReturnType<typeof getTruckCatalog>>, { ok: true }>;

// The two real units (owner facts, Dec 16 2026). "XL" is the larger trailer, not a third unit.
// ponytail: which interior photo shows which trailer is inferred (8-screen black interior =
// larger); swap the imports if the owner says otherwise. No exterior photos supplied yet.
const trucks = [
  {
    name: "Smaller trailer",
    sub: "— 24 ft · 6 TVs",
    img: truckVolt,
    alt: "Inside the smaller gaming trailer: bench seating facing the screens",
    text: "Up to {CAP} players gaming at one time. We provide our own power.",
  },
  {
    name: "Larger trailer",
    sub: "— 40 ft · 8 TVs",
    img: truckNeon,
    alt: "Inside the larger gaming trailer: a wall of screens with kids playing",
    text: "Up to {CAP} players gaming at one time. We provide our own power.",
  },
];

/**
 * The client's own phone footage of the trailer interior. It is portrait (576x1024), so it
 * gets a portrait frame rather than being cropped into one of the page's wide boxes — at this
 * size the source is never upscaled. Audio was stripped: autoplay has to be muted anyway.
 */
function TrailerTour() {
  const ref = useRef<HTMLVideoElement>(null);
  // Starts false and is driven only by the element's own play/pause events: a browser that
  // refuses autoplay (or reduced motion below) must not leave the button saying "Pause".
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    // WCAG 2.2.2: a 9s clip on loop is auto-moving content, so it must be stoppable — and it
    // must not start at all for anyone who asked for a still interface.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) ref.current?.pause();
  }, []);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };
  return (
    <div className="tour">
      <div className="tour-frame">
        <video
          ref={ref}
          src={tourVideo}
          poster={tourPoster}
          aria-label="Walkthrough of the gaming trailer interior"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        <button type="button" className="tour-toggle" onClick={toggle}>
          {playing ? "⏸ Pause" : "▶ Play"}
        </button>
      </div>
      <div className="tour-copy">
        <h2>Step inside the trailer</h2>
        <p>
          A walk down the length of the trailer: the wall of screens, the gaming stations and the
          seating. This is the room that comes to your event.
        </p>
        <Link className="btn btn-lime" to="/booking-gaming-trailer">
          Check availability
        </Link>
      </div>
    </div>
  );
}

function GamingTrucks() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  useEffect(() => {
    getTruckCatalog({ data: {} }).then((r) => {
      if (r.ok) setCatalog(r);
    });
  }, []);
  const packages = catalog?.packages ?? [];
  const addons = catalog?.addons ?? [];
  const from = packages.length ? Math.min(...packages.map((p) => p.price)) : null;
  // Staff-editable (Admin → Trailer checkout); both trucks share this value for now.
  const capacity = catalog?.settings.playerCapacity ?? 24;

  return (
    <section className="sec">
      <div className="wrap">
        <div className="sec-head">
          <p className="eyebrow">Gaming Trucks</p>
          <h1 style={{ fontSize: "clamp(1.9rem,4vw,3rem)" }}>Two gaming trailers</h1>
          <p>
            Both trailers are climate-controlled, use our own power and come with a Game Coach.
            Individual games have smaller player limits and use turns; for larger groups we plan
            rotations, extra time or a second trailer. Please allow approximately 3–5 car lengths of
            clear, accessible parking for our truck and trailer together. Requirements vary by the
            assigned setup and location, so tell us about tight access, slopes or parking
            restrictions and we'll confirm suitability before the event.
          </p>
        </div>

        <div className="trucks">
          {trucks.map((t) => (
            <div className="truck" key={t.name}>
              <img src={t.img} alt={t.alt} loading="lazy" />
              <div className="ov">
                <h3>
                  {t.name} <span>{t.sub}</span>
                </h3>
                <p>{t.text.replace("{CAP}", String(capacity))}</p>
                {from !== null && (
                  <Link className="price-from" to="/booking-gaming-trailer">
                    From {money(from)} — book now →
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>

        <TrailerTour />

        <div className="sec-head" id="packages">
          <h2 style={{ fontSize: "1.8rem" }}>Packages — before tax</h2>
          <p>
            All packages include a Game Coach, console gaming, a climate-controlled trailer and up
            to {capacity} players gaming at one time. Travel is calculated from your event address
            and shown before you pay. Extra hours can be added to the 3-hour package at $175 per
            hour, subject to availability.
          </p>
        </div>
        <div className="pkgs">
          {packages.map((p) => {
            const popular = p.minutes === 120;
            return (
              <article key={p.id} className={`pkg${popular ? " pop" : ""}`}>
                {popular && <span className="popflag">Recommended for birthdays</span>}
                <h3>{p.name}</h3>
                <p className="tag">{p.label || p.blurb}</p>
                <div className="amt">{money(p.price)}</div>
                <p className="per">
                  {p.minutes / 60} hours of gaming · up to {capacity} players
                </p>
                <span className="beforetax">Before tax · + travel fee</span>
                <ul>
                  {p.perks.map((k) => (
                    <li key={k}>{k}</li>
                  ))}
                </ul>
                <Link
                  className={`btn ${popular ? "btn-lime" : "btn-cyan"}`}
                  to="/booking-gaming-trailer"
                >
                  Book {p.name}
                </Link>
              </article>
            );
          })}
        </div>

        {addons.length > 0 && (
          <>
            <div className="sec-head" style={{ marginTop: 56 }}>
              <h2 style={{ fontSize: "1.8rem" }}>Add-ons</h2>
              <p>Pick these in step 2 of the booking form.</p>
            </div>
            <div className="gzgrid">
              {addons.map((a) => (
                <div className="card" key={a.id}>
                  <div className="b">
                    <h3>{a.name}</h3>
                    {a.blurb && <div className="meta">{a.blurb}</div>}
                    <div className="price">{money(a.price)}</div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
