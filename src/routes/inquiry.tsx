// Availability request for items we don't own (see `inquiryOnly` in src/data/catalog.ts).
// `?product=<slug>` for one rental, `?bundle=<id>` for a Party Packages bundle. Nothing is
// priced or held here: it saves a lead, and staff confirm with the supplier before quoting.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { bundles, inquiryOnly } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { saveInquiry } from "@/lib/truck.functions";
import { torontoParts } from "@/lib/utils";
import { PageHero, meta } from "@/components/site/PageHero";
import { checkForm } from "@/lib/form-errors";

type Search = { product?: string; bundle?: string };

export const Route = createFileRoute("/inquiry")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(typeof s["product"] === "string" && { product: s["product"] }),
    ...(typeof s["bundle"] === "string" && { bundle: s["bundle"] }),
  }),
  head: () => {
    const m = meta(
      "Check availability",
      "Tell us your date and we confirm availability and the final price for your rental.",
    );
    // A per-customer request form, not a page to rank.
    return { meta: [...m.meta, { name: "robots", content: "noindex" }] };
  },
  component: Inquiry,
});

function Inquiry() {
  const { product, bundle } = Route.useSearch();
  const { getListing, listings, packages } = useCatalog();
  const b = bundles.find((x) => x.id === bundle);
  const pkg = b && packages.find((p) => p.id === b.packageId);
  const l = product ? getListing(product) : undefined;
  const subject = b ? `bundle:${b.id}` : (l?.slug ?? "");
  const subjectName = b ? b.name : (l?.name ?? "");
  // A bundle starts with its own items ticked; everything else is offered as an extra.
  const offer = listings.filter((x) => inquiryOnly(x) && x.slug !== l?.slug).slice(0, 12);

  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [extras, setExtras] = useState<string[]>(b ? b.items : []);
  const [f, setF] = useState({
    name: "",
    email: "",
    phone: "",
    city: "",
    date: "",
    guests: "",
    message: "",
    hp: "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const toggle = (slug: string) =>
    setExtras((cur) => (cur.includes(slug) ? cur.filter((s) => s !== slug) : [...cur, slug]));

  if (!subject)
    return (
      <section className="sec">
        <div className="wrap" style={{ textAlign: "center" }}>
          <h1>Nothing selected</h1>
          <Link to="/rentals" className="btn btn-lime" style={{ marginTop: 24 }}>
            Browse rentals
          </Link>
        </div>
      </section>
    );

  return (
    <>
      <PageHero
        eyebrow="Check availability"
        title={subjectName ? `Check availability: ${subjectName}` : "Check availability"}
        intro="Tell us your date and where the party is. Our setup crew confirms availability and the final price, then we call you back — usually within 2 business hours."
      />
      {/* Form shell/classes follow the client's approved redesign (src/styles/gamezone.css). */}
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          {sent ? (
            <div className="panel" style={{ textAlign: "center" }}>
              <h2>Thanks, {f.name}!</h2>
              <p>
                Thanks for reaching out! We&apos;ve received your enquiry for {subjectName} and will
                be in touch shortly. Enquiries received outside business hours may be answered the
                next business day. Larger event quotes are reviewed during business hours. Nothing
                is reserved or charged until you approve a quote.
              </p>
              <Link to="/rentals" className="btn btn-lime" style={{ marginTop: 20 }}>
                Browse more rentals
              </Link>
            </div>
          ) : (
            <form
              className="panel"
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                if (!checkForm(e.currentTarget)) return;
                setErr("");
                setBusy(true);
                const r = await saveInquiry({
                  data: {
                    ...f,
                    subject,
                    subjectName,
                    extras: extras.map((s) => getListing(s)?.name ?? s),
                  },
                }).catch(() => ({
                  ok: false as const,
                  error: "Network problem. Please try again.",
                }));
                setBusy(false);
                if (r.ok) setSent(true);
                else setErr(r.error);
              }}
            >
              {b && (
                <p className="woocommerce-info" style={{ marginBottom: 20 }}>
                  <b>{b.name}</b> — {pkg ? `${pkg.name} gaming truck package` : b.tagline}, plus the
                  items ticked below. We quote the whole bundle together.
                </p>
              )}
              <div className="formgrid">
                <label className="gzfield">
                  <span>Your name</span>
                  <input
                    id="iq-name"
                    className="field"
                    required
                    value={f.name}
                    onChange={set("name")}
                  />
                </label>
                <label className="gzfield">
                  <span>Email</span>
                  <input
                    id="iq-email"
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
                <label className="gzfield">
                  <span>City</span>
                  <input className="field" value={f.city} onChange={set("city")} />
                </label>
                <label className="gzfield">
                  <span>Event date</span>
                  <input
                    className="field"
                    type="date"
                    min={torontoParts(new Date()).date}
                    value={f.date}
                    onChange={set("date")}
                  />
                </label>
                <label className="gzfield">
                  <span>Number of guests</span>
                  <input
                    className="field"
                    type="number"
                    min={1}
                    value={f.guests}
                    onChange={set("guests")}
                  />
                </label>
                {offer.length > 0 && (
                  <fieldset className="gzfield full" style={{ border: 0, padding: 0 }}>
                    <span style={{ display: "block", marginBottom: 10 }}>
                      Add anything else to the same quote
                    </span>
                    <div className="formgrid">
                      {offer.map((x) => (
                        <label
                          key={x.slug}
                          className="gzfield"
                          style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
                        >
                          <input
                            type="checkbox"
                            checked={extras.includes(x.slug)}
                            onChange={() => toggle(x.slug)}
                          />
                          <span>{x.name}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                <label className="gzfield full">
                  <span>Anything else we should know?</span>
                  <textarea
                    className="field"
                    style={{ minHeight: 128 }}
                    value={f.message}
                    onChange={set("message")}
                  />
                </label>
                {/* Honeypot: hidden from people and screen readers; bots fill it. */}
                <div
                  aria-hidden
                  style={{
                    position: "absolute",
                    left: -9999,
                    width: 0,
                    height: 0,
                    overflow: "hidden",
                  }}
                >
                  <label>
                    Leave this blank
                    <input tabIndex={-1} autoComplete="off" value={f.hp} onChange={set("hp")} />
                  </label>
                </div>
                {err && (
                  <p className="required full" role="alert">
                    {err}
                  </p>
                )}
              </div>
              <button className="btn btn-lime" style={{ marginTop: 20 }} disabled={busy}>
                {busy ? "Sending…" : "Request availability"}
              </button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
