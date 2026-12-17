import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Mail, MessageCircle, Phone, X } from "lucide-react";

const WA =
  "https://wa.me/14377756910?text=Hi%21%20I%20want%20to%20book%20a%20gaming%20truck%20party";

// Quick contact (.floatcall in src/styles/gamezone.css). Desktop: ONE button that expands into
// Call / WhatsApp / Email, so three bubbles no longer cover the right edge. Mobile: a slim sticky
// bottom bar with Book / Call / WhatsApp instead, which never sits on top of page content.
export function FloatCall() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={`floatcall${open ? " open" : ""}`} aria-label="Quick contact">
        {open && (
          <div className="floatcall-list" id="floatcall-list">
            <a href="tel:+14377756910">
              <Phone aria-hidden="true" /> Call (437) 775-6910
            </a>
            <a href={WA} target="_blank" rel="noopener">
              <MessageCircle aria-hidden="true" /> WhatsApp
            </a>
            <a href="mailto:info@gamezoneevents.ca">
              <Mail aria-hidden="true" /> Email us
            </a>
          </div>
        )}
        <button
          type="button"
          className="floatcall-toggle"
          aria-expanded={open}
          aria-controls="floatcall-list"
          aria-label={open ? "Close contact options" : "Contact us"}
          onClick={() => setOpen(!open)}
        >
          {open ? <X aria-hidden="true" /> : <MessageCircle aria-hidden="true" />}
        </button>
      </div>
      <nav className="mobilebar" aria-label="Quick actions">
        <Link className="mb-book" to="/booking-gaming-trailer">
          Book a Trailer
        </Link>
        <a href="tel:+14377756910" aria-label="Call (437) 775-6910">
          <Phone aria-hidden="true" /> Call
        </a>
        <a href={WA} target="_blank" rel="noopener" aria-label="WhatsApp">
          <MessageCircle aria-hidden="true" /> WhatsApp
        </a>
      </nav>
    </>
  );
}
