import { Link } from "@tanstack/react-router";
import logo from "@/assets/game-zone-logo.webp";

// Markup and copy follow the client's approved redesign (gamezoneevent.xo.je).
export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="fgrid">
          <div>
            <img src={logo} alt="GameZone Events logo" width={98} height={64} loading="lazy" />
            <p style={{ marginTop: 14, maxWidth: 300 }}>
              Mobile gaming trailer parties with a Game Coach, across the GTA and Ontario.
            </p>
            <p className="fsocial">
              <a
                href="https://www.instagram.com/gamezoneevents"
                target="_blank"
                rel="noopener noreferrer"
              >
                @gamezoneevents
              </a>
            </p>
          </div>
          <div>
            <h4>Book</h4>
            <ul>
              <li>
                <Link to="/gaming-trucks">Gaming Trailers</Link>
              </li>
              <li>
                <Link to="/rentals">Rentals</Link>
              </li>
              <li>
                <Link to="/cart">Your Cart</Link>
              </li>
              <li>
                <Link to="/booking-gaming-trailer">Book a Gaming Trailer</Link>
              </li>
            </ul>
          </div>
          <div>
            <h4>Events</h4>
            <ul>
              <li>
                <Link to="/booking-gaming-trailer">Birthdays</Link>
              </li>
              <li>
                <Link to="/groups">Corporate Events</Link>
              </li>
              <li>
                <Link to="/groups">Schools &amp; Camps</Link>
              </li>
              <li>
                <Link to="/groups">Graduations</Link>
              </li>
            </ul>
          </div>
          <div>
            <h4>Company</h4>
            <ul>
              <li>
                <Link to="/about">About</Link>
              </li>
              <li>
                <Link to="/faq">FAQ</Link>
              </li>
              <li>
                <Link to="/blog">Blog</Link>
              </li>
              <li>
                <Link to="/contact">Contact</Link>
              </li>
              <li>
                <Link to="/terms">Refund &amp; Cancellation</Link>
              </li>
              <li>
                <a href="mailto:info@gamezoneevents.ca">info@gamezoneevents.ca</a>
              </li>
              <li>
                <a href="tel:+14377756910">(437) 775-6910</a>
              </li>
            </ul>
          </div>
        </div>
        <div className="fbot">
          <span>© 2026 GameZone Events · Greater Toronto Area</span>
          <span>Game Coach on every booking · Travel from $75</span>
        </div>
      </div>
    </footer>
  );
}
