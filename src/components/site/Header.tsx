import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Phone } from "lucide-react";
import logo from "@/assets/game-zone-logo.webp";
import cities from "@/data/cities.json";

// Header matches the Dec 15 mockup: logo + 3 dropdown groups + phone number only.
// Each dropdown groups this app's existing routes so every page stays reachable.
const navGroups = [
  {
    label: "Gaming Trailers",
    to: "/gaming-trucks",
    links: [
      { to: "/gaming-trucks", label: "Gaming Trucks" },
      { to: "/booking-gaming-trailer", label: "Book a Gaming Trailer" },
      { to: "/party-packages", label: "Party Packages" },
      { to: "/blog", label: "Blog" },
    ],
  },
  {
    label: "Inflatables & Event Rentals",
    to: "/rentals",
    links: [
      { to: "/rentals", label: "Rentals" },
      { to: "/shop", label: "Shop" },
      { to: "/locations", label: "Locations" },
      ...cities.slice(0, 8).map((c) => ({ to: `/${c.slug}`, label: c.name })),
    ],
  },
  {
    label: "Corporate & Schools",
    to: "/groups",
    links: [
      { to: "/groups", label: "Corporate & Schools" },
      { to: "/events", label: "Events" },
      { to: "/faq", label: "FAQ" },
      { to: "/contact", label: "Contact" },
    ],
  },
] as const;

export function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header>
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
          {navGroups.map((g) => (
            <div className="hasmenu" key={g.label}>
              <Link
                to={g.to}
                activeProps={{ className: "on", "aria-current": "page" }}
                onClick={() => setOpen(false)}
              >
                {g.label} ▾
              </Link>
              <div className="citymenu">
                {g.links.map((l) => (
                  <Link key={l.to} to={l.to} onClick={() => setOpen(false)}>
                    {l.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <a className="header-phone" href="tel:+14377756910">
          <Phone className="neo" size={16} aria-hidden="true" /> 437-775-6910
        </a>
      </div>
    </header>
  );
}
