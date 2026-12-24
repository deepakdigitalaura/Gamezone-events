// Shared building blocks of Ismail's v2.8.1 design (views/site.js components), as React on our
// data. Classes come from src/styles/gamezone.css. Copy is his approved text unless marked.
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import type { Listing } from "@/data/catalog";
import content from "@/data/iz-content.json";
import { saveAvailabilityQuote } from "@/lib/truck.functions";
import { PlayIcon } from "./icons";
import { checkForm } from "@/lib/form-errors";
import { toggleQuote, useQuote } from "@/lib/quote";

export const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;

export function SecHead({ title, lead, h1 }: { title: ReactNode; lead?: ReactNode; h1?: boolean }) {
  return (
    <div className="sec-head">
      {h1 ? <h1>{title}</h1> : <h2>{title}</h2>}
      {lead && <p>{lead}</p>}
    </div>
  );
}

export function Crumbs({ list }: { list: [string, string][] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <ol>
        {list.map(([href, label], i) =>
          i === list.length - 1 ? (
            <li key={href} aria-current="page">
              {label}
            </li>
          ) : (
            <li key={href}>
              <a href={href}>{label}</a>
            </li>
          ),
        )}
      </ol>
    </nav>
  );
}

// ---------- packages ----------
export type Pkg = { id: string; name: string; minutes: number; price: number; perks: string[] };

/** His card copy per duration; the price and name always come from our live package rows. */
export const PKG_COPY: Record<number, { tag: string; features: string[]; rec?: true }> = {
  90: {
    tag: "A shorter gaming celebration.",
    features: [
      "1.5 hours of gaming",
      "Game Coach included",
      "Climate-controlled trailer",
      "We supply the power",
    ],
  },
  120: {
    tag: "More time to settle in and enjoy the games.",
    features: [
      "2 hours of gaming",
      "Game Coach included",
      "Climate-controlled trailer",
      "We supply the power",
    ],
    rec: true,
  },
  180: {
    tag: "Keep the party going, with one eligible activity included.",
    features: [
      "3 hours of gaming",
      "One included activity: VR, Soccer Dart or Basketball",
      "Game Coach included",
      "Climate-controlled trailer",
    ],
  },
};

