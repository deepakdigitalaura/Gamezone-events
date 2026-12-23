import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { Crumbs, Lightbox, PackageCards, SecHead, sm, UNITS } from "@/components/site/iz";
import { getTruckCatalog } from "@/lib/truck.functions";

// Ismail's per-trailer page (views/site.js unitPage()), at /gaming-trucks/24-foot and /40-foot.

export const Route = createFileRoute("/gaming-trucks_/$slug")({
  loader: async ({ params }) => {
    const u = UNITS.find((x) => x.slug === params.slug);
    if (!u) throw notFound();
    return { u, catalog: await getTruckCatalog({ data: {} }) };
  },
  head: ({ loaderData }) => {
    const u = loaderData?.u;
    if (!u) return {};
    const title = `The ${u.name} | GameZone Events`;
    return {
      meta: [
        { title },
        {
          name: "description",
          content: `${u.tvs} TVs, up to ${u.capacity} players at once with suitable games, Game Coach and supplied power.`,
        },
        { property: "og:title", content: title },
        { property: "og:image", content: u.img },
      ],
    };
  },
  component: UnitPage,
});

function UnitPage() {
  const { u, catalog } = Route.useLoaderData();
  const other = UNITS.find((x) => x.slug !== u.slug);
  const [main, setMain] = useState(u.gallery[0]!);
  const [zoom, setZoom] = useState(false);

  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["/gaming-trucks", "Gaming Trailers"],
              ["", u.name],
            ]}
          />
          <h1>The {u.name}</h1>
          <p className="lead">{u.desc}</p>
          <div className="row-actions">
            <Link className="btn btn-lime" to="/booking-gaming-trailer">
              Check Availability
            </Link>
            {other && (
              <Link
                className="btn btn-ghost"
                to="/gaming-trucks/$slug"
                params={{ slug: other.slug }}
              >
                See the {other.name}
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap split">
          <div className="unit-gallery">
            <button
              type="button"
              className="zoom main"
              aria-label="Enlarge photo"
              onClick={() => setZoom(true)}
            >
              <img src={main} alt={`Inside the ${u.name}`} width={900} height={600} />
            </button>
            <div className="thumbs">
              {u.gallery.map((p, i) => (
                <button
                  type="button"
                  key={p}
                  aria-label={`Show photo ${i + 1}`}
                  aria-current={p === main ? "true" : undefined}
                  onClick={() => setMain(p)}
                >
                  <img src={sm(p)} alt="" loading="lazy" width={160} height={107} />
                </button>
              ))}
            </div>
          </div>
          <div>
            <h2>What you get</h2>
            <dl className="specs big">
              <div>
                <dt>TVs</dt>
                <dd>{u.tvs}</dd>
              </div>
              <div>
                <dt>Players at once</dt>
                <dd>Up to {u.capacity}</dd>
              </div>
              <div>
                <dt>Trailer</dt>
                <dd>{u.length} ft</dd>
              </div>
            </dl>
            <ul className="ticks">
              <li>Game Coach included</li>
              <li>Climate control for comfortable indoor gaming</li>
              <li>We supply the power</li>
              <li>Up to {u.capacity} simultaneous players with suitable games and layout</li>
            </ul>
            <h3>Parking and power</h3>
            <p className="muted">
              Allow {u.parking}. Tell us about slopes, gates or generator restrictions so we can
              check the site.
            </p>
            <p className="fine">
              You can request this trailer. Your final confirmation identifies the assigned setup.
            </p>
          </div>
        </div>
        <Lightbox
          src={zoom ? main : null}
          alt={`Inside the ${u.name}`}
          onClose={() => setZoom(false)}
        />
      </section>

      <section className="sec alt">
        <div className="wrap">
          <SecHead title="Durations" />
          <PackageCards packages={catalog.ok ? catalog.packages : []} />
        </div>
      </section>
    </>
  );
}
