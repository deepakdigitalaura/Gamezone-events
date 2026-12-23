import { Link } from "@tanstack/react-router";
import { WA_URL } from "./icons";

// Ismail's v2.8.1 footer (views/site.js layout()), with this site's old-WordPress URLs.
export function Footer() {
  return (
    <footer className="site-foot">
      <div className="wrap">
        <div className="fgrid">
          <div className="fbrand">
            <img
              src="/iz/logo-full.webp"
              srcSet="/iz/logo-full.webp 1x, /iz/logo-full@2x.webp 2x"
              alt="GameZone Events"
              width={200}
              height={103}
              loading="lazy"
            />
            <p>
              Hosted mobile gaming and coordinated event options for birthdays, schools, companies and
              community gatherings across the GTA and selected Ontario areas.
            </p>
            <p className="fcontact">
              <a href="tel:+14377756910">(437) 775-6910</a>
              <br />
              <a href="mailto:info@gamezoneevents.ca">info@gamezoneevents.ca</a>
            </p>
            <p className="fsocial">
              <a href="https://www.instagram.com/gamezoneevents" target="_blank" rel="noopener">
                Instagram
              </a>
              <a href={WA_URL} target="_blank" rel="noopener">
                WhatsApp
              </a>
            </p>
          </div>
          <div>
            <h3>Gaming</h3>
            <ul>
              <li>
                <Link to="/booking-gaming-trailer">Book a Gaming Trailer</Link>
              </li>
              <li>
                <Link to="/gaming-trucks">Gaming Trailers</Link>
              </li>
              <li>
                <Link to="/events/$type" params={{ type: "birthdays" }}>
                  Birthday Parties
                </Link>
              </li>
              <li>
                <Link to="/party-packages">Party Packages</Link>
              </li>
            </ul>
          </div>
          <div>
            <h3>Events</h3>
            <ul>
              <li>
                <Link to="/rentals">Inflatables &amp; Event Rentals</Link>
              </li>
              <li>
                <Link to="/events/$type" params={{ type: "corporate" }}>
                  Corporate Events
                </Link>
              </li>
              <li>
                <Link to="/events/$type" params={{ type: "schools" }}>
                  Schools &amp; Camps
                </Link>
              </li>
              <li>
                <Link to="/inquiry">Build Your Event</Link>
              </li>
              <li>
                <Link to="/events">All events</Link>
              </li>
            </ul>
          </div>
          <div>
            <h3>Help</h3>
            <ul>
              <li>
                <Link to="/locations">Service Areas</Link>
              </li>
              <li>
                <Link to="/faq">FAQ</Link>
              </li>
              <li>
                <Link to="/about">About</Link>
              </li>
              <li>
                <Link to="/contact">Contact</Link>
              </li>
              <li>
                <Link to="/blog">Party ideas</Link>
              </li>
            </ul>
          </div>
          <div>
            <h3>Policies</h3>
            <ul>
              <li>
                <Link to="/terms">Booking Terms</Link>
              </li>
              <li>
                <Link to="/terms" hash="cancellation">
                  Refund &amp; Cancellation
                </Link>
              </li>
              <li>
                <Link to="/privacy">Privacy</Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="fbot">
          <span>© {new Date().getFullYear()} GameZone Events · Ontario</span>
        </div>
      </div>
    </footer>
  );
}
