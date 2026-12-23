import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { applyLive, inquiryOnly } from "@/data/catalog";
import { liveListingsQuery } from "@/lib/catalog.functions";
import { useCatalog } from "@/lib/use-catalog";
import { useCart } from "@/lib/cart";
import { addToQuote, toggleQuote, useQuote } from "@/lib/quote";
import { money } from "@/lib/pricing";
import { Crumbs, PartnerCard } from "@/components/site/iz";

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
          Browse Rentals
        </Link>
      </div>
    </section>
  ),
  component: Detail,
});

// Ismail v2.8.1 product page (views/site.js product()). Quote-only items request a quote; items we
// own keep our booking actions (date, time and length are picked in the booking wizard).
function Detail() {
  const { slug } = Route.useParams();
  const { getListing, getCategory, listings } = useCatalog();
  const l = getListing(slug)!;
  const { add, items } = useCart();
  const navigate = useNavigate();
  const [img, setImg] = useState(0);
  const cat = getCategory(l.category)?.name;
  const inquiry = inquiryOnly(l);
  const inQ = useQuote().has(l.slug);
  const inCart = items.some((i) => i.slug === l.slug);
  const photo = l.images[img] ?? "/iz/tent-3x2.webp";
  // His "Useful additions": same category first, four cards.
  const related = listings
    .filter((x) => x.slug !== l.slug && x.category !== "gaming-trucks")
    .sort((a, b) => +(b.category === l.category) - +(a.category === l.category))
    .slice(0, 4);
  const catName = (id: string) => getCategory(id)?.name;

  return (
    <section className="sec tight">
      <div className="wrap">
        <Crumbs
          list={[
            ["/", "Home"],
            ["/rentals", "Inflatables & Event Rentals"],
            ["", l.name],
          ]}
        />
        <div className="pdp">
          <div>
            <div className="pdp-img" style={{ ["--img" as string]: `url('${photo}')` }}>
              <img src={photo} alt={l.name} width={900} height={600} />
            </div>
            {l.images.length > 1 && (
              <div className="chips" style={{ marginTop: 12 }}>
                {l.images.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    className="chip"
                    aria-pressed={i === img}
                    aria-label={`Photo ${i + 1}`}
                    onClick={() => setImg(i)}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="pdp-info">
            {cat && <span className="pcard-badge static">{cat}</span>}
            <h1>{l.name}</h1>
            {l.description && <p className="lead">{l.description}</p>}
            {inquiry ? (
              <p className="pdp-price quote">Request a quote</p>
            ) : (
              <p className="pdp-price">
                From {money(l.price)} <small>/ {l.unit}</small>
              </p>
            )}
            <p className="muted small">
              {inquiry ? "" : "Approved starting price. "}Availability, delivery, setup and the full
              price are confirmed for your venue. Travel and HST are shown in your quote.
            </p>
            <div className="pdp-actions">
              {inquiry ? (
                <>
                  <Link
                    className="btn btn-lime"
                    to="/inquiry"
                    search={{ product: l.slug }}
                    hash="quote-form"
                    onClick={() => addToQuote(l.slug, l.name)}
                  >
                    Request My Quote
                  </Link>
                  <button
                    type="button"
                    className={`btn btn-ghost${inQ ? " is-added" : ""}`}
                    aria-pressed={inQ}
                    onClick={() => toggleQuote(l.slug, l.name)}
                  >
                    {inQ ? "Added to Quote ✓" : "Add to Event Quote & Keep Browsing"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-lime"
                    onClick={() =>
                      navigate({ to: "/booking-gaming-trailer", search: { product: l.slug } })
                    }
                  >
                    Book Now
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => add(l.slug, 1)}>
                    {inCart ? "Added to Your Party" : "Add to Party & Keep Browsing"}
                  </button>
                </>
              )}
            </div>
            <p className="fine">
              {inquiry
                ? "No payment requested. Rent it on its own or with other items; a gaming trailer is optional."
                : "We confirm every booking before payment."}
            </p>
            <div className="pdp-rows">
              {(l.specs.length > 0 || l.included.length > 0) && (
                <details>
                  <summary>Full description</summary>
                  <div className="prose">
                    {l.specs.length > 0 && (
                      <ul>
                        {l.specs.map(([k, v]) => (
                          <li key={k}>
                            <b>{k}:</b> {v}
                          </li>
                        ))}
                      </ul>
                    )}
                    {l.included.length > 0 && (
                      <ul>
                        {l.included.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </details>
              )}
              <details>
                <summary>Setup, space and suitability</summary>
                {l.setup.length > 0 ? (
                  <ul>
                    {l.setup.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                ) : (
                  <p>
                    Space, surface, power, weather and supervision needs are checked for your venue
                    before we confirm. Tell us about your site in the request.
                  </p>
                )}
              </details>
              <details>
                <summary>Delivery and travel</summary>
                <p>
                  Delivery and setup are arranged with your quote. Travel is quoted for your address
                  and never assumed to be free.
                </p>
              </details>
            </div>
          </div>
        </div>
        {related.length > 0 && (
          <>
            <h2 className="subhead">Useful additions for your event</h2>
            <div className="pgrid">
              {related.map((r) => (
                <PartnerCard key={r.slug} l={r} cat={catName(r.category)} />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
