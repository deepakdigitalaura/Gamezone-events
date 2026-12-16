import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, Info } from "lucide-react";
import { applyLive, inquiryOnly } from "@/data/catalog";
import { liveListingsQuery } from "@/lib/catalog.functions";
import { useCatalog } from "@/lib/use-catalog";
import { useSuggestions } from "@/lib/recommend";
import { useCart } from "@/lib/cart";
import { money } from "@/lib/pricing";
import { rentalPrice } from "@/lib/booking-rules";
import { slotLabel } from "@/lib/truck-slots";
import { DURATIONS, MULTI_DAY_HOURS, durationLabel } from "@/lib/durations";
import { ProductCard } from "@/components/site/ProductCard";
import { FitPhoto } from "@/components/site/FitPhoto";
import { DateField } from "@/components/site/DateField";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/rentals/$slug")({
  loader: async ({ params, context }) => {
    const live = await context.queryClient.ensureQueryData(liveListingsQuery);
    const l = applyLive(live).getListing(params.slug);
    if (!l) throw notFound();
    return { slug: l.slug, name: l.name, short: l.short };
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: `${loaderData.name} | Game Zone Events` },
          { name: "description", content: loaderData.short },
          { property: "og:title", content: loaderData.name },
          { property: "og:description", content: loaderData.short },
          { property: "og:type", content: "product" },
          { name: "twitter:card", content: "summary_large_image" },
        ]
      : [{ title: "Rental not found" }, { name: "robots", content: "noindex" }],
  }),
  notFoundComponent: () => (
    <section className="sec">
      <div className="wrap" style={{ textAlign: "center" }}>
        <h1>Rental not found</h1>
        <Link to="/rentals" className="btn btn-lime" style={{ marginTop: 24 }}>
          Browse rentals
        </Link>
      </div>
    </section>
  ),
  component: Detail,
});

// Classes and layout follow the client's approved redesign (src/styles/gamezone.css). The
// design's own product page is still a WooCommerce "coming soon" placeholder, so this page is
// built from the same design system rather than copied from a reference page.

