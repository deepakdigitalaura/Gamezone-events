import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useCatalog } from "@/lib/use-catalog";
import { meta } from "@/components/site/PageHero";
import izRentals from "@/data/iz-rentals.json";
import { Crumbs, OwnedExtras, PartnerCard, SecHead } from "@/components/site/iz";

// Ismail v2.8.1 rentals page (views/site.js rentals()).

// His list order (lib/grandriver.js); anything not on it goes last.
const IZ_ORDER = new Map(izRentals.map((r, i) => [r.name, i]));
const izRank = (name: string) => IZ_ORDER.get(name) ?? IZ_ORDER.size;

type Search = { cat?: string | undefined; q?: string | undefined };

export const Route = createFileRoute("/rentals/")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
    // `category` = our older links; `cat` = his.
    return { cat: str(s["cat"]) ?? str(s["category"]), q: str(s["q"]) };
  },
  head: () =>
    meta(
      "Inflatables & Event Rentals",
      "Inflatables, concessions, tents and event essentials. Rent one item or several, with or without a gaming trailer, on one event quote.",
    ),
  component: Rentals,
});

function Rentals() {
  const { cat, q = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { listings, categories } = useCatalog();
  const rentals = useMemo(
    () =>
      listings
        .filter((l) => l.category !== "gaming-trucks")
        .sort((a, b) => izRank(a.name) - izRank(b.name)),
    [listings],
  );
  const cats = categories.filter((c) => rentals.some((l) => l.category === c.id));
  const catName = (id: string) => categories.find((c) => c.id === id)?.name;
  const results = rentals.filter(
    (l) =>
      (!cat || l.category === cat) &&
      (!q ||
        `${l.name} ${l.description} ${catName(l.category) ?? ""}`
          .toLowerCase()
          .includes(q.toLowerCase())),
  );
  const set = (p: Search) => navigate({ search: (s) => ({ ...s, ...p }), replace: true });

  return (
    <>
      <section className="page-hero slim">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "Inflatables & Event Rentals"],
            ]}
          />
          <h1>Event rentals for every occasion</h1>
          <p className="lead">
            Rent one item, choose several, or include gaming in a larger event. A gaming trailer is
            optional.
          </p>
        </div>
      </section>
      <section className="sec tight" id="catalogue">
        <div className="wrap">
          <div className="cat-tools">
            <div className="chips-scroll">
              <div className="chips" role="group" aria-label="Filter by category">
                <button
                  type="button"
                  className="chip"
                  aria-pressed={!cat}
                  onClick={() => set({ cat: undefined })}
                >
                  All
                </button>
                {cats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="chip"
                    aria-pressed={cat === c.id}
                    onClick={() => set({ cat: c.id })}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
            <label className="search">
              <span className="sr">Search rentals</span>
              <input
                type="search"
                placeholder="Search rentals"
                value={q}
                onChange={(e) => set({ q: e.target.value || undefined })}
              />
            </label>
          </div>
          {results.length > 0 ? (
            <div className="pgrid">
              {results.map((l) => (
                <PartnerCard key={l.slug} l={l} cat={catName(l.category)} />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>
                No matches for these filters. Try another category, or tell us what you need and
                we’ll look for it.
              </p>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => set({ cat: undefined, q: undefined })}
                >
                  Clear Filters
                </button>
                <Link className="btn btn-text btn-sm" to="/inquiry">
                  Send an Enquiry
                </Link>
              </div>
            </div>
          )}
          <p className="fine">
            Rentals are quoted separately: we confirm availability, delivery, setup and the full
            price before anything is reserved or charged. Travel and HST are shown in your quote.
          </p>
        </div>
      </section>
      <section className="sec alt">
        <div className="wrap">
          <SecHead
            title="Gaming upgrades we own"
            lead="Add these to a gaming trailer booking. Prices are per gaming session."
          />
          <OwnedExtras />
        </div>
      </section>
    </>
  );
}
