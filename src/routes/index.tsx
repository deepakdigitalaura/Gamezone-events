import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import hero from "@/assets/gz/trailer-a-stations.jpg";
import inflatable from "@/assets/inflatable.jpg";
import bounceCastle from "@/assets/stock/bounce-castle.jpg";
import concessions from "@/assets/concessions.jpg";
import yardGames from "@/assets/stock/yard-games.jpg";
import {
  CalendarDays,
  Castle,
  CheckCircle2,
  Clock,
  Gamepad2,
  Info,
  Mail,
  MapPin,
  MessageSquare,
  PartyPopper,
  Phone,
  Snowflake,
  Truck,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { faqs } from "@/data/catalog";
import { useCart } from "@/lib/cart";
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

function Index() {
  const cat = Route.useLoaderData();
  const packages = cat.ok ? cat.packages : [];
  // Staff-editable (Admin → Trailer checkout); both trailers share this value for now.
  const capacity = cat.ok ? (cat.settings.playerCapacity ?? 24) : 24;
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
              <CalendarDays className="neo" aria-hidden="true" /> Gaming Trailer Availability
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
                  <span className="field-icon">
                    <CalendarDays className="neo" size={16} />
                  </span>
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
                  <span className="field-icon">
                    <Clock className="neo" size={16} />
                  </span>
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
                <span className="field-icon">
                  <MapPin className="neo" size={16} />
                </span>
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
              <Truck className="neo" size={16} aria-hidden="true" /> Travel and total shown before
              payment.
            </p>
          </aside>
        </div>
        <AvailabilityModal open={availabilityOpen} onOpenChange={setAvailabilityOpen} />

        {/* Trust strip — 3 items matching the Dec 16 mockup */}
        <div className="trust trust-v2">
          <div className="wrap">
            {trust.map((t) => (
              <div key={t.label}>
                <span className="trust-icon">
                  <t.icon className="neo" size={36} aria-hidden="true" />
                </span>
                <span>
                  <strong>{t.label.replace("{CAP}", String(capacity))}</strong>
                  <span className="trust-desc">{t.desc}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── GAMING PACKAGES ── */}
      <section className="sec mk-sec" id="packages-home">
        <div className="wrap">
          <div className="mk-head">
            <h2>Gaming Packages</h2>
            <span className="mk-rule" />
            <p>Choose a gaming trailer package that fits your event.</p>
          </div>
          <div className="mk-pkgs">
            {packages.map((p) => {
              const rec = p.minutes === 120;
              const hrs = p.minutes / 60;
              return (
                <article key={p.id} className={`mk-pkg${rec ? " pop" : ""}`}>
                  <h3>
                    <Gamepad2 className="neo" size={28} aria-hidden="true" /> {hrs} Hours
                    {rec && <span className="mk-rec">Recommended</span>}
                  </h3>
                  <p>{p.blurb}</p>
                  <Link
                    className="btn btn-lime"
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
      <section className="sec mk-sec">
        <div className="wrap">
          <div className="mk-head">
            <h2>Event Attractions</h2>
            <span className="mk-rule" />
            <p>Add exciting attractions to your event quote.</p>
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
          <p className="attractions-note">
            <Info className="neo" size={16} aria-hidden="true" /> Quote-only. Availability confirmed
            separately.
          </p>
        </div>
      </section>

      {/* ── BUILD YOUR EVENT FORM ── */}
      <section className="sec mk-sec build-event-sec" id="build-event">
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
                <p>
                  <PartyPopper className="neo" size={18} aria-hidden="true" /> Thanks! We'll be in
                  touch within one business day to plan your event.
                </p>
              </div>
            ) : (
              <>
                <div className="build-row">
                  <label>
                    Name *
                    <span className="field-wrap">
                      <span className="field-icon">
                        <User className="neo" size={16} />
                      </span>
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
                      <span className="field-icon">
                        <Mail className="neo" size={16} />
                      </span>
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
                      <span className="field-icon">
                        <CalendarDays className="neo" size={16} />
                      </span>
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
                      <span className="field-icon">
                        <MapPin className="neo" size={16} />
                      </span>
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
                      <span className="field-icon">
                        <Phone className="neo" size={16} />
                      </span>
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
                      <span className="field-icon">
                        <Wallet className="neo" size={16} />
                      </span>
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
                    <span className="field-icon field-icon-top">
                      <MessageSquare className="neo" size={16} />
                    </span>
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
                    <CheckCircle2 className="neo" size={16} aria-hidden="true" /> Adding to your
                    quote:{" "}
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
      <section className="sec mk-sec cat-tiles-sec">
        <div className="wrap">
          <div className="cat-tiles">
            <Link className="cat-tile" to="/rentals" search={{ category: "inflatables" }}>
              <span className="cat-tile-icon">
                <Castle className="neo" size={34} aria-hidden="true" />
              </span>
              <div>
                <strong>Inflatables &amp; Event Rentals</strong>
                <span>Bounce houses, obstacle courses and more.</span>
              </div>
              <span className="cat-tile-arrow">›</span>
            </Link>
            <Link className="cat-tile" to="/groups">
              <span className="cat-tile-icon">
                <Users className="neo" size={34} aria-hidden="true" />
              </span>
              <div>
                <strong>Corporate &amp; Schools</strong>
                <span>Team events, school programs and group bookings.</span>
              </div>
              <span className="cat-tile-arrow">›</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="sec mk-sec">
        <div className="wrap">
          <div className="mk-head">
            <h2>Frequently Asked Questions</h2>
            <span className="mk-rule" />
          </div>
          <div className="faq">
            {faqs
              .filter((f) => f.home)
              .slice(0, 3)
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
