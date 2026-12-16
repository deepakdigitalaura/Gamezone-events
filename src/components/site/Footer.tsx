import { Link } from "@tanstack/react-router";
import logo from "@/assets/game-zone-logo.webp";

// Single-row neon footer per the client's Dec 15 mockup.
export function Footer() {
  return (
    <footer className="mk-footer">
      <div className="wrap">
        <div className="mk-fbar">
          <Link to="/" aria-label="GameZone Events home">
            <img src={logo} alt="GameZone Events logo" width={98} height={64} loading="lazy" />
          </Link>
          <nav aria-label="Footer">
            <Link to="/gaming-trucks">Gaming Trailers</Link>
            <Link to="/rentals">Inflatables &amp; Event Rentals</Link>
            <Link to="/groups">Corporate &amp; Schools</Link>
            <Link to="/faq">FAQ</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/terms">Refund &amp; Cancellation</Link>
          </nav>
          <a className="mk-fphone" href="tel:+14377756910">
            📞 437-775-6910
          </a>
        </div>
        <div className="fbot">
          <span>© 2026 GameZone Events · Greater Toronto Area</span>
          <a href="mailto:info@gamezoneevents.ca">info@gamezoneevents.ca</a>
        </div>
      </div>
    </footer>
  );
}
