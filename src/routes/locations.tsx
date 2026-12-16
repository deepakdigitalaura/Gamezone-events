import { createFileRoute, Link } from "@tanstack/react-router";
import { SITE } from "@/components/site/ContentPage";
import { PageHero, meta } from "@/components/site/PageHero";
import { listContent } from "@/lib/content.functions";

// Hub linking every city page, so none of them is orphaned (the old site linked them from its menu).
export const Route = createFileRoute("/locations")({
  loader: () => listContent({ data: "city" }),
  head: () => ({
    ...meta(
      "Locations We Serve",
      "Gaming truck parties across Toronto, the GTA, Hamilton, Niagara and Simcoe County.",
    ),
    links: [{ rel: "canonical", href: `${SITE}/locations` }],
  }),
  component: Locations,
});

function Locations() {
  const cities = [...Route.useLoaderData()].sort((a, b) =>
    (a.name ?? a.path).localeCompare(b.name ?? b.path),
  );
  return (
    <>
      <PageHero eyebrow="Service area" title="Locations we serve" />
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          <div className="filters" style={{ flexWrap: "wrap" }}>
            {cities.map((c) => (
              <Link
                key={c.path}
                to="/$city"
                params={{ city: c.path.slice(1) }}
                className="chip"
                style={{ textDecoration: "none" }}
              >
                {c.name ?? c.path.slice(1)}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
