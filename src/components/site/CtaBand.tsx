import { useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { AvailabilityModal } from "./AvailabilityModal";

/**
 * The design's lime band above the footer, on every public page. Wording per the Dec 14 design
 * handoff §12 (no "weekends book out" scarcity line); it opens the same availability popup.
 */
export function CtaBand() {
  const [open, setOpen] = useState(false);
  // The homepage mockup (Dec 15) has no band; its own availability widget covers this.
  const home = useRouterState({ select: (s) => s.location.pathname === "/" });
  if (home) return null;
  return (
    <section className="cta">
      <div className="wrap">
        <div>
          <h2>Ready to plan your gaming party?</h2>
          <p>Check your date and location. Travel is shown before you pay.</p>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <button className="btn" type="button" onClick={() => setOpen(true)}>
            Check Availability
          </button>
          <a className="btn btn-call-outline" href="tel:+14377756910">
            Call 437-775-6910
          </a>
        </div>
      </div>
      <AvailabilityModal open={open} onOpenChange={setOpen} />
    </section>
  );
}
