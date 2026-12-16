import { createFileRoute, Link } from "@tanstack/react-router";
import { faqs } from "@/data/catalog";
import { meta } from "@/components/site/PageHero";

// Layout and copy follow the client's approved redesign (gamezoneevent.xo.je/faq/).
export const Route = createFileRoute("/faq")({
  head: () =>
    meta("FAQ", "Answers about gaming truck space, delivery, weather, booking and cancellations."),
  component: () => (
    <section className="sec">
      <div className="wrap">
        <div className="sec-head">
          <p className="eyebrow">FAQ</p>
          <h1 style={{ fontSize: "clamp(1.9rem,4vw,3rem)" }}>Frequently asked questions</h1>
        </div>
        <div className="faq">
          {faqs.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
        <p style={{ marginTop: 22, color: "var(--gzmuted)" }}>
          Still have a question? Call{" "}
          <a href="tel:+14377756910" style={{ color: "var(--lime)", fontWeight: 800 }}>
            (437) 775-6910
          </a>{" "}
          or{" "}
          <Link to="/contact" style={{ color: "var(--cyan)", fontWeight: 700 }}>
            send us a message
          </Link>
          .
        </p>
      </div>
    </section>
  ),
});
