import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Crumbs,
  FAQS,
  FaqList,
  InclusionNote,
  Lightbox,
  OwnedExtras,
  PackageCards,
  sm,
  UNITS,
  SecHead,
} from "@/components/site/iz";
import { getTruckCatalog } from "@/lib/truck.functions";

// Ismail's approved v2.8.1 trailers page (views/site.js trailers()), on our URL and live data:
// packages, add-ons and player capacity come from the trailer catalogue in the database.

export const Route = createFileRoute("/gaming-trucks")({
  loader: () => getTruckCatalog({ data: {} }),
  head: () => ({
    meta: [
      { title: "Gaming Trailer Parties in Ontario | GameZone Events" },
      {
        name: "description",
        content:
          "Two hosted gaming trailers (6 or 8 TVs, up to 24 players at once) with a Game Coach and supplied power. From $499 before travel and HST.",
      },
      { property: "og:title", content: "Gaming Trailer Parties in Ontario | GameZone Events" },
      { property: "og:image", content: "/iz/t40-1.webp" },
    ],
  }),
  component: GamingTrucks,
});

const GALLERY = [
  ["photo-group", "Shared multiplayer games"],
  ["photo-back-wall", "Sports, racing and party games"],
  ["photo-lounge", "Climate-controlled seating"],
  ["photo-screens", "Wall-to-wall screens"],
  ["photo-wide", "Room to spread out"],
  ["photo-two-screens", "Plenty of game choices"],
] as const;

const FAQ_WORDS = ["players", "parking", "electricity", "trailer", "consoles"];

function GamingTrucks() {
  const r = Route.useLoaderData();
  const catalog = r.ok ? r : null;
  const cap = catalog?.settings.playerCapacity ?? 24;
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  const faqs = FAQS.filter((f) => FAQ_WORDS.some((w) => f.q.toLowerCase().includes(w))).slice(0, 6);

  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["/gaming-trucks", "Gaming Trailers"],
            ]}
          />
          <h1>Your gaming party, delivered.</h1>
          <p className="lead">
            Choose your gaming time, tell us where you’re celebrating and we’ll check a suitable
            trailer and crew.
          </p>
          <div className="row-actions">
            <Link className="btn btn-lime" to="/booking-gaming-trailer">
              Book a Gaming Trailer
            </Link>
            <a className="btn btn-ghost" href="#packages">
              View Packages
            </a>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <SecHead
            title="Two trailers. Room for your whole group."
            lead="Both include a Game Coach and supplied power. More screens offer more game choices; not every title supports the same number of players."
          />
          <div className="units">
            {UNITS.map((u) => (
              <article className="unit" key={u.slug}>
                <Link className="unit-img" to="/gaming-trucks/$slug" params={{ slug: u.slug }}>
                  <img
                    src={u.img}
                    alt={`Inside the ${u.name}`}
                    loading="lazy"
                    width={800}
                    height={450}
                  />
                </Link>
                <div className="unit-b">
                  <h3>{u.name}</h3>
                  <dl className="specs">
                    <div>
                      <dt>TVs</dt>
                      <dd>{u.tvs}</dd>
                    </div>
                    <div>
                      <dt>Players at once</dt>
                      <dd>Up to {cap}</dd>
                    </div>
                    <div>
                      <dt>Length</dt>
                      <dd>{u.length} ft</dd>
                    </div>
                  </dl>
                  <p className="muted">{u.desc}</p>
                  <div className="row-actions">
                    <Link className="btn btn-lime btn-sm" to="/booking-gaming-trailer">
                      Check Availability
                    </Link>
                    <Link
                      className="btn btn-ghost btn-sm"
                      to="/gaming-trucks/$slug"
                      params={{ slug: u.slug }}
                    >
                      View Trailer
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <div className="note-box">
            <h3>Plenty of choice for smaller parties, too</h3>
            <p>
              Smaller groups can spread out across different screens, and adults can join within the
              agreed capacity. Tell us your group size and favourite games so we can plan suitable
              options. More than {cap} players at once?{" "}
              <Link to="/groups">Plan a larger event</Link>.
            </p>
          </div>
        </div>
      </section>

      <section className="sec alt">
        <div className="wrap">
          <SecHead title="Inside the trailers" />
          <div className="gallery">
            {GALLERY.map(([f, c]) => (
              <figure key={f}>
                <button
                  type="button"
                  className="zoom"
                  aria-label={`Enlarge photo: ${c}`}
                  onClick={() =>
                    setZoom({ src: `/iz/${f}.webp`, alt: `${c} inside a GameZone trailer` })
                  }
                >
                  <img
                    src={`/iz/${f}-sm.webp`}
                    alt={`${c} inside a GameZone trailer`}
                    loading="lazy"
                    width={640}
                    height={427}
                  />
                </button>
                <figcaption>{c}</figcaption>
              </figure>
            ))}
          </div>
          <Lightbox src={zoom?.src ?? null} alt={zoom?.alt ?? ""} onClose={() => setZoom(null)} />
        </div>
      </section>

      <section className="sec fx fx-1">
        <div className="wrap">
          <SecHead title="Choose your gaming time" />
          <PackageCards packages={catalog?.packages ?? []} />
          <InclusionNote />
        </div>
      </section>

      <section className="sec alt">
        <div className="wrap">
          <SecHead title="Optional extras" />
          <OwnedExtras />
        </div>
      </section>

      <section className="sec">
        <div className="wrap split">
          <div className="logistics">
            <h2>A little space, a lot of gaming</h2>
            <p>
              Allow approximately 3–5 car lengths for our truck and trailer together. Tell us about
              slopes, gates, access or generator restrictions so we can check the site. We provide
              gaming power; you arrange venue and parking permission.
            </p>
          </div>
          <div>
            <FaqList faqs={faqs} />
          </div>
        </div>
      </section>
    </>
  );
}
