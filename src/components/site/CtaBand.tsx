import { Link, useRouterState } from "@tanstack/react-router";

/** Ismail's closing band above the footer (layout() .closing). Hidden inside the booking flow. */
export function CtaBand() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (/^\/(book|booking-gaming-trailer|cart|b\/)/.test(path)) return null;
  return (
    <section className="closing">
      <div className="wrap closing-in">
        <div>
          <h2>Ready to play?</h2>
          <p>Choose your date and gaming time. Travel and your complete total are shown before payment.</p>
        </div>
        <div className="row-actions">
          <Link className="btn btn-dark" to="/booking-gaming-trailer">
            Book a Gaming Trailer
          </Link>
          <a className="btn btn-outline-dark" href="tel:+14377756910">
            Call (437) 775-6910
          </a>
        </div>
      </div>
    </section>
  );
}