export function PackageCards({
  packages,
  extraHour = 175,
  occasion,
}: {
  packages: Pkg[];
  extraHour?: number;
  /** his packageCards link option: carry the occasion into the booking flow */
  occasion?: string;
}) {
  return (
    <>
      <div className="pkgs" id="packages">
        {packages.map((p) => {
          const c = PKG_COPY[p.minutes];
          const hours = p.minutes / 60;
          return (
            <article key={p.id} className={`pkg${c?.rec ? " rec" : ""}`}>
              <div className="pkg-top">
                <h3>{hours} hours</h3>
                {c?.rec && <span className="rec-flag">Recommended</span>}
              </div>
              <p className="pkg-price">{dollars(p.price)}</p>
              <p className="pkg-tag">{c?.tag ?? p.name}</p>
              <ul className="ticks">
                {(c?.features ?? p.perks).map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <Link
                className={`btn ${c?.rec ? "btn-lime" : "btn-ghost"}`}
                to="/booking-gaming-trailer"
                search={occasion ? { hours, occasion } : { hours }}
              >
                Choose Package
              </Link>
            </article>
          );
        })}
      </div>
      <p className="fine">
        Prices before travel and HST. Need more time? After 3 hours, gaming is +{dollars(extraHour)}{" "}
        per hour, subject to availability.
      </p>
    </>
  );
}

export function Steps({ list }: { list: [string, string][] }) {
  return (
    <ol className="steps">
      {list.map(([t, d]) => (
        <li key={t}>
          <h3>{t}</h3>
          <p>{d}</p>
        </li>
      ))}
    </ol>
  );
}

export function Logistics() {
  return (
    <div className="logistics">
      <h2>A little space, a lot of gaming</h2>
      <p>
        Allow approximately 3–5 car lengths for our truck and trailer together. Tell us about
        slopes, gates, access or generator restrictions so we can check the site. We provide gaming
        power; you arrange venue and parking permission.
      </p>
    </div>
  );
}

export const GALLERY = [
  ["photo-group", "Shared multiplayer games"],
  ["photo-back-wall", "Sports, racing and party games"],
  ["photo-lounge", "Climate-controlled seating"],
  ["photo-screens", "Wall-to-wall screens"],
  ["photo-wide", "Room to spread out"],
  ["photo-two-screens", "Plenty of game choices"],
] as const;

/** his gallery(n): trailer photos that open in the lightbox */
export function TrailerGallery({ n = 6 }: { n?: number }) {
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  return (
    <>
      <div className="gallery">
        {GALLERY.slice(0, n).map(([f, c]) => (
          <figure key={f}>
            <button
              type="button"
              className="zoom"
              aria-label={`Enlarge photo: ${c}`}
              onClick={() =>
                setZoom({ src: `/iz/${f}.webp`, alt: `${c} inside a GameZone trailer` })
              }
            >
              <img
                src={`/iz/${f}-sm.webp`}
                alt={`${c} inside a GameZone trailer`}
                loading="lazy"
                width={640}
                height={427}
              />
            </button>
            <figcaption>{c}</figcaption>
          </figure>
        ))}
      </div>
      <Lightbox src={zoom?.src ?? null} alt={zoom?.alt ?? ""} onClose={() => setZoom(null)} />
    </>
  );
}

export function InclusionNote() {
  return (
    <div className="inclusion" id="included">
      <div>
        <h3>Three hours? Pick an activity on us.</h3>
        <p>
          Choose VR headset, Soccer Dart or Basketball inflatable as your one included activity,
          subject to stock, site and supervision. You can also decline it; paid extras stay
          optional.
        </p>
      </div>
      <Link className="btn btn-ghost btn-sm" to="/booking-gaming-trailer" search={{ hours: 3 }}>
        Book 3 hours
      </Link>
    </div>
  );
}

// ---------- rentals ----------
/**
 * His compact rental card. Partner items are quote-only (client rule), so the one action opens our
 * real request form for that item rather than a multi-item quote list (that list is not built yet).
 */
export function PartnerCard({ l, cat }: { l: Listing; cat?: string | undefined }) {
  const img = l.images[0] ?? "/iz/tent-3x2.webp";
  const inQ = useQuote().has(l.slug);
  return (
    <article className="pcard">
      <Link
        className="pcard-img fit-cover"
        to="/rentals/$slug"
        params={{ slug: l.slug }}
        tabIndex={-1}
        aria-hidden="true"
        style={{ ["--img" as string]: `url('${img}')` }}
      >
        <img src={img} alt="" loading="lazy" width={480} height={320} />
      </Link>
      {cat && <span className="pcard-badge">{cat}</span>}
      <div className="pcard-b">
        <h3>
          <Link to="/rentals/$slug" params={{ slug: l.slug }}>
            {l.name}
          </Link>
        </h3>
        {l.description && <p className="pcard-use">{l.description}</p>}
        <p className="pcard-price quote">Request a quote</p>
        <button
          type="button"
          className={`btn btn-lime btn-sm btn-block pcard-add${inQ ? " is-added" : ""}`}
          aria-pressed={inQ}
          title={inQ ? "Tap again to remove" : undefined}
          onClick={() => toggleQuote(l.slug, l.name)}
        >
          <span className="sr">{l.name}: </span>
          {inQ ? "Added ✓" : "Add to Event Quote"}
        </button>
      </div>
    </article>
  );
}

// ---------- FAQ ----------
export type Faq = { id: string; q: string; a: string; cat?: string; home?: boolean };
export const FAQS = content.faqs as Faq[];

export function FaqList({ faqs }: { faqs: Faq[] }) {
  return (
    <div className="faq">
      {faqs.map((f) => (
        <details key={f.id} id={`faq-${f.id}`}>
          <summary>{f.q}</summary>
          <p>{f.a}</p>
        </details>
      ))}
    </div>
  );
}

// ---------- photos ----------
export function Lightbox({
  src,
  alt,
  onClose,
}: {
  src: string | null;
  alt: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!src) return;
    document.body.classList.add("no-scroll");
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => {
      document.body.classList.remove("no-scroll");
      window.removeEventListener("keydown", k);
    };
  }, [src, onClose]);
  if (!src) return null;
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Photo" onClick={onClose}>
      <button
        type="button"
        className="lb-close"
        aria-label="Close photo"
        autoFocus
        onClick={onClose}
      >
        ×
      </button>
      <img src={src} alt={alt} />
    </div>
  );
}

