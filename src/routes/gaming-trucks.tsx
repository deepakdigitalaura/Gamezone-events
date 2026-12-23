import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Crumbs,
  dollars,
  FAQS,
  FaqList,
  InclusionNote,
  Lightbox,
  PackageCards,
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

// His fleet records (lib/defaults.js). Capacity is replaced by the staff-editable setting.
const UNITS = [
  {
    name: "24-foot Gaming Trailer",
    length: 24,
    tvs: 6,
    img: "/iz/photo-screens-sm.webp",
    desc: "Six TVs and up to {CAP} simultaneous players with suitable games and layout. Game Coach, climate control and our own power.",
  },
  {
    name: "40-foot Gaming Trailer",
    length: 40,
    tvs: 8,
    img: "/iz/t40-1-sm.webp",
    desc: "Eight TVs for more game choices and up to {CAP} simultaneous players with suitable games and layout. Game Coach, climate control and our own power.",
  },
];

const GALLERY = [
  ["photo-group", "Shared multiplayer games"],
  ["photo-back-wall", "Sports, racing and party games"],
  ["photo-lounge", "Climate-controlled seating"],
  ["photo-screens", "Wall-to-wall screens"],
  ["photo-wide", "Room to spread out"],
  ["photo-two-screens", "Plenty of game choices"],
] as const;

// His extras icons, picked by add-on name since our add-ons are database rows.
const XI: [RegExp, string][] = [
  [
    /soccer/i,
    '<circle cx="12" cy="12" r="9"/><path d="M12 8.5l3.3 2.4-1.3 3.9h-4l-1.3-3.9z"/><path d="M12 8.5V3M15.3 10.9l5.3-1.7M14 14.8l3.3 4.5M10 14.8l-3.3 4.5M8.7 10.9 3.4 9.2"/>',
  ],
  [
    /basket/i,
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18"/><path d="M5.6 5.6c2 2 3.2 4 3.2 6.4s-1.2 4.4-3.2 6.4M18.4 5.6c-2 2-3.2 4-3.2 6.4s1.2 4.4 3.2 6.4"/>',
  ],
  [
    /vr|virtual/i,
    '<path d="M5 7h14a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-3l-2.2-2.4a2.4 2.4 0 0 0-3.6 0L8 17H5a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3z"/><circle cx="7.5" cy="12" r="1.5"/><circle cx="16.5" cy="12" r="1.5"/>',
  ],
  [
    /karaoke/i,
    '<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  ],
  [
    /cornhole/i,
    '<path d="M8 3h8l4 15H4z"/><circle cx="12" cy="7.5" r="1.8"/><path d="M6 18l-1 3M18 18l1 3"/>',
  ],
  [/connect/i, '<rect x="3" y="5" width="18" height="13" rx="2"/><path d="M6 18v3M18 18v3"/>'],
  [/axe/i, '<path d="M15 9 4 20"/><path d="M11 6l3.5-3.5a8 8 0 0 1 7 7L18 13z"/>'],
];
const BUNDLE =
  '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13"/><path d="M12 8c-.8-2.6-2.5-4-4-4a2 2 0 0 0 0 4M12 8c.8-2.6 2.5-4 4-4a2 2 0 0 1 0 4"/>';
const xicon = (name: string) => XI.find(([re]) => re.test(name))?.[1] ?? BUNDLE;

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
              <article className="unit" key={u.name}>
                <Link className="unit-img" to="/booking-gaming-trailer">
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
                  <p className="muted">{u.desc.replace("{CAP}", String(cap))}</p>
                  <div className="row-actions">
                    <Link className="btn btn-lime btn-sm" to="/booking-gaming-trailer">
                      Check Availability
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

      {catalog && catalog.addons.length > 0 && (
        <section className="sec alt">
          <div className="wrap">
            <SecHead title="Optional extras" />
            <div className="xgrid">
              {catalog.addons.map((a) => (
                <article className="xcard" key={a.id}>
                  <span className="xicon-wrap">
                    <svg
                      className="xicon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      dangerouslySetInnerHTML={{ __html: xicon(a.name) }}
                    />
                  </span>
                  <h3>{a.name}</h3>
                  <p className="xprice">{dollars(a.price)}</p>
                  {a.blurb && <p className="xdesc">{a.blurb}</p>}
                  <Link className="btn btn-ghost btn-sm btn-block" to="/booking-gaming-trailer">
                    Configure Upgrade
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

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
