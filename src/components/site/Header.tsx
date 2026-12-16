import { Link } from "@tanstack/react-router";
import { useState } from "react";
import logo from "@/assets/game-zone-logo.webp";
import cities from "@/data/cities.json";
import { useCart } from "@/lib/cart";

// Markup and copy follow the client's approved redesign (gamezoneevent.xo.je).
// Classes come from src/styles/gamezone.css; hrefs are mapped to this app's routes.
const nav = [
  { to: "/", label: "Home", exact: true },
  { to: "/gaming-trucks", label: "Gaming Trucks" },
  { to: "/rentals", label: "Rentals" },
  { to: "/events", label: "Events" },
] as const;

const navAfter = [
  { to: "/blog", label: "Blog" },
  { to: "/faq", label: "FAQ" },
  { to: "/contact", label: "Contact" },
] as const;

export function Header() {
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  const item = (n: { to: string; label: string; exact?: true }) => (
    <Link
      key={n.label}
      to={n.to}
      activeOptions={{ exact: "exact" in n }}
      activeProps={{ className: "on", "aria-current": "page" }}
      onClick={() => setOpen(false)}
    >
      {n.label}
    </Link>
  );
  return (
    <header>
      <div className="topbar">
        <div className="wrap">
          <span>Ontario's mobile gaming truck — we bring the party to you</span>
          <span>
            Call <a href="tel:+14377756910">(437) 775-6910</a> ·{" "}
            <a href="mailto:info@gamezoneevents.ca">info@gamezoneevents.ca</a>
          </span>
        </div>
      </div>
      <div className="wrap nav">
        <Link className="logo" to="/">
          <img src={logo} alt="GameZone Events logo" width={110} height={72} />
        </Link>
        <button
          className="burger"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls="mainnav"
          onClick={() => setOpen(!open)}
        >
          ☰
        </button>
        <nav id="mainnav" aria-label="Main" className={open ? "open" : undefined}>
          {nav.map(item)}
          {/* Locations: the old site's city menu, rebuilt in this theme. CSS-only
              (hover + :focus-within), so it works without JS and is keyboard-reachable. */}
          <div className="hasmenu">
            <Link
              to="/locations"
              activeProps={{ className: "on", "aria-current": "page" }}
              onClick={() => setOpen(false)}
            >
              Locations ▾
            </Link>
            <div className="citymenu">
              {cities.map((c) => (
                <Link
                  key={c.slug}
                  to="/$city"
                  params={{ city: c.slug }}
                  onClick={() => setOpen(false)}
                >
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
          {navAfter.map(item)}
        </nav>
        <Link className="cartbtn" to="/cart" aria-label="Cart">
          🛒<span className="badge">{count}</span>
        </Link>
        <Link className="btn btn-lime btn-sm" to="/booking-gaming-trailer">
          Book Now
        </Link>
      </div>
    </header>
  );
}
