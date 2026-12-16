import { createFileRoute, Link } from "@tanstack/react-router";
import { Gift } from "lucide-react";
import { useState } from "react";
import { useCatalog } from "@/lib/use-catalog";
import { money } from "@/lib/pricing";
import { PageHero, meta } from "@/components/site/PageHero";
import { placeStoreOrder, type PlaceOrderResult } from "@/lib/store.functions";
import { getAttribution } from "@/lib/attribution";

export const Route = createFileRoute("/shop")({
  head: () =>
    meta(
      "Shop",
      "Party favours, loot bags, party supplies and personalized gifts from Game Zone Events.",
    ),
  component: Shop,
});

type Line = { qty: number; request: string };

// Classes follow the client's approved redesign (src/styles/gamezone.css). The design's store
// pages are still WooCommerce "coming soon", so this is built from the same design system.

function Shop() {
  const { storeProducts } = useCatalog();
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [f, setF] = useState({ name: "", email: "", phone: "", address: "" });
  const [fulfilment, setFulfilment] = useState<"pickup" | "shipping">("pickup");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PlaceOrderResult | null>(null);

  const chosen = storeProducts.filter((p) => lines[p.id]?.qty);
  const setQty = (id: string, qty: number) =>
    setLines((l) => ({ ...l, [id]: { request: l[id]?.request ?? "", qty: Math.max(0, qty) } }));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  // Estimate only; the server prices from the database.
  const estimate = chosen
    .filter((p) => p.kind === "standard")
    .reduce((s, p) => s + p.price * lines[p.id]!.qty, 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const blank = chosen.find((p) => p.kind === "personalized" && !lines[p.id]!.request.trim());
    if (blank) return setResult({ ok: false, error: `Tell us what to print on: ${blank.name}` });
    setBusy(true);
    try {
      setResult(
        await placeStoreOrder({
          data: {
            customer: { name: f.name, email: f.email, phone: f.phone || undefined },
            fulfilment,
            shippingAddress: fulfilment === "shipping" ? f.address : undefined,
            lines: chosen.map((p) => ({
              listingId: p.id,
              qty: lines[p.id]!.qty,
              request: lines[p.id]!.request.trim() || undefined,
            })),
            source: getAttribution(),
          },
        }),
      );
    } catch {
      setResult({ ok: false, error: "Please check your name, email and address." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHero
        eyebrow="Shop"
        title="Gifts, favours & party supplies"
        intro="Products ship or are picked up. Personalized items need a proof approval before production."
      />
      <section className="sec" style={{ paddingTop: 20 }}>
        <div className="wrap">
          <div className="cartlayout">
            <div>
              <p className="woocommerce-info" style={{ marginBottom: 20 }}>
                Sample products and prices. Looking for rentals?{" "}
                <Link to="/rentals" className="is-link">
                  Browse rentals
                </Link>
              </p>
              <div className="formgrid">
                {storeProducts.map((p) => {
                  const l = lines[p.id];
                  return (
                    <div key={p.id} className="card">
                      {p.image ? (
                        <img
                          src={p.image}
                          alt={p.name}
                          loading="lazy"
                          style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }}
                        />
                      ) : (
                        <Gift
                          size={32}
                          aria-hidden
                          style={{ color: "var(--lime)", margin: "18px 18px 0" }}
                        />
                      )}
                      <div className="b">
                        <h2 style={{ fontSize: "1.05rem" }}>{p.name}</h2>
                        <p className="meta">{p.blurb}</p>
                        <p className="price" style={{ marginTop: 10 }}>
                          {money(p.price)}
                          {p.kind === "personalized" && <small>price confirmed after proof</small>}
                        </p>
                        {l?.qty ? (
                          <>
                            <div className="qty" style={{ marginTop: 12 }}>
                              <button
                                type="button"
                                aria-label={`Fewer ${p.name}`}
                                onClick={() => setQty(p.id, l.qty - 1)}
                              >
                                −
                              </button>
                              <b aria-live="polite">{l.qty}</b>
                              <button
                                type="button"
                                aria-label={`More ${p.name}`}
                                onClick={() => setQty(p.id, l.qty + 1)}
                              >
                                +
                              </button>
                            </div>
                            {p.kind === "personalized" && (
                              <label className="gzfield" style={{ marginTop: 12 }}>
                                <span>What should we print?</span>
                                <textarea
                                  className="field"
                                  value={l.request}
                                  onChange={(e) =>
                                    setLines({
                                      ...lines,
                                      [p.id]: { ...l, request: e.target.value },
                                    })
                                  }
                                />
                              </label>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => setQty(p.id, 1)}
                          >
                            {p.kind === "personalized" ? "Request this" : "Add"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <aside>
              {result?.ok ? (
                <div className="summary" role="status">
                  {result.orders.map((o) =>
                    o.status === "quote_requested" ? (
                      <div key={o.id}>
                        <h3>Personalization request received</h3>
                        <p className="meta">
                          We&apos;ll confirm the price after preparing your proof.
                        </p>
                      </div>
                    ) : (
                      <div key={o.id}>
                        <h3>Order held</h3>
                        <Row k="Subtotal" v={o.subtotal} />
                        {!!o.shipping && <Row k="Shipping" v={o.shipping} />}
                        <Row k="Tax" v={o.tax} />
                        <Row k="Total" v={o.total} bold />
                        {o.holdExpiresAt && (
                          <p className="meta">
                            Items held until{" "}
                            {new Date(o.holdExpiresAt).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                            .
                          </p>
                        )}
                        <button className="btn btn-lime" style={{ marginTop: 14 }} disabled>
                          Pay now (online payment not connected yet)
                        </button>
                      </div>
                    ),
                  )}
                </div>
              ) : (
                <form className="summary" onSubmit={submit}>
                  <h3>Your order</h3>
                  {chosen.length === 0 ? (
                    <p className="meta">Add a product to start.</p>
                  ) : (
                    <>
                      {chosen.map((p) => (
                        <div key={p.id} className="srow">
                          <span>
                            {lines[p.id]!.qty} × {p.name}
                          </span>
                          <b>
                            {p.kind === "personalized"
                              ? "Quote"
                              : money(p.price * lines[p.id]!.qty)}
                          </b>
                        </div>
                      ))}
                      {estimate > 0 && (
                        <div className="srow">
                          <span>Estimated before tax</span>
                          <b>{money(estimate)}</b>
                        </div>
                      )}
                    </>
                  )}
                  <div style={{ display: "grid", gap: 14, marginTop: 18 }}>
                    <label className="gzfield">
                      <span>Name</span>
                      <input className="field" required value={f.name} onChange={set("name")} />
                    </label>
                    <label className="gzfield">
                      <span>Email</span>
                      <input
                        className="field"
                        type="email"
                        required
                        value={f.email}
                        onChange={set("email")}
                      />
                    </label>
                    <label className="gzfield">
                      <span>Phone</span>
                      <input className="field" type="tel" value={f.phone} onChange={set("phone")} />
                    </label>
                    <fieldset className="gzfield">
                      <legend>Delivery</legend>
                      {(["pickup", "shipping"] as const).map((v) => (
                        <label key={v} className="radio-card" style={{ alignItems: "center" }}>
                          <input
                            type="radio"
                            name="fulfilment"
                            checked={fulfilment === v}
                            onChange={() => setFulfilment(v)}
                          />
                          {v === "pickup" ? "Pick up" : "Ship to me"}
                        </label>
                      ))}
                    </fieldset>
                    {fulfilment === "shipping" && (
                      <label className="gzfield">
                        <span>Shipping address</span>
                        <textarea
                          className="field"
                          required
                          value={f.address}
                          onChange={set("address")}
                        />
                      </label>
                    )}
                    {result && !result.ok && (
                      <p className="required" role="alert">
                        {result.error}
                      </p>
                    )}
                    <button className="btn btn-lime" disabled={busy || chosen.length === 0}>
                      {busy ? "Placing order…" : "Place order"}
                    </button>
                  </div>
                </form>
              )}
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}

function Row({ k, v, bold }: { k: string; v: number | null; bold?: boolean }) {
  return (
    <div className={bold ? "srow total" : "srow"}>
      <span>{k}</span>
      <b>{money(v ?? 0)}</b>
    </div>
  );
}
