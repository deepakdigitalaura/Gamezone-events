import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import {
  Castle,
  Flag,
  Gamepad2,
  MessageCircle,
  PartyPopper,
  Phone,
  Plug,
  Snowflake,
  Star,
  Sparkles,
  Target,
  Tent,
  Truck,
  Users,
  Waves,
  type LucideIcon,
} from "lucide-react";
import hero from "@/assets/gz/trailer-a-stations.jpg";
import { eventTypes, faqs, gallery, trucksFirst } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { useCart } from "@/lib/cart";
import { ProductCard } from "@/components/site/ProductCard";
import { DateField } from "@/components/site/DateField";
import { AvailabilityModal } from "@/components/site/AvailabilityModal";
import { getTruckCatalog, saveAvailabilityQuote } from "@/lib/truck.functions";

// Layout follows the client's Dec 16 mockup direction: split hero with availability widget,
// event attractions with quote checkboxes, and "Build Your Event" lead form.
// Styles live in src/styles/gamezone.css.

export const Route = createFileRoute("/")({
  loader: () => getTruckCatalog({ data: {} }),
  head: () => ({
    meta: [
      { title: "Game Zone Events — Gaming Trailer & Party Rentals in the GTA" },
      {
        name: "description",
        content:
          "Book a mobile gaming trailer with a Game Coach, plus inflatables, treats and more. Serving the GTA and Ontario; travel shown before you pay.",
      },
      { property: "og:title", content: "Game Zone Events — Gaming Trailer & Party Rentals" },
      {
        property: "og:description",
        content: "Mobile gaming trailer parties with a Game Coach, across the GTA and Ontario.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

// 3 trust items matching the client's Dec 16 mockup.
const trust: { icon: LucideIcon; label: string; desc: string }[] = [
  {
    icon: Gamepad2,
    label: "Game Coach included",
    desc: "A friendly, professional host for a smooth, fun experience.",
  },
  {
    icon: Users,
    label: "Up to {CAP} players",
    desc: "Room for the whole crew to play together.",
  },
  {
    icon: Snowflake,
    label: "Climate controlled",
    desc: "Comfortable, all-season gaming in our mobile trailers.",
  },
];

const eventTypeTabs = [
  { label: "Private Party", value: "birthday-party" },
  { label: "Corporate", value: "corporate" },
  { label: "School & Camp", value: "school-fundraiser" },
];

const durations = ["1.5 Hours", "2 Hours", "3 Hours", "4+ Hours"];

// 4 event attractions shown with "Add to quote" checkboxes. Each photo is the matching
// catalogue product's own photo (matched by name), so the label and image always agree;
// an attraction with no catalogue match is left out rather than shown with a stand-in photo.
const attractions = [
  { id: "mechanical-bull", name: "Mechanical Bull", match: /mechanical bull/i },
  { id: "rock-climbing-wall", name: "Rock Climbing Wall", match: /climbing wall/i },
  { id: "axe-throwing", name: "Axe Throwing", match: /axe throw/i },
  { id: "trackless-train", name: "Trackless Train", match: /trackless train|train ride/i },
];

const budgets = [
  "Not sure yet",
  "Under $500",
  "$500–$1,000",
  "$1,000–$2,500",
  "$2,500–$5,000",
  "$5,000+",
];

// Icons only — the categories themselves come from the database.
const catIcon: Record<string, LucideIcon> = {
  "gaming-trucks": Truck,
  concessions: PartyPopper,
  inflatables: Castle,
  interactives: Gamepad2,
  "obstacle-courses": Flag,
  specialty: Sparkles,
  "water-fun": Waves,
  "photo-booths": Sparkles,
  "tables-chairs": Users,
  tents: Tent,
  "yard-games": Target,
};

/** Whole dollars read faster than "$499.00" on the package cards. */
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;

const steps = [
  {
    n: "01",
    title: "Pick your date",
    text: "Tell us when and where. You see open start times and your travel fee before you pay.",
  },
  {
    n: "02",
    title: "Build your party",
    text: "Choose a package and add-ons. Pay 50% today and the balance on arrival before gameplay, or pay in full.",
  },
  {
    n: "03",
    title: "We roll up",
    text: "We bring the trailer, provide power and set up. Your Game Coach runs the games.",
  },
];

function Index() {
  const cat = Route.useLoaderData();
  const packages = cat.ok ? cat.packages : [];
  // Staff-editable (Admin → Trailer checkout); both trailers share this value for now.
  const capacity = cat.ok ? (cat.settings.playerCapacity ?? 24) : 24;
  const fromPrice = packages.length ? Math.min(...packages.map((p) => p.price)) : null;
  const { listings, categories } = useCatalog();
  // The trailer has its own packages section above, so this grid is rentals only.
  const popular = trucksFirst(listings)
    .filter((l) => l.category !== "gaming-trucks")
    .slice(0, 8);
  // Attraction cards use the matching catalogue product's own photo and price.
  const attractionCards = useMemo(
    () =>
      attractions.flatMap((a) => {
        const l = listings.find((x) => a.match.test(x.name) && x.images[0]);
        return l ? [{ ...a, img: l.images[0], price: l.price }] : [];
      }),
    [listings],
  );
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  // The date goes into the shared event details, so the popup and booking page start from it.
  const { event, setEvent } = useCart();

  // Availability widget state.
  const [activeTab, setActiveTab] = useState(0);
  const [widgetDate, setWidgetDate] = useState(event.date ?? "");
  const [widgetDuration, setWidgetDuration] = useState(durations[1]);
  const [widgetCity, setWidgetCity] = useState("");

  // Attractions checkboxes — feed into the Build Your Event form below.
  const [checkedAttractions, setCheckedAttractions] = useState<string[]>([]);
  const toggleAttraction = (id: string) =>
    setCheckedAttractions((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id],
    );

  // Build Your Event form state.
  const buildFormRef = useRef<HTMLFormElement>(null);
  const [buildName, setBuildName] = useState("");
  const [buildEmail, setBuildEmail] = useState("");
  const [buildDate, setBuildDate] = useState("");
  const [buildCity, setBuildCity] = useState("");
  const [buildPhone, setBuildPhone] = useState("");
  const [buildBudget, setBuildBudget] = useState(budgets[0]);
  const [buildMessage, setBuildMessage] = useState("");
  const [buildStatus, setBuildStatus] = useState<"idle" | "sending" | "done" | "error">("idle");

  async function handleBuildSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBuildStatus("sending");
    try {
      await saveAvailabilityQuote({
        data: {
          name: buildName,
          email: buildEmail,
          phone: buildPhone,
          date: buildDate,
          eventType: eventTypeTabs[activeTab]?.value ?? "",
          address: buildCity,
          interests: checkedAttractions,
          hp: "",
        },
      });
      setBuildStatus("done");
      // Scroll form into view in case user is far away.
      buildFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch {
      setBuildStatus("error");
    }
  }

  function openAvailabilityModal() {
    if (widgetDate) setEvent({ date: widgetDate });
    if (widgetCity) setEvent({ address: widgetCity });
    setEvent({ eventType: eventTypeTabs[activeTab]?.value ?? "" });
    setAvailabilityOpen(true);
  }

  return (
    <>
      {/* ── HERO: split layout (photo left, availability widget right) ── */}
      <section className="hero hero-v2" aria-label="Game Zone Events — Gaming Trailer Parties">
        <img
          className="hero-bg-static"
          src={hero}
          alt="Kids gaming on the wall of screens inside the Game Zone trailer"
          fetchPriority="high"
        />
        <div className="hero-shade" />
        <div className="wrap hero-split-wrap">
          <div className="hero-left">
            <p className="eyebrow">Gaming trailers &amp; party rentals · GTA &amp; Ontario</p>
            <h1>
              GAMING PARTIES.
              <br />
              <span className="c">AT YOUR DOOR.</span>
            </h1>
            <p className="lead">
              {fromPrice !== null && <>From {dollars(fromPrice)} · </>}up to {capacity} players at
              once · we bring our own power and a Game Coach.
            </p>
            {/* Proof strip. "4.9/5 rating" and "500+ events hosted" are the client's own published
                figures (old gamezoneevents.ca booking page, Dec 2026) — not labelled "Google"
                because that page doesn't say so. Update both here if the client gives new numbers. */}
            <ul className="hero-proof">
              <li className="hero-rating">
                <Star aria-hidden="true" /> <strong>4.9/5</strong> rating
              </li>
              <li>
                <PartyPopper aria-hidden="true" /> <strong>500+</strong> events hosted
              </li>
              <li>
                <Truck aria-hidden="true" /> 24 ft &amp; 40 ft trailers
              </li>
              <li>
                <Plug aria-hidden="true" /> No power needed from you
              </li>
              <li>
                <Snowflake aria-hidden="true" /> Climate-controlled
              </li>
            </ul>
            <div className="hero-ctas">
              <a className="hero-textlink" href="#how-it-works">
                How it works ↓
              </a>
              <a className="hero-textlink" href="#packages-home">
                See packages ↓
              </a>
            </div>
          </div>

          {/* Availability widget — the one primary action above the fold. */}
          <aside className="avail-widget" aria-label="Check gaming trailer availability">
            <h3>Check your date</h3>
            <div className="avail-tabs" role="tablist" aria-label="Event type">
              {eventTypeTabs.map((t, i) => (
                <button
                  key={t.value}
                  role="tab"
                  aria-selected={activeTab === i}
                  className={activeTab === i ? "active" : undefined}
                  type="button"
                  onClick={() => setActiveTab(i)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="avail-fields">
              <div className="avail-field">
                <span>Date</span>
                <DateField
                  value={widgetDate}
                  onChange={setWidgetDate}
                  aria-label="Event date"
                  className="avail-date"
                />
              </div>
              <label className="avail-field">
                <span>Duration</span>
                <select value={widgetDuration} onChange={(e) => setWidgetDuration(e.target.value)}>
                  {durations.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="avail-field avail-city">
              <span>City / postal code</span>
              <input
                type="text"
                placeholder="e.g. Brampton or L6P"
                value={widgetCity}
                onChange={(e) => setWidgetCity(e.target.value)}
              />
            </label>
            <button
              className="btn btn-lime avail-cta"
              type="button"
              onClick={openAvailabilityModal}
            >
              Check Availability
            </button>
            <p className="avail-note">Travel and total shown before payment.</p>
          </aside>
        </div>
        <AvailabilityModal open={availabilityOpen} onOpenChange={setAvailabilityOpen} />

        {/* Trust strip — 3 items matching the Dec 16 mockup */}
        <div className="trust trust-v2">
          <div className="wrap">
            {trust.map((t) => (
              <div key={t.label}>
                <t.icon className="trust-icon" aria-hidden="true" />
                <span>
                  <strong>{t.label.replace("{CAP}", String(capacity))}</strong>
                  <span className="trust-desc">{t.desc}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS — answers "how does a truck party work?" right after the hero ── */}
      <section className="sec" id="how-it-works">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow c">How it works</p>
            <h2>From idea to party in 3 steps</h2>
          </div>
          <div className="steps">
            {steps.map((s) => (
              <div className="step" key={s.n}>
                <div className="n">{s.n}</div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── GAMING PACKAGES — the trailer's feature block ── */}
      <section className="sec sec-alt" id="packages-home">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow">Gaming trailer packages</p>
            <h2>Pick your play time</h2>
            <p>
              Every package includes a Game Coach, a climate-controlled trailer and up to {capacity}{" "}
              players gaming at one time.
            </p>
          </div>
          <div className="pkgs">
            {packages.map((p) => {
              const rec = p.minutes === 120;
              const hrs = p.minutes / 60;
              return (
                <article key={p.id} className={`pkg${rec ? " pop" : ""}`}>
                  {rec && <span className="popflag">Most popular for birthdays</span>}
                  <Gamepad2 className="pkg-icon" aria-hidden="true" />
                  <h3>{hrs} Hours</h3>
                  <p className="tag">{p.blurb}</p>
                  <div className="amt">{dollars(p.price)}</div>
                  <p className="per">
                    {hrs} hours of gaming · up to {capacity} players
                  </p>
                  <span className="beforetax">Before travel &amp; HST</span>
                  <ul>
                    {p.perks.map((k) => (
                      <li key={k}>{k}</li>
                    ))}
                  </ul>
                  <Link
                    className={`btn ${rec ? "btn-lime" : "btn-ghost"}`}
                    to="/booking-gaming-trailer"
                    search={{ hours: hrs }}
                  >
                    Choose Package
                  </Link>
                </article>
              );
            })}
            {!cat.ok && (
              <p>
                Packages couldn't load just now. Call (437) 775-6910 or{" "}
                <Link to="/booking-gaming-trailer">open the booking page</Link>.
              </p>
            )}
          </div>
          {cat.ok && (
            <div className="pkg-extra">
              <strong>Need longer?</strong>
              <span>
                Add extra hours to the 3-hour package at <b>$175 / hour</b>, subject to
                availability.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* ── MOST BOOKED RENTALS ── */}
      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow c">Add to your party</p>
            <h2>The rentals everyone adds</h2>
            <p>
              Inflatables and event rentals are quoted separately — nothing is reserved or charged
              until you agree.
            </p>
          </div>
          <nav className="cat-chips" aria-label="Rental categories">
            {categories
              .filter((c) => c.id !== "gaming-trucks")
              .map((c) => {
                const Icon = catIcon[c.id] ?? Sparkles;
                return (
                  <Link key={c.id} className="cat-chip" to="/rentals" search={{ category: c.id }}>
                    <Icon aria-hidden="true" />
                    {c.name}
                  </Link>
                );
              })}
          </nav>
          <div className="gzgrid">
            {popular.map((l) => (
              <ProductCard key={l.slug} l={l} />
            ))}
          </div>
          <p style={{ marginTop: 24 }}>
            <Link className="btn btn-ghost btn-sm" to="/rentals">
              See all rentals
            </Link>
          </p>
        </div>
      </section>

      {/* ── EVENT ATTRACTIONS ── */}
      {attractionCards.length > 0 && (
        <section className="sec sec-alt">
          <div className="wrap">
            <div className="sec-head">
              <p className="eyebrow">Add-ons &amp; extras</p>
              <h2>Event attractions</h2>
              <p>Tap any attraction to add it to your event quote below.</p>
            </div>
            <div className="attractions-grid">
              {attractionCards.map((a) => {
                const checked = checkedAttractions.includes(a.id);
                return (
                  <label key={a.id} className={`attraction-card${checked ? " checked" : ""}`}>
                    <img src={a.img} alt={a.name} loading="lazy" />
                    <div className="attraction-info">
                      <span className="attraction-name">{a.name}</span>
                      {a.price > 0 && (
                        <span className="attraction-price">From {dollars(a.price)}</span>
                      )}
                      <span className="attraction-cb-wrap">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAttraction(a.id)}
                          aria-label={`Add ${a.name} to quote`}
                        />
                        <span>{checked ? "Added to quote" : "Add to quote"}</span>
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
            <p className="attractions-note">Quote-only. Availability confirmed separately.</p>
          </div>
        </section>
      )}

      {/* ── BUILD YOUR EVENT FORM (multi-item quote; the hero widget books the trailer) ── */}
      <section className="sec build-event-sec" id="build-event">
        <div className="wrap build-event-wrap">
          <div className="build-event-left">
            <h2>Planning something bigger?</h2>
            <p>
              Corporate, school or a party with several attractions? Tell us about it and we'll put
              together a plan with the right gaming, attractions and add-ons.
            </p>
          </div>
          <form
            ref={buildFormRef}
            className="build-event-form"
            onSubmit={handleBuildSubmit}
            noValidate
          >
            {buildStatus === "done" ? (
              <div className="build-success">
                <p>Thanks! We'll be in touch within one business day to plan your event.</p>
              </div>
            ) : (
              <>
                <div className="build-row">
                  <label>
                    Name *
                    <input
                      required
                      type="text"
                      autoComplete="name"
                      placeholder="Your full name"
                      value={buildName}
                      onChange={(e) => setBuildName(e.target.value)}
                    />
                  </label>
                  <label>
                    Email *
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      placeholder="you@email.com"
                      value={buildEmail}
                      onChange={(e) => setBuildEmail(e.target.value)}
                    />
                  </label>
                </div>
                <div className="build-row">
                  <div className="build-field">
                    Event date *
                    <DateField value={buildDate} onChange={setBuildDate} aria-label="Event date" />
                  </div>
                  <label>
                    City / postal code *
                    <input
                      required
                      type="text"
                      placeholder="e.g. Brampton or L6P"
                      value={buildCity}
                      onChange={(e) => setBuildCity(e.target.value)}
                    />
                  </label>
                </div>
                <div className="build-row">
                  <label>
                    Phone (optional)
                    <input
                      type="tel"
                      autoComplete="tel"
                      placeholder="Your phone number"
                      value={buildPhone}
                      onChange={(e) => setBuildPhone(e.target.value)}
                    />
                  </label>
                  <label>
                    Budget (optional)
                    <select value={buildBudget} onChange={(e) => setBuildBudget(e.target.value)}>
                      {budgets.map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="build-full">
                  Message (optional)
                  <textarea
                    rows={3}
                    placeholder="Group size, venue, anything special…"
                    value={buildMessage}
                    onChange={(e) => setBuildMessage(e.target.value)}
                  />
                </label>
                {checkedAttractions.length > 0 && (
                  <p className="build-interests">
                    Adding to your quote:{" "}
                    {checkedAttractions
                      .map((id) => attractions.find((a) => a.id === id)?.name)
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                )}
                <button
                  className="btn btn-lime build-submit"
                  type="submit"
                  disabled={buildStatus === "sending"}
                >
                  {buildStatus === "sending" ? "Sending…" : "Request My Event Plan"}
                </button>
                {buildStatus === "error" && (
                  <p className="build-error">
                    Something went wrong. Please call (437) 775-6910 or try again.
                  </p>
                )}
              </>
            )}
          </form>
        </div>
      </section>

      {/* ── BUILT FOR YOUR EVENT ── */}
      <section className="sec sec-alt">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow">Every occasion</p>
            <h2>Built for your event</h2>
          </div>
          <div className="occ">
            {eventTypes.map((e) => (
              <Link key={e.slug} to="/events/$type" params={{ type: e.slug }}>
                <img src={e.image} alt={`${e.name} with Game Zone Events`} loading="lazy" />
                <span className="ov">
                  <h3>{e.name}</h3>
                  <p>{e.headline}</p>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── GALLERY — real Game Zone trailer photos only ── */}
      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow c">Real parties</p>
            <h2>Inside the Game Zone trailer</h2>
            <p>Real photos from Game Zone parties — the screens, the lounge and the players.</p>
          </div>
          <div className="gal">
            {gallery.map((g) => (
              <figure key={g.alt}>
                <img src={g.src} alt={g.alt} loading="lazy" />
                <figcaption>
                  <b>{g.caption}</b>
                </figcaption>
              </figure>
            ))}
          </div>
          <p style={{ marginTop: 24 }}>
            <Link className="btn btn-ghost btn-sm" to="/gaming-trucks">
              Tour the trailers
            </Link>
          </p>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="sec">
        <div className="wrap faq-wrap">
          <div>
            <div className="sec-head">
              <p className="eyebrow c">Good to know</p>
              <h2>Frequently asked questions</h2>
            </div>
            <div className="faq">
              {faqs
                .filter((f) => f.home)
                .map((f) => (
                  <details key={f.q}>
                    <summary>{f.q}</summary>
                    <p>{f.a}</p>
                  </details>
                ))}
            </div>
            <p style={{ marginTop: 18 }}>
              <Link className="btn btn-ghost btn-sm" to="/faq">
                See all FAQs
              </Link>
            </p>
          </div>
          <aside className="faq-help">
            <MessageCircle aria-hidden="true" />
            <h3>Still have questions?</h3>
            <p>Message us on WhatsApp or call — a real person on the Game Zone team answers.</p>
            <a
              className="btn btn-lime btn-sm"
              href="https://wa.me/14377756910?text=Hi%21%20I%20have%20a%20question%20about%20a%20gaming%20trailer%20party"
              target="_blank"
              rel="noopener"
            >
              WhatsApp us
            </a>
            <a className="btn btn-ghost btn-sm" href="tel:+14377756910">
              <Phone aria-hidden="true" /> (437) 775-6910
            </a>
          </aside>
        </div>
      </section>
    </>
  );
}
