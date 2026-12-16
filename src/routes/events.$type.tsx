import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { eventTypes, type Listing } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { PageHero } from "@/components/site/PageHero";
import { ProductCard } from "@/components/site/ProductCard";

export const Route = createFileRoute("/events/$type")({
  loader: ({ params }) => {
    const e = eventTypes.find((x) => x.slug === params.type);
    if (!e) throw notFound();
    return { name: e.name, headline: e.headline, intro: e.intro };
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: `${loaderData.name} Gaming Truck Parties | Game Zone Events` },
          { name: "description", content: loaderData.intro },
          { property: "og:title", content: loaderData.headline },
          { property: "og:description", content: loaderData.intro },
          { property: "og:type", content: "website" },
          { name: "twitter:card", content: "summary_large_image" },
        ]
      : [{ title: "Unavailable" }, { name: "robots", content: "noindex" }],
  }),
  component: EventPage,
});

function EventPage() {
  const { getListing } = useCatalog();
  const { type } = Route.useParams();
  const e = eventTypes.find((x) => x.slug === type)!;
  const recs = e.recommended.map(getListing).filter(Boolean) as Listing[];
  return (
    <>
      <PageHero eyebrow={e.name} title={e.headline} intro={e.intro} />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <div className="mb-8 flex flex-wrap gap-2">
          {eventTypes.map((x) => (
            <Link
              key={x.slug}
              to="/events/$type"
              params={{ type: x.slug }}
              className={`rounded-full border px-4 py-1.5 text-sm ${x.slug === type ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}
            >
              {x.name}
            </Link>
          ))}
        </div>
        <h2 className="mb-6 text-2xl font-bold">Recommended bundle</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {recs.map((l) => (
            <ProductCard key={l.slug} l={l} />
          ))}
        </div>
        <p className="mt-6 text-sm text-muted-foreground">
          Add a gaming truck and get 10% off every extra rental in your booking.
        </p>
        <Link to="/book" className="btn btn-primary mt-6">
          Build this party
        </Link>
      </div>
    </>
  );
}
