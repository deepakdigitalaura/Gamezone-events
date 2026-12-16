import { createFileRoute, Link } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useCatalog } from "@/lib/use-catalog";
import { useSuggestions } from "@/lib/recommend";
import { useCart } from "@/lib/cart";
import { money } from "@/lib/pricing";
import { OrderSummary } from "@/components/site/OrderSummary";
import { ProductCard } from "@/components/site/ProductCard";
import { meta } from "@/components/site/PageHero";

// Layout, classes and copy follow the client's approved redesign (.cartlayout/.cartrow in
// src/styles/gamezone.css). No design reference page exists for the cart — the client's
// WooCommerce cart is still "coming soon" — so this is hand-built from the same system.

export const Route = createFileRoute("/cart")({
  head: () => meta("Your Cart", "Review the rentals in your party before booking."),
  component: Cart,
});

function Cart() {
  const { getListing } = useCatalog();
  const { lines, setQty, remove } = useCart();
  const suggestions = useSuggestions(3);
  return (
    <section className="sec">
      <div className="wrap">
        <div className="sec-head">
          <p className="eyebrow">Your cart</p>
          <h1 style={{ fontSize: "clamp(1.9rem,4vw,3rem)" }}>Your party</h1>
          <p>One cart, one checkout — gaming trucks and rentals delivered together.</p>
        </div>

        <div className="cartlayout">
          <div>
            {lines.length === 0 && (
              <div className="empty">
                <p>Your cart is empty.</p>
                <Link
                  to="/booking-gaming-trailer"
                  className="btn btn-lime"
                  style={{ marginTop: 16 }}
                >
                  Start with a gaming truck
                </Link>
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