function Detail() {
  const { slug } = Route.useParams();
  const { getListing, getCategory } = useCatalog();
  const l = getListing(slug)!;
  const { add, items, event, setEvent } = useCart();
  const navigate = useNavigate();
  const [img, setImg] = useState(0);
  const [qty, setQty] = useState(1);
  const inCart = items.some((i) => i.slug === l.slug);
  const booked = !!event.date && l.bookedDates.includes(event.date);
  // Items we don't own are confirmed by hand: they ask, they don't book (client decision).
  const inquiry = inquiryOnly(l);
  // Overnight / multi-day is for partner rentals; our trailers go out by the hour.
  // Staff-set lengths (Admin → product) replace the standard list.
  const set = l.ladder?.durations?.map((d) => d.minutes / 60).sort((a, b) => a - b);
  const lengths = set?.length
    ? set
    : l.category === "gaming-trucks"
      ? DURATIONS.filter((h) => h < MULTI_DAY_HOURS)
      : DURATIONS;
  useEffect(() => {
    // Start on a length this product offers, unless the party already has a length picked.
    if (set?.length && !items.length && !set.includes(event.hours)) setEvent({ hours: set[0]! });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l.slug]);
  // Four, to fill the design's 4-column .gzgrid.
  const related = useSuggestions(5)
    .filter((x) => x.slug !== l.slug)
    .slice(0, 4);

  return (
    <section className="sec">
      <div className="wrap">
        <p className="meta" style={{ marginBottom: 18 }}>
          <Link to="/rentals" className="is-link">
            Rentals
          </Link>{" "}
          /{" "}
          <Link to="/rentals" search={{ category: l.category }} className="is-link">
            {getCategory(l.category)?.name}
          </Link>{" "}
          / {l.name}
        </p>

        <div className="cartlayout">
          <div>
            <div
              className="gzb-panel"
              style={{ padding: 0, position: "relative", aspectRatio: "4 / 3", overflow: "hidden" }}
            >
              <FitPhoto src={l.images[img]} alt={l.name} />
            </div>
            {l.images.length > 1 && (
              <div style={{ display: "flex", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
                {l.images.map((src, i) => (
                  <button
                    key={i}
                    onClick={() => setImg(i)}
                    aria-label={`Photo ${i + 1}`}
                    style={{
                      padding: 0,
                      width: 112,
                      height: 80,
                      overflow: "hidden",
                      background: "none",
                      cursor: "pointer",
                      border: `2px solid ${i === img ? "var(--lime)" : "var(--line)"}`,
                    }}
                  >
                    <img
                      src={src}
                      alt=""
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </button>
                ))}
              </div>
            )}
            {l.specs.length + l.included.length + l.setup.length > 0 && (
              <div className="formgrid" style={{ marginTop: 26 }}>
                {l.specs.length > 0 && (
                  <div className="gzb-panel">
                    <h3 style={{ marginBottom: 12 }}>Specifications</h3>
                    {l.specs.map(([k, v]) => (
                      <div key={k} className="srow">
                        <span>{k}</span>
                        <b style={{ textAlign: "right" }}>{v}</b>
                      </div>
                    ))}
                  </div>
                )}
                {l.included.length + l.setup.length > 0 && (
                  <div className="gzb-panel">
                    {l.included.length > 0 && (
                      <>
                        <h3 style={{ marginBottom: 12 }}>What&apos;s included</h3>
                        <ul style={{ display: "grid", gap: 8, listStyle: "none" }}>
                          {l.included.map((x) => (
                            <li key={x} style={{ display: "flex", gap: 8 }}>
                              <Check size={16} style={{ flexShrink: 0, color: "var(--lime)" }} />
                              {x}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                    {l.setup.length > 0 && (
                      <>
                        <h3 style={{ margin: "22px 0 12px" }}>Setup requirements</h3>
                        <ul className="meta" style={{ paddingLeft: 18, display: "grid", gap: 6 }}>
                          {l.setup.map((x) => (
                            <li key={x}>{x}</li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <aside className="summary gzbuy">
            <p className="meta">Game Zone Events</p>
            <h1 style={{ fontSize: "clamp(1.5rem,3vw,2.1rem)", margin: "6px 0" }}>{l.name}</h1>
            {l.reviews > 0 && (
              <p className="stars">
                ★{" "}
                <span className="meta">
                  {`${l.rating} · ${l.reviews} reviews${l.capacity ? ` · ${l.capacity}` : ""}`}
                </span>
              </p>
            )}
            <p className="meta" style={{ margin: "14px 0" }}>
              {l.description}
            </p>
            {l.ladder ? (
              <p className="price">
                {money(rentalPrice(l, event.hours))}{" "}
                <small>{`for ${durationLabel(event.hours).toLowerCase()} · from ${money(l.price)}`}</small>
              </p>
            ) : (
              <p className="price">
                {money(l.price)}{" "}
                <small>{`/ ${l.unit}${l.minHours ? ` · ${l.minHours} hr min` : ""}`}</small>
              </p>
            )}
            {(l.hours || l.deposit) && (
              <ul className="meta" style={{ listStyle: "none", marginTop: 6 }}>
                {l.hours && (
                  <li>
                    Available {slotLabel(l.hours.open)} – {slotLabel(l.hours.close)}
                  </li>
                )}
                {!!l.deposit && <li>Reserve with a {money(l.deposit)} deposit (+ tax)</li>}
              </ul>
            )}
            <div className="gzb-rental-fields" style={{ display: "grid", gap: 14 }}>
              {!inquiry && (
                <label className="gzfield">
                  <span>Event date</span>
                  <DateField value={event.date} onChange={(date) => setEvent({ date })} />
                </label>
              )}
              {!inquiry && (l.unit === "hour" || l.ladder) && (
                <label className="gzfield">
                  <span>Rental length</span>
                  <Select
                    value={String(event.hours)}
                    onValueChange={(v) => setEvent({ hours: +v })}
                  >
                    <SelectTrigger className="field h-auto">
                      <SelectValue>{durationLabel(event.hours)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {lengths.map((h) => (
                        <SelectItem key={h} value={String(h)}>
                          {durationLabel(h)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
              )}
              {!!l.accessories?.length && (
                <div className="woocommerce-info">
                  <b style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Info size={16} aria-hidden /> Options for this rental
                  </b>
                  <ul style={{ margin: "8px 0", paddingLeft: 18 }}>
                    {l.accessories.map((a) => (
                      <li key={a.name}>
                        {a.name.replace(/\*$/, "")}
                        <span className="meta">
                          {a.required ? " · required" : " · optional"}
                          {a.options > 0 && ` · ${a.options} choices`}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <span className="meta">
                    {inquiry
                      ? "Tell us your choices in the request form below. Our team confirms them, and any extra cost, before you pay."
                      : "Add your choices in the Notes box at checkout. Our team confirms them, and any extra cost, with you before you pay."}
                  </span>
                </div>
              )}
              {!inquiry && l.maxQty > 1 && (
                <label className="gzfield">
                  <span>Quantity</span>
                  <div className="qty">
                    <button
                      disabled={qty <= 1}
                      onClick={() => setQty(Math.max(1, qty - 1))}
                      aria-label="Decrease"
                    >
                      −
                    </button>
                    <b>{qty}</b>
                    <button
                      disabled={qty >= l.maxQty}
                      onClick={() => setQty(Math.min(l.maxQty, qty + 1))}
                      aria-label="Increase"
                    >
                      +
                    </button>
                  </div>
                  {qty >= l.maxQty && (
                    <span className="meta">All {l.maxQty} of ours are in this order.</span>
                  )}
                </label>
              )}
              {inquiry ? (
                <>
                  <p className="meta">
                    Our setup crew confirms this item&apos;s availability and final price for your
                    date, then we get back to you. Nothing to pay now.
                  </p>
                  <Link
                    to="/inquiry"
                    search={{ product: l.slug }}
                    className="btn btn-lime"
                    style={{ textAlign: "center" }}
                  >
                    Check availability
                  </Link>
                </>
              ) : (
                <>
                  <p className={booked ? "required" : "meta"}>
                    {!event.date
                      ? "Pick a date to check availability"
                      : booked
                        ? "Already booked on this date — try another day"
                        : "Pick a time at checkout: we confirm every booking before payment"}
                  </p>
                  <button
                    disabled={booked}
                    onClick={() =>
                      navigate({ to: "/booking-gaming-trailer", search: { product: l.slug } })
                    }
                    className="btn btn-lime"
                  >
                    Book now
                  </button>
                  <button
                    disabled={booked}
                    onClick={() => add(l.slug, qty)}
                    className="btn btn-ghost"
                  >
                    {inCart ? "Update in party" : "Add to party"}
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>

        <div className="sec-head" style={{ marginTop: 64 }}>
          <h2>Complete your party</h2>
        </div>
        <div className="gzgrid">
          {related.map((r) => (
            <ProductCard key={r.slug} l={r} addon />
          ))}
        </div>
      </div>
    </section>
  );
}
