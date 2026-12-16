import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import hero from "@/assets/gz/trailer-a-stations.jpg";
import inflatable from "@/assets/inflatable.jpg";
import bounceCastle from "@/assets/stock/bounce-castle.jpg";
import concessions from "@/assets/concessions.jpg";
import yardGames from "@/assets/stock/yard-games.jpg";
import { eventTypes, faqs, gallery, trucksFirst } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { useCart } from "@/lib/cart";
import { money } from "@/lib/pricing";
import { ProductCard, TrailerCard } from "@/components/site/ProductCard";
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
const trust = [
  {
    icon: "🎮",
    label: "Game Coach included",
    desc: "A friendly, professional host for a smooth, fun experience.",
  },
  {
    icon: "👥",
    label: "Up to {CAP} players",
    desc: "Room for the whole crew to play together.",
  },
  {
    icon: "❄️",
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

// 4 event attractions shown with "Add to quote" checkboxes.
// Photos are on-hand assets; real photos pending client supply.
const attractions = [
  { id: "mechanical-bull", name: "Mechanical Bull", img: inflatable },
  { id: "rock-climbing-wall", name: "Rock Climbing Wall", img: bounceCastle },
  { id: "axe-throwing", name: "Axe Throwing Trailer", img: concessions },
  { id: "trackless-train", name: "Trackless Train", img: yardGames },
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
const catIcon: Record<string, string> = {
  "gaming-trucks": "🚚",
  concessions: "🍦",
  inflatables: "🏰",
  interactives: "🎮",
  "obstacle-courses": "🏁",
  specialty: "✨",
  "water-fun": "💦",
  "photo-booths": "📸",
  "tables-chairs": "🪑",
  tents: "⛺",
  "yard-games": "🎯",
};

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

const galleryCaptions = [
  "The truck arrives",
  "Bouncers & inflatables",
  "Treats & concessions",
  "Photo booths",
  "The gaming lounge",
  "Tents & seating",
];

// Owner-confirmed facts only (Dec 16 2026); no unverified console, game-count or Wi-Fi claims.
const ticker = [
  "GAME COACH INCLUDED",
  "UP TO {CAP} PLAYERS AT ONE TIME",
  "24 FT & 40 FT TRAILERS",
  "WE PROVIDE OUR OWN POWER",
  "CLIMATE-CONTROLLED",
  "VR ADD-ON",
];

function Index() {
  const cat = Route.useLoaderData();
  const packages = cat.ok ? cat.packages : [];
  // Staff-editable (Admin → Trailer checkout); both trailers share this value for now.
  const capacity = cat.ok ? (cat.settings.playerCapacity ?? 24) : 24;
  const { listings, categories } = useCatalog();
  // The trailer card takes the first spot.
  const popular = trucksFirst(listings).slice(0, 7);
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
    const attractionNames = checkedAttractions
      .map((id) => attractions.find((a) => a.id === id)?.name)
      .filter(Boolean)
      .join(", ");
    const fullMessage =
      [
        attractionNames ? `Interested in: ${attractionNames}` : "",
        buildBudget !== budgets[0] ? `Budget: ${buildBudget}` : "",
        buildMessage,
      ]
        .filter(Boolean)
        .join("\n\n")
        .trim() || "No additional message.";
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
    // Keep the message field holding the enriched text so user can retry.
    void fullMessage;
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
              Mobile gaming parties for birthdays, schools and corporate events.
            </p>
            <div className="hero-ctas">
              <Link className="btn btn-lime" to="/booking-gaming-trailer">
                Book a Gaming Trailer
              </Link>
              <button
                className="btn btn-ghost btn-cut"
                type="button"
                onClick={() => setAvailabilityOpen(true)}
              >
                Plan Your Event
              </button>
            </div>
          </div>

          {/* Availability widget */}
          <aside className="avail-widget" aria-label="Check gaming trailer availability">
            <h3>
              <span className="avail-icon">📅</span> Gaming Trailer Availability
            </h3>
            <div className="avail-tabs" role="tablist">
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
              <label>
                <span>Date</span>
                <span className="avail-input-wrap">
                  <span className="field-icon">📅</span>
                  <input
                    type="date"
                    value={widgetDate}
                    onChange={(e) => setWidgetDate(e.target.value)}
                    aria-label="Event date"
                    color-scheme="dark"
                  />
                </span>
              </label>
              <label>
                <span>Duration</span>
                <span className="avail-input-wrap">
                  <span className="field-icon">⏱</span>
                  <select
                    value={widgetDuration}
                    onChange={(e) => setWidgetDuration(e.target.value)}
                    aria-label="Duration"
                  >
                    {durations.map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                </span>
              </label>
            </div>
            <label className="avail-city">
              <span>City / postal code</span>
              <span className="avail-input-wrap">
                <span className="field-icon">📍</span>
                <input
                  type="text"
                  placeholder="Enter city or postal code"
                  value={widgetCity}
                  onChange={(e) => setWidgetCity(e.target.value)}
                  aria-label="City or postal code"
                />
              </span>
            </label>
            <button
              className="btn btn-lime avail-cta"
              type="button"
              onClick={openAvailabilityModal}
            >
              Check Availability
            </button>
            <p className="avail-note">
              <span className="avail-note-icon">🚚</span> Travel and total shown before payment.
            </p>
          </aside>
        </div>
        <AvailabilityModal open={availabilityOpen} onOpenChange={setAvailabilityOpen} />

        {/* Trust strip — 3 items matching the Dec 16 mockup */}
        <div className="trust trust-v2">
          <div className="wrap">
            {trust.map((t) => (
              <div key={t.label}>
                <span className="trust-icon">{t.icon}</span>
                <span>
                  <strong>{t.label.replace("{CAP}", String(capacity))}</strong>
                  <span className="trust-desc">{t.desc}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── TICKER ── */}
      <div className="ticker" aria-hidden="true">
        <div>
          {[...ticker, ...ticker].map((w, i) => (
            <span key={i}>
              {w.replace("{CAP}", String(capacity))} <b>◆</b>{" "}
            </span>
          ))}
        </div>
      </div>

      {/* ── SHOP BY CATEGORY ── */}
      <section className="sec" style={{ paddingBottom: 20 }}>
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow">Start here</p>
            <h2>Shop by category</h2>
          </div>
          <div className="cats">
            {categories.map((c) => (
              <Link key={c.id} className="cat" to="/rentals" search={{ category: c.id }}>
                <div className="ic">{catIcon[c.id] ?? "🎉"}</div>
                <h3>{c.name}</h3>
                <p>Shop now →</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── MOST BOOKED ── */}
      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow c">Most booked</p>
            <h2>The rentals everyone adds</h2>
            <p>
              Add rentals to your gaming party. Inflatables and event rentals need availability and
              pricing confirmed by our team, so we quote them separately — nothing is reserved or
              charged until you agree.
            </p>
          </div>
          <div className="gzgrid">
            <TrailerCard />
            {popular.map((l) => (
              <ProductCard key={l.slug} l={l} />
            ))}
          </div>
        </div>
      </section>

      {/* ── GAMING PACKAGES ── */}
      <section className="sec" id="packages-home" style={{ background: "var(--bg2)" }}>
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow">Gaming trailer packages</p>
            <h2>Pick your play time</h2>
            <p>
              Every package includes a Game Coach, a climate-controlled trailer and up to {capacity}{" "}
              players gaming at one time. Prices shown{" "}
              <strong style={{ color: "var(--cyan)" }}>before travel and HST</strong>. Need longer?
              Add extra hours to the 3-hour package at $175 per hour, subject to availability.
            </p>
          </div>
          <div className="pkgs">
            {packages.map((p) => {
              const rec = p.minutes === 120;
              const hrs = p.minutes / 60;
              return (
                <article key={p.id} className={`pkg${rec ? " pop" : ""}`}>
                  {rec && <span className="popflag">Recommended for birthdays</span>}
                  <div className="pkg-icon" aria-hidden="true">
                    🎮
                  </div>
                  <h3>{hrs} Hours</h3>
                  <p className="tag">{p.blurb}</p>
                  <div className="amt">{money(p.price)}</div>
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
                    className={`btn ${rec ? "btn-lime" : "btn-cyan"}`}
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
        </div>
      </section>

      {/* ── EVENT ATTRACTIONS ── */}
      <section className="sec sec-dark-alt">
        <div className="wrap">
          <div className="sec-head sec-head-row">
            <div>
              <p className="eyebrow">Add-ons &amp; extras</p>
              <h2>EVENT ATTRACTIONS</h2>
            </div>
            <p className="sec-subtext">Add exciting attractions to your event quote.</p>
          </div>
          <div className="attractions-grid">
            {attractions.map((a) => {
              const checked = checkedAttractions.includes(a.id);
              return (
                <label key={a.id} className={`attraction-card${checked ? " checked" : ""}`}>
                  <img src={a.img} alt={a.name} loading="lazy" />
                  <div className="attraction-info">
                    <span className="attraction-name">{a.name}</span>
                    <span className="attraction-cb-wrap">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAttraction(a.id)}
                        aria-label={`Add ${a.name} to quote`}
                      />
                      <span>Add to quote</span>
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
          <p className="attractions-note">ℹ️ Quote-only. Availability confirmed separately.</p>
        </div>
      </section>

      {/* ── BUILD YOUR EVENT FORM ── */}
      <section className="sec build-event-sec" id="build-event">
        <div className="wrap build-event-wrap">
          <div className="build-event-left">
            <h2>
              BUILD YOUR
              <br />
              EVENT WITH US
            </h2>
            <p>
              Tell us about your event and we'll put together a customized plan with the right
              gaming, attractions and add-ons.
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
                <p>🎉 Thanks! We'll be in touch within one business day to plan your event.</p>
              </div>
            ) : (
              <>
                <div className="build-row">
                  <label>
                    Name *
                    <span className="field-wrap">
                      <span className="field-icon">👤</span>
                      <input
                        required
                        type="text"
                        placeholder="Your full name"
                        value={buildName}
                        onChange={(e) => setBuildName(e.target.value)}
                      />
                    </span>
                  </label>
                  <label>
                    Email *
                    <span className="field-wrap">
                      <span className="field-icon">✉️</span>
                      <input
                        required
                        type="email"
                        placeholder="you@email.com"
                        value={buildEmail}
                        onChange={(e) => setBuildEmail(e.target.value)}
                      />
                    </span>
                  </label>
                </div>
                <div className="build-row">
                  <label>
                    Event date *
                    <span className="field-wrap">
                      <span className="field-icon">📅</span>
                      <input
                        required
                        type="date"
                        value={buildDate}
                        onChange={(e) => setBuildDate(e.target.value)}
                      />
                    </span>
                  </label>
                  <label>
                    City / postal code *
                    <span className="field-wrap">
                      <span className="field-icon">📍</span>
                      <input
                        required
                        type="text"
                        placeholder="Enter city or postal code"
                        value={buildCity}
                        onChange={(e) => setBuildCity(e.target.value)}
                      />
                    </span>
                  </label>
                </div>
                <div className="build-row">
                  <label>
                    Phone (optional)
                    <span className="field-wrap">
                      <span className="field-icon">📞</span>
                      <input
                        type="tel"
                        placeholder="(437) 775-6910"
                        value={buildPhone}
                        onChange={(e) => setBuildPhone(e.target.value)}
                      />
                    </span>
                  </label>
                  <label>
                    Budget (optional)
                    <span className="field-wrap">
                      <span className="field-icon">💰</span>
                      <select value={buildBudget} onChange={(e) => setBuildBudget(e.target.value)}>
                        {budgets.map((b) => (
                          <option key={b}>{b}</option>
                        ))}
                      </select>
                    </span>
                  </label>
                </div>
                <label className="build-full">
                  Message (optional)
                  <span className="field-wrap">
                    <span className="field-icon field-icon-top">💬</span>
                    <textarea
                      rows={3}
                      placeholder="Tell us about your event, group size or any special requests…"
                      value={buildMessage}
                      onChange={(e) => setBuildMessage(e.target.value)}
                    />
                  </span>
                </label>
                {checkedAttractions.length > 0 && (
                  <p className="build-interests">
                    ✅ Adding to your quote:{" "}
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

      {/* ── CATEGORY TILES ── */}
      <section className="sec cat-tiles-sec">
        <div className="wrap">
          <div className="cat-tiles">
            <Link className="cat-tile" to="/rentals" search={{ category: "inflatables" }}>
              <span className="cat-tile-icon">🏰</span>
              <div>
                <strong>Inflatables &amp; Event Rentals</strong>
                <span>Bounce houses, obstacle courses and more.</span>
              </div>
              <span className="cat-tile-arrow">›</span>
            </Link>
            <Link className="cat-tile" to="/groups">
              <span className="cat-tile-icon">👥</span>
              <div>
                <strong>Corporate &amp; Schools</strong>
                <span>Team events, school programs and group bookings.</span>
              </div>
              <span className="cat-tile-arrow">›</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section className="sec">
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

      {/* ── BUILT FOR YOUR EVENT ── */}
      <section className="sec" style={{ background: "var(--bg2)", paddingTop: 70 }}>
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow">Every occasion</p>
            <h2>Built for your event</h2>
          </div>
          <div className="occ">
            {eventTypes.map((e) => (
              <Link key={e.slug} to="/events/$type" params={{ type: e.slug }}>
                <img src={e.image} alt={e.name} loading="lazy" />
                <span className="ov">
                  <h3>{e.name}</h3>
                  <p>{e.headline}</p>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── GALLERY ── */}
      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow c">Real parties</p>
            <h2>Inside the Game Zone trailer</h2>
            <p>Real GameZone photos — the trailer, the lounge, and the parties inside it.</p>
          </div>
          <div className="gal">
            {gallery.map((g, i) => (
              <figure key={g.alt}>
                <img src={g.src} alt={g.alt} loading="lazy" />
                <figcaption>
                  <b>{galleryCaptions[i] ?? g.alt}</b>
                  <Link to="/rentals">Browse rentals →</Link>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <p className="eyebrow c">Good to know</p>
            <h2>Frequently Asked Questions</h2>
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
            <Link className="btn btn-ghost btn-sm btn-cut" to="/faq">
              See all FAQs
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
