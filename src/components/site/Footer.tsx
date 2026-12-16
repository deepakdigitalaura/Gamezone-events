import { Link } from "@tanstack/react-router";
import { Phone } from "lucide-react";
import badge from "@/assets/gz-badge.webp";

// Thin single-bar footer matching the Dec 15 mockup: logo, 4 nav links, fine print.
export function Footer() {
  return (
    <footer>
      <div className="wrap fbar">
        <Link className="logo flogo" to="/" aria-label="Game Zone Events home">
          <img src={badge} alt="" width={66} height={44} loading="lazy" />
          <span className="wordmark">
            Game Zone
            <span>Events</span>
          </span>
        </Link>
        <nav className="flinks" aria-label="Footer">
          <Link to="/gaming-trucks">Gaming Trailers</Link>
          <Link to="/rentals">Inflatables &amp; Event Rentals</Link>
          <Link to="/groups">Corporate &amp; Schools</Link>
          <Link to="/faq">FAQ</Link>
        </nav>
        <a className="fphone" href="tel:+14377756910">
          <Phone className="neo" size={18} aria-hidden="true" /> 437-775-6910
        </a>
        <p className="fnote">
          Design concept <span aria-hidden="true">•</span> Illustrative imagery.
        </p>
      </div>
    </footer>
  );
}
