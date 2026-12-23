import { Link, useRouterState } from "@tanstack/react-router";
import { useCart } from "@/lib/cart";
import { CallIcon, WA_URL, WaIcon } from "./icons";

// Ismail's quick-contact pieces (layout() .mbar + .floatcall): a mobile bottom bar whose main
// button follows the page (gaming → book, rentals → quote, cart → keep browsing) and the desktop
// call/WhatsApp bubbles. CSS decides which one shows at each width.
export function FloatCall() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { count } = useCart();
  const rentals = /^\/(rentals|inquiry)(\/|$)/.test(path);
  const main =
    path === "/cart"
      ? { to: "/rentals", label: "Browse Rentals" }
      : count > 0 && rentals
        ? { to: "/cart", label: `View Quote (${count})` }
        : rentals
          ? { to: "/inquiry", label: "Get a Quote" }
          : { to: "/booking-gaming-trailer", label: "Book a Gaming Trailer" };
  // His booking layout has no quick-contact bar; ours would cover the .bk-summary bottom bar.
  if (/^\/(booking-gaming-trailer|book)(\/|$)/.test(path)) return null;
  return (
    <>
      <nav className="mbar" aria-label="Quick actions">
        <Link className="btn btn-lime mbar-main" to={main.to}>
          {main.label}
        </Link>
        <a className="mbar-ic" href="tel:+14377756910" aria-label="Call (437) 775-6910">
          <CallIcon />
        </a>
        <a
          className="mbar-ic wa"
          href={WA_URL}
          target="_blank"
          rel="noopener"
          aria-label="WhatsApp us"
        >
          <WaIcon />
        </a>
      </nav>
      <div className="floatcall" aria-label="Quick contact">
        <a href="tel:+14377756910" aria-label="Call (437) 775-6910">
          <CallIcon />
        </a>
        <a className="wa" href={WA_URL} target="_blank" rel="noopener" aria-label="WhatsApp us">
          <WaIcon />
        </a>
      </div>
    </>
  );
}
