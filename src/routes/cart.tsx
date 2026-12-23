import { createFileRoute, Link } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useCatalog } from "@/lib/use-catalog";
import { useSuggestions } from "@/lib/recommend";
import { useCart } from "@/lib/cart";
import { money } from "@/lib/pricing";
import { OrderSummary } from "@/components/site/OrderSummary";
import { ProductCard } from "@/components/site/ProductCard";
import { meta } from "@/components/site/PageHero";
import { Crumbs, SecHead } from "@/components/site/iz";

// Ismail v2.8.1 cart() look (crumbs, .quote-layout, .qhead count, .empty-state). His cart is a
// quote request; ours stays the paid own-supply cart -> /book (partner items go via /inquiry).

export const Route = createFileRoute("/cart")({
  head: () => meta("Your Event Quote", "Review the rentals in your party before booking."),
  component: Cart,
});

function Cart() {
  const { getListing } = useCatalog();
  const { lines, setQty, remove } = useCart();
  const suggestions = useSuggestions(3);
  return (
    <section className="sec tight">
      <div className="wrap">
        <Crumbs
          list={[
            ["/", "Home"],
            ["/rentals", "Inflatables & Event Rentals"],
            ["", "Your event quote"],
          ]}
        />
        <SecHead
          h1
          title="Your event quote"
          lead="Review your items, then pick your date and address. Travel and HST are shown before payment."
        />

        <div className="quote-layout">
          <div className="quote-side">
            <h2 className="qhead">
              Selected items <span className="qcount">{lines.length}</span>
            </h2>
            {lines.length === 0 && (
              <div className="empty-state">
                <p>Your quote is empty. Add one rental or several. A gaming trailer is optional.</p>
                <div className="row-actions">
                  <Link to="/rentals" className="btn btn-lime btn-sm">
                    Browse Rentals
                  </Link>
                  <Link to="/booking-gaming-trailer" className="btn btn-ghost btn-sm">
                    Book a Gaming Trailer
                  </Link>
                </div>
              </div>
            )}
            {lines.map((ln) => {
              const l = getListing(ln.item.slug)!;
              return (
                <div key={l.slug} className="cartrow">
                  <img src={l.images[0]} alt="" />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <Link to="/rentals/$slug" params={{ slug: l.slug }} className="is-link">
                      <b>{ln.name}</b>
                    </Link>
                    <p className="meta">{ln.unitLabel}</p>
                  </div>
                  {l.maxQty > 1 && (
                    <div className="qty">
                      <button onClick={() => setQty(l.slug, ln.item.qty - 1)} aria-label="Decrease">
                        −
                      </button>
                      <b>{ln.item.qty}</b>
                      <button
                        disabled={ln.item.qty >= l.maxQty}
                        onClick={() => setQty(l.slug, Math.min(l.maxQty, ln.item.qty + 1))}
                        aria-label="Increase"
                      >
                        +
                      </button>
                    </div>
                  )}
                  <b style={{ minWidth: 90, textAlign: "right" }}>{money(ln.total)}</b>
                  <button
                    onClick={() => remove(l.slug)}
                    aria-label={`Remove ${ln.name}`}
                    className="remove"
                    style={{
                      background: "none",
                      border: 0,
                      color: "var(--gzmuted)",
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
            {lines.length > 0 && (
              <p className="row-actions">
                <Link to="/rentals" className="btn btn-text btn-sm">
                  + Add more rentals
                </Link>
              </p>
            )}
          </div>
          <OrderSummary
            cta={
              lines.length > 0 && (
                <Link to="/book" className="btn btn-lime" style={{ width: "100%" }}>
                  Continue to booking
                </Link>
              )
            }
          />
        </div>

        {lines.length > 0 && (
          <div style={{ marginTop: 56 }}>
            <div className="sec-head">
              <h2>Complete your party</h2>
            </div>
            <div className="gzgrid">
              {suggestions.map((l) => (
                <ProductCard key={l.slug} l={l} addon />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
