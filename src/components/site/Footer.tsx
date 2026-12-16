import { Link } from "@tanstack/react-router";
import { Phone } from "lucide-react";
import logo from "@/assets/game-zone-logo.webp";

// Thin single-bar footer matching the Dec 15 mockup: logo, 4 nav links, phone, fine print.
export function Footer() {
  return (
    <footer>
      <div className="wrap fbar">
        <Link className="flogo" to="/">
          <img src={logo} alt="GameZone Events logo" width={88} height={58} loading="lazy" />
        </Link>
        <nav className="flinks" aria-label="Footer">
          <Link to="/gaming-trucks">Gaming Trailers</Link>
          <Link to="/rentals">Inflatables &amp; Event Rentals</Link>
          <Link to="/groups">Corporate &amp; Schools</Link>
          <Link to="/faq">FAQ</Link>
        </nav>
        <a className="fphone" href="tel:+14377756910">
          <Phone className="neo" size={16} aria-hidden="true" /> 437-775-6910
        </a>
      </div>
      <p className="fnote">Design concept · Illustrative imagery.</p>
    </footer>
  );
}
