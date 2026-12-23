// Availability request for items we don't own (see `inquiryOnly` in src/data/catalog.ts), laid
// out as Ismail v2.8.1's "Your event quote" page (views/site.js cart() + public/js/site.js basket).
// The basket lives in localStorage under his key; `?product=<slug>` / `?bundle=<id>` add to it.
// Nothing is priced or held here: it saves a lead, and staff confirm with the supplier.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { bundles } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { saveInquiry } from "@/lib/truck.functions";
import { torontoParts } from "@/lib/utils";
import { meta } from "@/components/site/PageHero";
import { Crumbs, OCCASIONS, SecHead } from "@/components/site/iz";
import { checkForm } from "@/lib/form-errors";
import { readQuote, toast, useQuote, writeQuote, type QuoteItem } from "@/lib/quote";

type Search = { product?: string; bundle?: string };
export const Route = createFileRoute("/inquiry")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(typeof s["product"] === "string" && { product: s["product"] }),
    ...(typeof s["bundle"] === "string" && { bundle: s["bundle"] }),
  }),
  head: () => {
    const m = meta(
      "Your Event Quote",
      "Send one short request. We’ll confirm availability and your complete quote.",
    );
    // A per-customer request form, not a page to rank.
    return { meta: [...m.meta, { name: "robots", content: "noindex" }] };
  },
  component: Inquiry,
});

