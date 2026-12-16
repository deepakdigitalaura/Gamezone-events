import { createFileRoute, Link } from "@tanstack/react-router";
import { bundles } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { lineTotal, money } from "@/lib/pricing";
import { PageHero, meta } from "@/components/site/PageHero";

export const Route = createFileRoute("/party-packages")({
  head: () =>
    meta(
      "Party Packages",
      "Ready-made party bundles: a Game Zone gaming truck plus bouncers, treats and more in one booking.",
    ),
  component: PartyPackages,
});

function PartyPackages() {
  const { getListing, packages } = useCatalog();

  return (
    <>
      <PageHero
        eyebrow="Party Packages"
        title="Ready-made party bundles"
        intro="A gaming truck plus the extras that go with it. Extras are confirmed by our team before you pay."
      />
      {/* .pkgs/.pkg package cards from the client's approved redesign (src/styles/gamezone.css). */}
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          <p className="woocommerce-info" style={{ marginBottom: 24 }}>
            Sample bundles. Prices shown are estimates: we confirm availability and the final price
            for your date before anything is paid.
          </p>
          <div className="pkgs">
            {bundles.map((b) => {
              const pkg = packages.find((p) => p.id === b.packageId);
              if (!pkg) return null; // package unpublished by staff
              const extras = b.items.flatMap((s) => getListing(s) ?? []);
              const total =
                pkg.price +
                extras.reduce(
                  (s, l) =>
                    s + lineTotal({ unitPrice: l.price, qty: 1, unit: l.unit, hours: pkg.hours }),
                  0,
                );
              return (
                <div key={b.id} className="pkg">
                  <h3>{b.name}</h3>
                  <p className="tag">{b.tagline}</p>
                  <div className="amt">{money(total)}</div>
                  <p className="per">{pkg.hours} hours</p>
                  <p className="beforetax">Before delivery and tax</p>
                  <ul>
                    <li>{pkg.name} gaming truck package</li>
                    {extras.map((l) => (
                      <li key={l.slug}>{l.name}</li>
                    ))}
                  </ul>
                  {/* Bundles include items we don't own, so the whole bundle is quoted by hand. */}
                  <Link to="/inquiry" search={{ bundle: b.id }} className="btn btn-lime">
                    Check availability
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