/** A video that loads only when the visitor presses play (his data-play behaviour). */
export function OnDemandVideo({
  poster,
  src,
  label,
}: {
  poster: string;
  src: string;
  label: string;
}) {
  const [on, setOn] = useState(false);
  return (
    <>
      <video
        className="ondemand"
        muted={!on}
        loop
        playsInline
        preload="none"
        poster={poster}
        aria-label={label}
        controls={on}
        autoPlay={on}
        {...(on ? { src } : {})}
      />
      {!on && (
        <button
          type="button"
          className="playbtn"
          aria-label="Watch the walkthrough"
          onClick={() => setOn(true)}
        >
          <PlayIcon />
          <span>Watch the Walkthrough</span>
        </button>
      )}
    </>
  );
}

export function Bento() {
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  const t = (f: string, cap: string, cls: string) => (
    <figure className={`bt ${cls}`}>
      <button
        type="button"
        className="zoom"
        aria-label={`Enlarge photo: ${cap}`}
        onClick={() => setZoom({ src: `/iz/${f}.webp`, alt: `${cap} inside a GameZone trailer` })}
      >
        <img
          src={`/iz/${f}${cls === "bt-a" || cls === "bt-e" ? "" : "-sm"}.webp`}
          alt={`${cap} inside a GameZone trailer`}
          loading="lazy"
          width={900}
          height={600}
        />
      </button>
      <figcaption>{cap}</figcaption>
    </figure>
  );
  return (
    <>
      <div className="bento">
        {t("t40-1", "Shared multiplayer games", "bt-a")}
        {t("photo-back-wall", "Sports, racing and party games", "bt-b")}
        {t("photo-lounge", "Climate-controlled seating", "bt-c")}
        <figure className="bt bt-v">
          <OnDemandVideo
            poster="/iz/reel.webp"
            src="/iz/reel.mp4"
            label="Trailer walkthrough video"
          />
        </figure>
        {t("photo-screens", "Wall-to-wall screens", "bt-d")}
        {t("t40-2", "Room for the whole group", "bt-e")}
        {t("photo-two-screens", "Plenty of game choices", "bt-f")}
      </div>
      <Lightbox src={zoom?.src ?? null} alt={zoom?.alt ?? ""} onClose={() => setZoom(null)} />
    </>
  );
}

const STAR = "m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z";
export function Stars() {
  return (
    <span className="stars" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} viewBox="0 0 24 24">
          <path d={STAR} />
        </svg>
      ))}
    </span>
  );
}

export function RatingBadge({ cls = "" }: { cls?: string }) {
  return (
    <div className={`rating-badge ${cls}`} role="img" aria-label="5-star rated on Google Reviews">
      <span className="rb-tile">
        <img src="/iz/google-g.svg" alt="" width={34} height={34} />
      </span>
      <span className="rb-txt">
        <Stars />
        <b>5-Star Rated</b>
        <span>on Google Reviews</span>
      </span>
    </div>
  );
}

