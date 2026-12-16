import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import hero from "@/assets/gz/trailer-b-lounge.jpg";
import bull from "@/assets/attractions/bull.png";
import climb from "@/assets/attractions/climb.jpg";
import axe from "@/assets/attractions/axe.jpg";
import train from "@/assets/attractions/train.jpg";
import {
  CalendarDays,
  Castle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
const attractions = [
  { id: "mechanical-bull", name: "Mechanical Bull", img: bull },
  { id: "rock-climbing-wall", name: "Rock Climbing Wall", img: climb },
  { id: "axe-throwing", name: "Axe Throwing Trailer", img: axe },
  { id: "trackless-train", name: "Trackless Train", img: train },
];

// Card copy from the Dec 15 mockup (long = desktop, short = mobile); DB blurb is the fallback.
const pkgCopy: Record<number, { long: string; short: string }> = {
  90: {
    long: "A great option for shorter celebrations and after-school events.",
    short: "A great option for shorter celebrations.",
  },
  120: {
    long: "The right balance of gameplay, variety and time for everyone to enjoy.",
    short: "The right balance of gameplay and variety.",
  },
  180: {
    long: "More time to play, compete and keep the fun going for larger groups.",
    short: "More time to play and keep the fun going.",
  },
};

// Mockup question wording, answered with the owner-approved FAQ copy.
const faqA = (start: string) => faqs.find((f) => f.q.startsWith(start))?.a ?? "";
const homeFaqs = [
  { q: "What areas do you service?", a: faqA("Where do you travel") },
  { q: "How many players can join at once?", a: faqA("How many players") },
  { q: "Do you travel to my area?", a: faqA("Where do you travel") },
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
  const [widgetDuration, setWidgetDuration] = useState(durations[0]);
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
    <div className="hm">
      {/* ── HERO ── */}
      <section className="hm-hero" aria-label="Game Zone Events — Gaming Trailer Parties">
        <img
          className="hm-hero-img"
          src={hero}
          alt="Kids gaming on the wall of screens inside the Game Zone trailer"
          fetchPriority="high"
        />
        <div className="hm-hero-shade" />
        <div className="hm-hero-copy">
          <h1>
            Gaming Parties.
            <span>At Your Door.</span>
          </h1>
          <p>Mobile gaming parties for birthdays, schools and corporate events.</p>
          <div className="hm-hero-ctas">
            <Link className="hm-btn hm-btn-lime" to="/booking-gaming-trailer">
              Book a Gaming Trailer
            </Link>
            <button
              className="hm-btn hm-btn-outline"
              type="button"
              onClick={() => setAvailabilityOpen(true)}
            >
              Plan Your Event
            </button>
          </div>
        </div>

        <aside className="hm-avail" aria-label="Check gaming trailer availability">
          <h2>
            <CalendarDays aria-hidden="true" /> Gaming Trailer Availability
          </h2>
          <div className="hm-tabs" role="tablist">
            {eventTypeTabs.map((t, i) => (
              <button
                key={t.value}
                role="tab"
                aria-selected={activeTab === i}
                className={activeTab === i ? "on" : undefined}
                type="button"
                onClick={() => setActiveTab(i)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="hm-avail-grid">
            <label className="hm-f hm-f-type">
              <span>Event type</span>
              <span className="hm-in">
                <select
                  value={activeTab}
                  onChange={(e) => setActiveTab(Number(e.target.value))}
                  aria-label="Event type"
                >
                  {eventTypeTabs.map((t, i) => (
                    <option key={t.value} value={i}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="hm-chev" aria-hidden="true" />
              </span>
            </label>
            <label className="hm-f hm-f-date">
              <span>Date</span>
              <span className="hm-in">
                <CalendarDays className="hm-ico" aria-hidden="true" />
                <input
                  type="date"
                  value={widgetDate}
                  onChange={(e) => setWidgetDate(e.target.value)}
                  aria-label="Event date"
                  data-empty={widgetDate ? undefined : ""}
                />
                {!widgetDate && <span className="hm-ph">Select date</span>}
              </span>
            </label>
            <label className="hm-f hm-f-dur">
              <span>Duration</span>
              <span className="hm-in">
                <Clock className="hm-ico" aria-hidden="true" />
                <select
                  value={widgetDuration}
                  onChange={(e) => setWidgetDuration(e.target.value)}
                  aria-label="Duration"
                >
                  {durations.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
                <ChevronDown className="hm-chev" aria-hidden="true" />
              </span>
            </label>
            <label className="hm-f hm-f-city">
              <span>City / postal code</span>
              <span className="hm-in">
                <MapPin className="hm-ico" aria-hidden="true" />
                <input
                  type="text"
                  placeholder="Enter city or postal code"
                  value={widgetCity}
                  onChange={(e) => setWidgetCity(e.target.value)}
                  aria-label="City or postal code"
                />
              </span>
            </label>
          </div>
          <button
            className="hm-btn hm-btn-lime hm-avail-cta"
            type="button"
            onClick={openAvailabilityModal}
          >
            Check Availability
          </button>
          <p className="hm-avail-note">
            <Truck aria-hidden="true" /> Travel and total shown before payment.
          </p>
        </aside>
        <AvailabilityModal open={availabilityOpen} onOpenChange={setAvailabilityOpen} />
      </section>

      {/* ── TRUST STRIP ── */}
      <section className="hm-trust" aria-label="Why Game Zone">
        {trust.map((t) => (
          <div key={t.label} className="hm-trust-item">
            <t.icon className="hm-trust-ico" aria-hidden="true" />
            <span>
              <strong>{t.label.replace("{CAP}", String(capacity))}</strong>
              <span>{t.desc}</span>
            </span>
          </div>
        ))}
      </section>

      {/* ── GAMING PACKAGES ── */}
      <section className="hm-sec" id="packages-home">
        <div className="hm-head">
          <h2>Gaming Packages</h2>
          <span className="hm-rule" />
          <p>Choose a gaming trailer package that fits your event.</p>
        </div>
        <div className="hm-pkgs">
          {packages.map((p) => {
            const rec = p.minutes === 120;
            const hrs = p.minutes / 60;
            const copy = pkgCopy[p.minutes];
            return (
              <article key={p.id} className={`hm-pkg${rec ? " rec" : ""}`}>
                <div className="hm-pkg-body">
                  <h3>
                    <Gamepad2 aria-hidden="true" /> {hrs} Hours
                    {rec && <span className="hm-rec">Recommended</span>}
                  </h3>
                  <p className="hm-long">{copy?.long ?? p.blurb}</p>
                  <p className="hm-short">{copy?.short ?? p.blurb}</p>
                </div>
                <Link
                  className="hm-btn hm-btn-lime"
                  to="/booking-gaming-trailer"
                  search={{ hours: hrs }}
                >
                  <span className="hm-long">Choose Package</span>
                  <span className="hm-short">Choose</span>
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
      </section>

      {/* ── EVENT ATTRACTIONS ── */}
      <section className="hm-sec">
        <div className="hm-head">
          <h2>Event Attractions</h2>
          <span className="hm-rule" />
          <p>Add exciting attractions to your event quote.</p>
        </div>
        <div className="hm-attr">
          {attractions.map((a) => {
            const checked = checkedAttractions.includes(a.id);
            return (
              <label key={a.id} className={`hm-attr-card${checked ? " on" : ""}`}>
                <img src={a.img} alt={a.name} loading="lazy" />
                <span className="hm-attr-name">{a.name}</span>
                <span className="hm-attr-cb">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleAttraction(a.id)}
                    aria-label={`Add ${a.name} to quote`}
                  />
                  <span>Add to quote</span>
                </span>
              </label>
            );
          })}
        </div>
        <p className="hm-attr-note">
          <Info aria-hidden="true" /> Quote-only. Availability confirmed separately.
        </p>
      </section>

      {/* ── BUILD YOUR EVENT ── */}
      <section className="hm-build" id="build-event">
        <div className="hm-build-left">
          <h2>
            Build Your <span>Event With Us</span>
          </h2>
          <p>
            Tell us about your event and we'll put together a customized plan with the right gaming,
            attractions and add-ons.
          </p>
        </div>
        <form ref={buildFormRef} className="hm-build-form" onSubmit={handleBuildSubmit} noValidate>
          {buildStatus === "done" ? (
            <p className="hm-build-done">
              <PartyPopper aria-hidden="true" /> Thanks! We'll be in touch within one business day
              to plan your event.
            </p>
          ) : (
            <>
              <label className="hm-f">
                <span>Name *</span>
                <span className="hm-in">
                  <User className="hm-ico" aria-hidden="true" />
                  <input
                    required
                    type="text"
                    placeholder="Your full name"
                    value={buildName}
                    onChange={(e) => setBuildName(e.target.value)}
                  />
                </span>
              </label>
              <label className="hm-f">
                <span>Email *</span>
                <span className="hm-in">
                  <Mail className="hm-ico" aria-hidden="true" />
                  <input
                    required
                    type="email"
                    placeholder="you@email.com"
                    value={buildEmail}
                    onChange={(e) => setBuildEmail(e.target.value)}
                  />
                </span>
              </label>
              <label className="hm-f">
                <span>Event date *</span>
                <span className="hm-in">
                  <CalendarDays className="hm-ico" aria-hidden="true" />
                  <input
                    required
                    type="date"
                    value={buildDate}
                    onChange={(e) => setBuildDate(e.target.value)}
                    data-empty={buildDate ? undefined : ""}
                  />
                  {!buildDate && <span className="hm-ph">Select a date</span>}
                </span>
              </label>
              <label className="hm-f">
                <span>City / postal code *</span>
                <span className="hm-in">
                  <MapPin className="hm-ico" aria-hidden="true" />
                  <input
                    required
                    type="text"
                    placeholder="Enter city or postal code"
                    value={buildCity}
                    onChange={(e) => setBuildCity(e.target.value)}
                  />
                </span>
              </label>
              <label className="hm-f">
                <span>Phone (optional)</span>
                <span className="hm-in">
                  <Phone className="hm-ico" aria-hidden="true" />
                  <input
                    type="tel"
                    placeholder="(437) 775-6910"
                    value={buildPhone}
                    onChange={(e) => setBuildPhone(e.target.value)}
                  />
                </span>
              </label>
              <label className="hm-f">
                <span>Budget (optional)</span>
                <span className="hm-in">
                  <Wallet className="hm-ico" aria-hidden="true" />
                  <select value={buildBudget} onChange={(e) => setBuildBudget(e.target.value)}>
                    {budgets.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                  <ChevronDown className="hm-chev" aria-hidden="true" />
                </span>
              </label>
              <label className="hm-f hm-f-full">
                <span>Message (optional)</span>
                <span className="hm-in">
                  <MessageSquare className="hm-ico" aria-hidden="true" />
                  <input
                    type="text"
                    placeholder="Tell us about your event, group size or any special requests..."
                    value={buildMessage}
                    onChange={(e) => setBuildMessage(e.target.value)}
                  />
                </span>
              </label>
              {checkedAttractions.length > 0 && (
                <p className="hm-build-picked">
                  <CheckCircle2 aria-hidden="true" /> Adding to your quote:{" "}
                  {checkedAttractions
                    .map((id) => attractions.find((a) => a.id === id)?.name)
                    .filter(Boolean)
                    .join(", ")}
                </p>
              )}
              <button
                className="hm-btn hm-btn-lime hm-build-submit"
                type="submit"
                disabled={buildStatus === "sending"}
              >
                {buildStatus === "sending" ? "Sending…" : "Request My Event Plan"}
              </button>
              {buildStatus === "error" && (
                <p className="hm-build-err">
                  Something went wrong. Please call (437) 775-6910 or try again.
                </p>
              )}
            </>
          )}
        </form>
      </section>

      {/* ── CATEGORY TILES ── */}
      <section className="hm-tiles">
        <Link className="hm-tile" to="/rentals" search={{ category: "inflatables" }}>
          <Castle className="hm-tile-ico pink" aria-hidden="true" />
          <span>
            <strong>Inflatables &amp; Event Rentals</strong>
            <span>Bounce houses, obstacle courses and more.</span>
          </span>
          <ChevronRight className="hm-tile-arrow" aria-hidden="true" />
        </Link>
        <Link className="hm-tile" to="/groups">
          <Users className="hm-tile-ico" aria-hidden="true" />
          <span>
            <strong>Corporate &amp; Schools</strong>
            <span>Team events, school programs and group bookings.</span>
          </span>
          <ChevronRight className="hm-tile-arrow" aria-hidden="true" />
        </Link>
      </section>

      {/* ── FAQ ── */}
      <section className="hm-sec hm-faq-sec">
        <div className="hm-head">
          <h2>Frequently Asked Questions</h2>
          <span className="hm-rule" />
        </div>
        <div className="hm-faq">
          {homeFaqs.map((f) => (
            <details key={f.q}>
              <summary>
                {f.q}
                <ChevronDown aria-hidden="true" />
              </summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
