import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import trailer from "@/assets/gz/trailer-wrap.jpg";
import { inquiryOnly, type Listing } from "@/data/catalog";
import { money } from "@/lib/pricing";
import { useCart } from "@/lib/cart";
import { useCatalog } from "@/lib/use-catalog";
import { getTruckCatalog } from "@/lib/truck.functions";
import { FitPhoto } from "./FitPhoto";

// Card markup/copy follows the client's approved redesign (`.card` in src/styles/gamezone.css).
// The meta line always reads "GameZone Events" — who actually supplies an item stays behind the
// scenes (standing decision), so the design's "GameZone Partner · …" variant is not used.

/** `addon`: inside a checkout, the button adds to the party; elsewhere it books this product. */
export function ProductCard({ l, addon }: { l: Listing; addon?: boolean }) {
  const { items, add, event } = useCart();
  const { categories } = useCatalog();
  const inCart = items.some((i) => i.slug === l.slug);
  const unavailable = !!event.date && l.bookedDates.includes(event.date);
  const category = categories.find((c) => c.id === l.category)?.name ?? "Rentals";
  // Items we don't own are asked about, never added to a cart (client decision).
  const inquiry = inquiryOnly(l);
  return (
    <article className="card">
      <Link className="cimg" to="/rentals/$slug" params={{ slug: l.slug }}>
        <FitPhoto src={l.images[0]} alt={l.name} loading="lazy" />
      </Link>
      <div className="b">
        <h3>
          <Link to="/rentals/$slug" params={{ slug: l.slug }}>
            {l.name}
          </Link>
        </h3>
        <div className="meta">GameZone Events · {category}</div>
        <div className="price">
          {money(l.price)} <small>/ {l.unit}</small>
        </div>
        {unavailable && !inquiry && <div className="meta">Booked on your date</div>}
        {inquiry ? (
          <Link className="btn btn-lime btn-sm" to="/inquiry" search={{ product: l.slug }}>
            Check availability
          </Link>
        ) : addon ? (
          <button
            type="button"
            disabled={unavailable}
            onClick={() => add(l.slug, 1)}
            className={`btn btn-lime btn-sm${inCart ? " btn-added" : ""}`}
          >
            {inCart ? "Added" : "Add to Cart"}
          </button>
        ) : unavailable ? (
          <button type="button" className="btn btn-lime btn-sm" disabled>
            Add to Cart
          </button>
        ) : (
          <Link
            className="btn btn-lime btn-sm"
            to="/booking-gaming-trailer"
            search={{ product: l.slug }}
          >
            Add to Cart
          </Link>
        )}
      </div>
    </article>
  );
}

/**
 * The gaming trailer books through its own checkout (packages, slots, add-ons), not the cart,
 * so it gets its own card. No price here: prices show once the address is in (client decision).
 */
export function TrailerCard() {
  // "From $X" is the cheapest live trailer package (the same rows the booking page prices),
  // never the old static package list.
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    getTruckCatalog({ data: {} })
      .then(
        (r) => r.ok && r.packages.length && setFrom(Math.min(...r.packages.map((p) => p.price))),
      )
      .catch(() => undefined);
  }, []);
  return (
    <article className="card">
      <Link className="cimg" to="/booking-gaming-trailer">
        <img src={trailer} alt="Game Zone Events gaming trailer exterior" loading="lazy" />
      </Link>
      <div className="b">
        <h3>
          <Link to="/booking-gaming-trailer">Gaming Trailer Party</Link>
        </h3>
        <div className="meta">GameZone Events · Gaming Trucks</div>
        {from !== null && (
          <div className="price">
            From {money(from)} <small>before travel &amp; HST</small>
          </div>
        )}
        <Link className="btn btn-lime btn-sm" to="/booking-gaming-trailer">
          Book a Trailer
        </Link>
      </div>
    </article>
  );
}
