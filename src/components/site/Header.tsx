import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCart } from "@/lib/cart";
import { useQuote } from "@/lib/quote";

// Markup and copy follow Ismail's approved v2.8.1 design (gamezoneevents.onrender.com, views/site.js
// layout()). Classes come from src/styles/gamezone.css; hrefs keep this site's old-WordPress URLs.
const nav = [
  { to: "/gaming-trucks", label: "Gaming Trailers" },
  { to: "/rentals", label: "Inflatables & Event Rentals" },
  { to: "/groups", label: "Corporate & Schools" },
  { to: "/contact", label: "Contact" },
] as const;

const more = [
  { to: "/events/$type", params: { type: "birthdays" }, label: "Birthday Parties" },
  { to: "/events", label: "All events" },
  { to: "/locations", label: "Service Areas" },
  { to: "/faq", label: "FAQ" },
  { to: "/blog", label: "Party ideas" },
] as const;

export function Header() {
  const { count } = useCart();
  const { count: quoteCount } = useQuote();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [entered, setEntered] = useState(false);
  const burger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Same behaviour as the design's site.js: un-hide, then add .open next frame for the slide-in;
  // remove .open, then hide after the 220ms transition. Locks page scroll while open.
  useEffect(() => {
    if (open) {
      setShown(true);
      // two frames: one to mount the drawer, one to add .open so the slide-in transitions
      let id = requestAnimationFrame(() => {
        id = requestAnimationFrame(() => {
          setEntered(true);
          panel.current?.querySelector<HTMLElement>("a,button")?.focus();
        });
      });
      document.body.classList.add("no-scroll");
      return () => cancelAnimationFrame(id);
    }
    document.body.classList.remove("no-scroll");
    setEntered(false);
    const t = setTimeout(() => setShown(false), 220);
    return () => clearTimeout(t);
  }, [open]);

  const close = () => {
    setOpen(false);
    burger.current?.focus();
  };

  return (
    <header className="site-head">
      <div className="topbar">
        <div className="wrap">
          <span>Hosted mobile gaming across the GTA &amp; Ontario</span>
          <span>
            <a href="tel:+14377756910">(437) 775-6910</a>
            <a href="mailto:info@gamezoneevents.ca">info@gamezoneevents.ca</a>
          </span>
        </div>
      </div>
      <div className="wrap nav">
        <Link className="logo" to="/">
          <img
            src="/iz/logo-mark.webp"
            srcSet="/iz/logo-mark.webp 1x, /iz/logo-mark@2x.webp 2x"
            alt="GameZone Events home"
            width={82}
            height={52}
          />
        </Link>
        <nav id="mainnav" className="mainnav" aria-label="Main">
          {nav.map((n) => (
            <Link key={n.to} to={n.to} activeProps={{ "aria-current": "page" }}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="nav-actions">
          <Link className="quote-link" to="/inquiry" hidden={!quoteCount}>
            <span>Your quote</span>
            <b>{quoteCount}</b>
          </Link>
          <Link className="quote-link" to="/cart" hidden={!count}>
            <span>Your quote</span>
            <b>{count}</b>
          </Link>
          <Link className="btn btn-lime btn-sm nav-book" to="/booking-gaming-trailer">
            Book a Gaming Trailer
          </Link>
          <button
            ref={burger}
            className="burger"
            type="button"
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="drawer"
            onClick={() => setOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>
        </div>
      </div>
      {shown &&
        // Portalled to <body>: .site-head's backdrop-filter makes it the containing block for
        // position:fixed, which would trap the full-screen drawer inside the header bar.
        createPortal(
          <div
            className={`drawer${open && entered ? " open" : ""}`}
            id="drawer"
            onClick={(e) => e.target === e.currentTarget && close()}
            onKeyDown={(e) => e.key === "Escape" && close()}
          >
            <div
              className="drawer-panel"
              role="dialog"
              aria-modal="true"
              aria-label="Menu"
              ref={panel}
            >
              <button
                className="drawer-close"
                type="button"
                aria-label="Close menu"
                onClick={close}
              >
                ×
              </button>
              <nav aria-label="Mobile">
                {[...nav, ...more].map((n) => (
                  <Link
                    key={n.label}
                    to={n.to}
                    params={("params" in n ? n.params : {}) as never}
                    onClick={close}
                  >
                    {n.label}
                  </Link>
                ))}
                {quoteCount > 0 && (
                  <Link to="/inquiry" onClick={close}>
                    Your event quote
                  </Link>
                )}
                {count > 0 && (
                  <Link to="/cart" onClick={close}>
                    Your event quote
                  </Link>
                )}
              </nav>
              <Link className="btn btn-lime" to="/booking-gaming-trailer" onClick={close}>
                Book a Gaming Trailer
              </Link>
              <p className="drawer-contact">
                <a href="tel:+14377756910">(437) 775-6910</a>
                <br />
                <a href="mailto:info@gamezoneevents.ca">info@gamezoneevents.ca</a>
              </p>
            </div>
          </div>,
          document.body,
        )}
    </header>
  );
}

/** Ismail's booking layout: logo + "Need help?" contacts instead of the full nav. */
export function BookingHeader() {
  return (
    <header className="bk-head">
      <div className="wrap bk-head-in">
        <Link className="logo" to="/">
          <img
            src="/iz/logo-mark.webp"
            srcSet="/iz/logo-mark.webp 1x, /iz/logo-mark@2x.webp 2x"
            alt="GameZone Events home"
            width={71}
            height={45}
          />
        </Link>
        <p className="bk-help">
          <span className="lbl">Need help?</span>{" "}
          <a href="tel:+14377756910">
            <span aria-hidden="true">☎</span> (437) 775-6910
          </a>
          <a className="hide-sm" href="mailto:info@gamezoneevents.ca">
            info@gamezoneevents.ca
          </a>
        </p>
      </div>
    </header>
  );
}

export function BookingFooter() {
  return (
    <footer className="bk-foot">
      <div className="wrap">
        <span>© {new Date().getFullYear()} GameZone Events</span>
        <span>
          <Link to="/terms" target="_blank">
            Terms
          </Link>{" "}
          ·{" "}
          <Link to="/refund-cancellation-policy" target="_blank">
            Cancellation
          </Link>{" "}
          ·{" "}
          <Link to="/privacy" target="_blank">
            Privacy
          </Link>
        </span>
      </div>
    </footer>
  );
}