// ---------- the "Build your event" planner (his plannerForm), saved as a lead ----------
export const OCCASIONS = [
  "Birthday",
  "School or camp",
  "Corporate event",
  "Graduation",
  "Youth group",
  "Community event",
  "Family celebration",
  "Other",
];
const BUDGETS = [
  "Not sure yet",
  "Under $500",
  "$500–$1,000",
  "$1,000–$2,500",
  "$2,500–$5,000",
  "$5,000+",
];
const INTERESTS = [
  "Gaming trailer",
  "Inflatables",
  "Interactive activities",
  "Concessions",
  "Tents, tables & chairs",
  "Owned extras (VR, karaoke, yard games)",
];

export function PlannerForm({ occasion = "" }: { occasion?: string } = {}) {
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [err, setErr] = useState("");
  const [ref, setRef] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!checkForm(e.currentTarget)) return;
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "");
    setStatus("sending");
    setErr("");
    try {
      const r = await saveAvailabilityQuote({
        data: {
          name: s("name"),
          email: s("email"),
          phone: s("phone"),
          date: f.get("date_flexible") ? "Not sure yet" : s("event_date"),
          eventType: s("event_type"),
          address: s("city"),
          interests: f.getAll("activities").map(String),
          guests: s("guests"),
          budget: s("budget"),
          message: s("message"),
          marketing: f.get("marketing") === "1",
          hp: s("website"),
        },
      });
      if (r.ok) {
        setRef(`GZE-${r.id.slice(0, 8).toUpperCase()}`);
        setStatus("done");
      } else {
        setErr(r.error);
        setStatus("error");
      }
    } catch {
      setErr("Something went wrong. Please call 437-775-6910 or try again.");
      setStatus("error");
    }
  }

  if (status === "done")
    return (
      <div className="enq panel">
        <div className="enq-ok" role="status">
          <h3>Thanks, we’ve got your event details.</h3>
          {ref && (
            <p>
              Your reference: <strong>{ref}</strong>
            </p>
          )}
          <p>
            Our team will check dates, delivery and setup and get back to you with a plan. No
            payment is taken until you approve a quote.
          </p>
        </div>
      </div>
    );

  return (
    <form className="enq panel" id="build-event-form" noValidate onSubmit={submit}>
      {err && (
        <div className="err-summary" role="alert">
          {err}
        </div>
      )}
      <div className="formgrid">
        <div className="field">
          <label htmlFor="bf-type">
            Occasion <span className="opt">(optional)</span>
          </label>
          <select id="bf-type" name="event_type" defaultValue={occasion}>
            {OCCASIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="bf-date">
            Event date <span className="opt">(optional)</span>
          </label>
          <span className="date-row">
            <input id="bf-date" name="event_date" type="date" min={today} />
            <label className="check small">
              <input type="checkbox" name="date_flexible" value="Not sure yet" /> Not sure yet
            </label>
          </span>
        </div>
        <div className="field">
          <label htmlFor="bf-city">City</label>
          <input id="bf-city" name="city" required aria-required="true" />
        </div>
        <div className="field">
          <label htmlFor="bf-guests">
            Approximate guests <span className="opt">(optional)</span>
          </label>
          <input id="bf-guests" name="guests" type="number" min={1} />
        </div>
        <fieldset className="field full checks">
          <legend>What are you considering?</legend>
          {INTERESTS.map((x) => (
            <label key={x} className="check">
              <input type="checkbox" name="activities" value={x} /> {x}
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor="bf-budget">
            Budget <span className="opt">(optional)</span>
          </label>
          <select id="bf-budget" name="budget">
            {BUDGETS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div className="field full">
          <label htmlFor="bf-msg">
            Anything else we should know? <span className="opt">(optional)</span>
          </label>
          <textarea
            id="bf-msg"
            name="message"
            rows={3}
            maxLength={4000}
            placeholder="Venue, timing, indoor or outdoor…"
          />
        </div>
        <div className="field">
          <label htmlFor="bf-name">Your name</label>
          <input id="bf-name" name="name" autoComplete="name" required aria-required="true" />
        </div>
        <div className="field">
          <label htmlFor="bf-email">Email</label>
          <input
            id="bf-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-required="true"
          />
        </div>
        <div className="field">
          <label htmlFor="bf-phone">
            Phone <span className="opt">(optional)</span>
          </label>
          <input id="bf-phone" name="phone" type="tel" autoComplete="tel" />
        </div>
        <div className="field full">
          <label className="check">
            <input type="checkbox" name="marketing" value="1" /> Send me occasional offers and event
            ideas. <span className="opt">(optional)</span>
          </label>
        </div>
        <div className="hp" aria-hidden="true">
          <label>
            Leave this blank
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
      </div>
      <p className="form-actions">
        <button className="btn btn-lime" type="submit" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Request My Event Plan"}
        </button>
      </p>
      <p className="fine">This sends an enquiry; it does not reserve equipment or take payment.</p>
    </form>
  );
}

// ---------- gaming trailers (his lib/defaults.js fleet) ----------
export const UNITS = [
  {
    slug: "24-foot",
    name: "24-foot Gaming Trailer",
    length: 24,
    tvs: 6,
    capacity: 24,
    img: "/iz/photo-screens.webp",
    gallery: ["/iz/photo-screens.webp", "/iz/photo-group.webp", "/iz/photo-back-wall.webp"],
    parking: "approximately 3–5 car lengths for truck and trailer together",
    desc: "Six TVs and up to 24 simultaneous players with suitable games and layout. Game Coach, climate control and our own power.",
  },
  {
    slug: "40-foot",
    name: "40-foot Gaming Trailer",
    length: 40,
    tvs: 8,
    capacity: 24,
    img: "/iz/t40-1.webp",
    gallery: [
      "/iz/t40-1.webp",
      "/iz/t40-2.webp",
      "/iz/t40-3.webp",
      "/iz/t40-4.webp",
      "/iz/t40-5.webp",
    ],
    parking: "approximately 3–5 car lengths for truck and trailer together",
    desc: "Eight TVs for more game choices and up to 24 simultaneous players with suitable games and layout. Game Coach, climate control and our own power.",
  },
];
export type Unit = (typeof UNITS)[number];
export const sm = (p: string) => p.replace(/\.webp$/, "-sm.webp");

// His extras + bundles (lib/defaults.js) and icons (views/site.js XI), verbatim.
const XI: Record<string, string> = {
  soccer:
    '<circle cx="12" cy="12" r="9"/><path d="M12 8.5l3.3 2.4-1.3 3.9h-4l-1.3-3.9z"/><path d="M12 8.5V3M15.3 10.9l5.3-1.7M14 14.8l3.3 4.5M10 14.8l-3.3 4.5M8.7 10.9 3.4 9.2"/>',
  basketball:
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18"/><path d="M5.6 5.6c2 2 3.2 4 3.2 6.4s-1.2 4.4-3.2 6.4M18.4 5.6c-2 2-3.2 4-3.2 6.4s1.2 4.4 3.2 6.4"/>',
  vr: '<path d="M5 7h14a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-3l-2.2-2.4a2.4 2.4 0 0 0-3.6 0L8 17H5a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3z"/><circle cx="7.5" cy="12" r="1.5"/><circle cx="16.5" cy="12" r="1.5"/>',
  karaoke:
    '<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  cornhole:
    '<path d="M8 3h8l4 15H4z"/><circle cx="12" cy="7.5" r="1.8"/><path d="M6 18l-1 3M18 18l1 3"/>',
  connect4:
    '<rect x="3" y="5" width="18" height="13" rx="2"/><circle cx="7.5" cy="9.5" r="1.1" fill="currentColor"/><circle cx="12" cy="9.5" r="1.1" fill="currentColor"/><circle cx="16.5" cy="9.5" r="1.1" fill="currentColor"/><circle cx="7.5" cy="13.5" r="1.1" fill="currentColor"/><circle cx="12" cy="13.5" r="1.1" fill="currentColor"/><circle cx="16.5" cy="13.5" r="1.1" fill="currentColor"/><path d="M6 18v3M18 18v3"/>',
  axe: '<path d="M15 9 4 20"/><path d="M11 6l3.5-3.5a8 8 0 0 1 7 7L18 13z"/>',
  bundle:
    '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13"/><path d="M12 8c-.8-2.6-2.5-4-4-4a2 2 0 0 0 0 4M12 8c.8-2.6 2.5-4 4-4a2 2 0 0 1 0 4"/>',
};
const XIcon = ({ k }: { k: string }) => (
  <svg
    className="xicon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: XI[k] ?? XI["bundle"] ?? "" }}
  />
);
const EXTRAS = [
  {
    key: "soccer",
    label: "Soccer Dart",
    price: 149,
    outdoor: true,
    desc: "An active soccer target challenge. Needs a flat, open outdoor area.",
  },
  {
    key: "basketball",
    label: "Basketball inflatable",
    price: 149,
    outdoor: true,
    desc: "An inflatable basketball shoot-out. Needs a flat, open outdoor area.",
  },
  {
    key: "vr",
    label: "VR headset",
    price: 149,
    outdoor: false,
    desc: "A VR session with one headset. Suitability and supervision apply.",
  },
  {
    key: "karaoke",
    label: "Karaoke",
    price: 99,
    outdoor: false,
    desc: "A karaoke system with microphones.",
  },
  {
    key: "cornhole",
    label: "Cornhole",
    price: 49,
    outdoor: true,
    desc: "A cornhole set for guests between games.",
  },
  {
    key: "connect4",
    label: "Giant Connect 4",
    price: 49,
    outdoor: true,
    desc: "An oversized Connect 4 for all ages.",
  },
  {
    key: "axe",
    label: "Foam axe throwing",
    price: 49,
    outdoor: true,
    desc: "A foam axe-throwing target.",
  },
];
const INCLUDED = ["vr", "soccer", "basketball"];
const BUNDLES = [
  {
    key: "yard",
    name: "Yard Games",
    price: 99,
    desc: "Cornhole, Giant Connect 4 and foam axe throwing.",
  },
  {
    key: "complete",
    name: "Complete",
    price: 348,
    desc: "Soccer Dart, Basketball and all three yard games. VR and karaoke are separate.",
  },
];

export function OwnedExtras() {
  return (
    <>
      <div className="xgrid">
        {EXTRAS.map((a) => (
          <article className="xcard" key={a.key}>
            <span className="xicon-wrap">
              <XIcon k={a.key} />
            </span>
            <h3>{a.label}</h3>
            <p className="xprice">
              {dollars(a.price)}
              <small>{a.key === "vr" ? " per headset" : " per session"}</small>
            </p>
            <p className="xdesc">{a.desc}</p>
            <div className="xmeta">
              {a.outdoor ? (
                <span className="xtag">Outdoor</span>
              ) : (
                <span className="xtag in">Indoor</span>
              )}
              {INCLUDED.includes(a.key) && <span className="xtag inc">Free with 3 h</span>}
            </div>
            <Link className="btn btn-ghost btn-sm btn-block" to="/booking-gaming-trailer">
              Configure Upgrade
            </Link>
          </article>
        ))}
        <article className="xcard xbundle">
          <span className="xicon-wrap">
            <XIcon k="bundle" />
          </span>
          <h3>Save with a bundle</h3>
          {BUNDLES.map((x) => (
            <Link className="xb-row" to="/booking-gaming-trailer" key={x.key}>
              <span>
                <b>{x.name}</b>
                <small>{x.desc}</small>
              </span>
              <span className="xprice">+{dollars(x.price)}</span>
            </Link>
          ))}
        </article>
      </div>
      <p className="fine">
        Gaming-session add-ons, checked against our stock for your date and time. Outdoor items need
        a flat, open area.
      </p>
    </>
  );
}
