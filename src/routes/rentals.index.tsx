import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { trucksFirst } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { ProductCard, TrailerCard } from "@/components/site/ProductCard";
import { meta } from "@/components/site/PageHero";

// Layout, classes and copy follow the client's approved redesign (gamezoneevent.xo.je/rentals/).

type Search = {
  category?: string | undefined;
  q?: string | undefined;
  sort?: "recommended" | "price-asc" | "price-desc" | "rating" | undefined;
};

export const Route = createFileRoute("/rentals/")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    // Unknown ids fall back to "all" in the page; categories come from the database.
    category: typeof s["category"] === "string" ? s["category"] : undefined,
    q: typeof s["q"] === "string" ? s["q"] : undefined,
    sort: ["price-asc", "price-desc", "rating"].includes(s["sort"] as string)
      ? (s["sort"] as Search["sort"])
      : undefined,
  }),
  head: () =>
    meta(
      "Party Rentals",
      "Browse gaming trucks, inflatables, concessions, photo booths, tents and more for your GTA event.",
    ),
  component: Rentals,
});

const sortLabels: Record<NonNullable<Search["sort"]>, string> = {
  recommended: "Sort: Most popular",
  "price-asc": "Price: Low to high",
  "price-desc": "Price: High to low",
  rating: "Top rated",
};

function Rentals() {
  const { category, q = "", sort = "recommended" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { listings, categories, getCategory } = useCatalog();
  const current = category ? getCategory(category) : undefined;
  const results = useMemo(() => {
    let r = listings.filter(
      (l) =>
        (!current || l.category === current.id) &&
        (!q || `${l.name} ${l.short}`.toLowerCase().includes(q.toLowerCase())),
    );
    if (sort === "price-asc") r = [...r].sort((a, b) => a.price - b.price);
    else if (sort === "price-desc") r = [...r].sort((a, b) => b.price - a.price);
    else if (sort === "rating") r = [...r].sort((a, b) => b.rating - a.rating);
    return trucksFirst(r);
  }, [current, q, sort, listings]);
  const trailer =
    (!current || current.id === "gaming-trucks") &&
    (!q || "gaming trailer truck video games".includes(q.toLowerCase()));

  return (
    <section className="sec">
      <div className="wrap">
        <div className="sec-head">
          <p className="eyebrow">Rentals</p>
          <h1 style={{ fontSize: "clamp(1.9rem,4vw,3rem)" }}>
            Everything for the party, in one cart
          </h1>
          <p>
            Gaming trucks plus rentals — delivered together, checked out together. Rentals are{" "}
            <strong style={{ color: "var(--lime)" }}>10% off</strong> when a gaming truck booking is
            in your cart.
          </p>
        </div>

        <div className="filters">
          <input
            type="search"
            placeholder="Search rentals — try “tent” or “cotton candy”"
            aria-label="Search rentals"
            value={q}
            onChange={(e) =>
              navigate({ search: (p) => ({ ...p, q: e.target.value || undefined }), replace: true })
            }
          />
          <select
            aria-label="Sort rentals"
            value={sort}
            onChange={(e) =>
              navigate({ search: (p) => ({ ...p, sort: e.target.value as Search["sort"] }) })
            }
          >
            {Object.entries(sortLabels).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="filters">
          <Link
            to="/rentals"
            search={{ q, sort }}
            className={`chip${!current ? " on" : ""}`}
            role="button"
          >
            All
          </Link>
          {categories.map((c) => (
            <Link
              key={c.id}
              to="/rentals"
              search={{ category: c.id, q, sort }}
              className={`chip${category === c.id ? " on" : ""}`}
              role="button"
            >
              {c.name}
            </Link>
          ))}
        </div>

        {results.length === 0 && !trailer ? (
          <div className="empty">
            No rentals match your search.{" "}
            <Link to="/rentals" className="btn btn-lime btn-sm" style={{ marginLeft: 10 }}>
              Clear search &amp; filters
            </Link>
          </div>
        ) : (
          <div className="gzgrid">
            {trailer && <TrailerCard />}
            {results.map((l) => (
              <ProductCard key={l.slug} l={l} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