function Inquiry() {
  const { product, bundle } = Route.useSearch();
  const { getListing } = useCatalog();
  const navigate = useNavigate();
  const { list, count } = useQuote();
  const [bundleId, setBundleId] = useState(bundle);
  const [sentItems, setSentItems] = useState<QuoteItem[]>([]);
  const [ref, setRef] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    name: "",
    email: "",
    phone: "",
    date: "",
    dateUnsure: false,
    city: "",
    time: "",
    flexible: false,
    gaming: false,
    eventType: "Not sure yet",
    guests: "",
    message: "",
    marketing: false,
    hp: "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const tick = (k: keyof typeof f) => (e: { target: { checked: boolean } }) =>
    setF({ ...f, [k]: e.target.checked });

  // `?product=` / `?bundle=` add to the basket once, then drop out of the URL so a Remove
  // or a refresh doesn't put them back.
  useEffect(() => {
    const b = bundles.find((x) => x.id === bundle);
    const add = [...(product ? [product] : []), ...(b ? b.items : [])];
    const ls = add.map((s) => getListing(s)).filter((l) => !!l);
    if (!ls.length) return;
    const cur = readQuote();
    for (const l of ls)
      if (!cur.some((x) => x.slug === l.slug)) cur.push({ slug: l.slug, name: l.name, qty: 1 });
    writeQuote(cur);
    if (b) setBundleId(b.id);
    void navigate({ to: "/inquiry", search: {}, replace: true });
  }, [product, bundle, getListing, navigate]);

  const update = writeQuote;
  const setQty = (i: number, q: number) =>
    update(list.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Math.min(20, q || 1)) } : x)));
  // A bundle only stays the subject while all its items are still in the basket.
  const b = bundles.find(
    (x) => x.id === bundleId && x.items.every((s) => list.some((i) => i.slug === s)),
  );

  return (
    <section className="sec tight fx fx-1">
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
          lead="Send one short request. We’ll confirm availability and your complete quote. Nothing is reserved or charged yet."
        />
        <div className="quote-layout">
          <div className="quote-side" hidden={sent}>
            <h2 className="qhead">
              Selected items <span className="qcount">{count}</span>
            </h2>
            <div className="quote-list" aria-live="polite">
              {list.map((x, i) => (
                <div className="qitem" key={x.slug}>
                  <div className="qi-main">
                    <a href={`/rentals/${x.slug}`}>{x.name}</a>
                    <small className="qi-tag">Quote required</small>
                  </div>
                  <div className="qty" role="group" aria-label={`Quantity for ${x.name}`}>
                    <button
                      type="button"
                      aria-label="One fewer"
                      disabled={x.qty <= 1}
                      onClick={() => setQty(i, x.qty - 1)}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={x.qty}
                      aria-label="Quantity"
                      onChange={(e) => setQty(i, parseInt(e.target.value, 10))}
                    />
                    <button
                      type="button"
                      aria-label="One more"
                      onClick={() => setQty(i, x.qty + 1)}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => {
                      update(list.filter((_, j) => j !== i));
                      toast(`${x.name} removed.`);
                    }}
                  >
                    Remove<span className="sr"> {x.name}</span>
                  </button>
                </div>
              ))}
            </div>
            {!list.length && !sent ? (
              <div className="empty-state">
                <p>Your quote is empty. Add one rental or several. A gaming trailer is optional.</p>
                <div className="row-actions">
                  <Link className="btn btn-lime btn-sm" to="/rentals">
                    Browse Rentals
                  </Link>
                </div>
              </div>
            ) : (
              <p className="row-actions">
                <Link className="btn btn-text btn-sm" to="/rentals">
                  + Add more rentals
                </Link>
              </p>
            )}
          </div>

          {(list.length > 0 || sent) && (
            <div id="quote-form">
              <form
                className="enq panel"
                noValidate
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!checkForm(e.currentTarget)) return;
                  setErr("");
                  setBusy(true);
                  const notes = [
                    f.time && `Preferred time: ${f.time}`,
                    f.flexible && "Time is flexible",
                    f.dateUnsure && "Date: not sure yet",
                    f.gaming && "Yes, include a gaming trailer option",
                    f.eventType !== "Not sure yet" && `Event type: ${f.eventType}`,
                    f.marketing && "Opted in to offers",
                    f.message,
                  ].filter(Boolean);
                  const r = await saveInquiry({
                    data: {
                      name: f.name,
                      email: f.email,
                      phone: f.phone,
                      city: f.city,
                      date: f.dateUnsure ? "" : f.date,
                      guests: f.guests,
                      message: notes.join("\n"),
                      hp: f.hp,
                      subject: b ? `bundle:${b.id}` : list[0]!.slug,
                      subjectName: b ? b.name : list[0]!.name,
                      extras: list.map((x) => (x.qty > 1 ? `${x.name} ×${x.qty}` : x.name)),
                    },
                  }).catch(() => ({
                    ok: false as const,
                    error: "Network problem. Please try again.",
                  }));
                  setBusy(false);
                  if (r.ok) {
                    setSentItems(list);
                    setRef(`GZE-${r.id.slice(0, 8).toUpperCase()}`);
                    setSent(true);
                    update([]);
                  } else setErr(r.error);
                }}
              >
                {sent ? (
                  <div className="enq-ok" role="status">
                    <h3>Your request is received</h3>
                    <p className="ref">
                      Reference <b>{ref}</b>
                    </p>
                    <ul className="ticks">
                      {sentItems.map((x) => (
                        <li key={x.slug}>
                          {x.name}
                          {x.qty > 1 ? ` × ${x.qty}` : ""}
                        </li>
                      ))}
                      {f.gaming && <li>Gaming trailer option</li>}
                    </ul>
                    <p>
                      We’ll confirm availability and your complete quote.{" "}
                      <b>Your event is not reserved yet.</b>
                    </p>
                    <p className="muted">
                      Next step: we email your quote to {f.email}. Nothing is charged until you
                      accept it.
                    </p>
                    <p className="row-actions">
                      <Link className="btn btn-ghost btn-sm" to="/rentals">
                        Browse More Rentals
                      </Link>
                      <Link className="btn btn-text btn-sm" to="/booking-gaming-trailer">
                        Book a Gaming Trailer
                      </Link>
                    </p>
                  </div>
                ) : (
                  <>
                    <h3 className="form-title">Request my quote</h3>
                    <div className="formgrid">
                      <div className="field">
                        <label htmlFor="iq-name">Your name</label>
                        <input
                          id="iq-name"
                          required
                          autoComplete="name"
                          value={f.name}
                          onChange={set("name")}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="iq-email">Email</label>
                        <input
                          id="iq-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={f.email}
                          onChange={set("email")}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="iq-phone">Phone</label>
                        <input
                          id="iq-phone"
                          type="tel"
                          required
                          autoComplete="tel"
                          value={f.phone}
                          onChange={set("phone")}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="iq-date">
                          Event date <span className="opt">(optional)</span>
                        </label>
                        <span className="date-row">
                          <input
                            id="iq-date"
                            type="date"
                            min={torontoParts(new Date()).date}
                            disabled={f.dateUnsure}
                            value={f.date}
                            onChange={set("date")}
                          />
                          <label className="check small">
                            <input
                              type="checkbox"
                              checked={f.dateUnsure}
                              onChange={tick("dateUnsure")}
                            />{" "}
                            Not sure yet
                          </label>
                        </span>
                      </div>
                      <div className="field">
                        <label htmlFor="iq-city">City or postal code</label>
                        <input
                          id="iq-city"
                          required
                          placeholder="e.g. Brampton or L6T"
                          value={f.city}
                          onChange={set("city")}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="iq-time">
                          Preferred time or duration <span className="opt">(optional)</span>
                        </label>
                        <span className="date-row">
                          <input
                            id="iq-time"
                            maxLength={120}
                            placeholder="e.g. 1–5 p.m."
                            value={f.time}
                            onChange={set("time")}
                          />
                          <label className="check small">
                            <input
                              type="checkbox"
                              checked={f.flexible}
                              onChange={tick("flexible")}
                            />{" "}
                            Flexible
                          </label>
                        </span>
                      </div>
                      <div className="field full">
                        <label className="check opt-line">
                          <input type="checkbox" checked={f.gaming} onChange={tick("gaming")} /> Add
                          a gaming trailer to this event <span className="opt">(optional)</span>
                        </label>
                      </div>
                      <details className="field full more-fields">
                        <summary>Add event details (optional)</summary>
                        <div className="formgrid">
                          <div className="field">
                            <label htmlFor="iq-type">
                              Event type <span className="opt">(optional)</span>
                            </label>
                            <select id="iq-type" value={f.eventType} onChange={set("eventType")}>
                              {["Not sure yet", ...OCCASIONS].map((o) => (
                                <option key={o}>{o}</option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label htmlFor="iq-guests">
                              Approximate guests <span className="opt">(optional)</span>
                            </label>
                            <input
                              id="iq-guests"
                              type="number"
                              min={1}
                              value={f.guests}
                              onChange={set("guests")}
                            />
                          </div>
                          <div className="field full">
                            <label htmlFor="iq-msg">
                              Notes <span className="opt">(optional)</span>
                            </label>
                            <textarea
                              id="iq-msg"
                              rows={3}
                              maxLength={4000}
                              placeholder="Venue, indoor or outdoor, anything we should know…"
                              value={f.message}
                              onChange={set("message")}
                            />
                          </div>
                        </div>
                      </details>
                      <div className="field full">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={f.marketing}
                            onChange={tick("marketing")}
                          />{" "}
                          Send me occasional offers and event ideas.{" "}
                          <span className="opt">(optional)</span>
                        </label>
                      </div>
                      {/* Honeypot: hidden from people and screen readers; bots fill it. */}
                      <div className="hp" aria-hidden="true">
                        <label>
                          Leave this blank
                          <input
                            tabIndex={-1}
                            autoComplete="off"
                            value={f.hp}
                            onChange={set("hp")}
                          />
                        </label>
                      </div>
                    </div>
                    {err && (
                      <p className="field-err" role="alert">
                        {err}
                      </p>
                    )}
                    <p className="form-actions">
                      <button className="btn btn-lime" type="submit" disabled={busy}>
                        {busy ? "Sending…" : "Request My Quote"}
                      </button>
                    </p>
                    <p className="fine">No payment requested. Your event is not reserved yet.</p>
                  </>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
