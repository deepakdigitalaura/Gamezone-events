import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { meta } from "@/components/site/PageHero";
import { Crumbs, FAQS, FaqList } from "@/components/site/iz";
import content from "@/data/iz-content.json";

// Ismail v2.8.1 faq(): search box, category chips, one group per category, FAQPage schema.
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const CATS = content.faqCategories.filter((c) => FAQS.some((f) => f.cat === c));
const schema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

export const Route = createFileRoute("/faq")({
  head: () => {
    const h = meta(
      "FAQ",
      "Answers about gaming trailer space, delivery, weather, booking and cancellations.",
    );
    return {
      ...h,
      scripts: [{ type: "application/ld+json", children: JSON.stringify(schema) }],
    };
  },
  component: Faq,
});

function Faq() {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const groups = CATS.map((c) => ({
    c,
    list: FAQS.filter((f) => f.cat === c && (!t || `${f.q} ${f.a}`.toLowerCase().includes(t))),
  })).filter((g) => g.list.length);

  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs list={[["/", "Home"], ["", "FAQ"]]} />
          <h1>Frequently asked questions</h1>
          <div className="faq-tools">
            <label className="search wide">
              <span className="sr">Search questions</span>
              <input
                type="search"
                placeholder="Search questions, e.g. parking"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            {q && (
              <button type="button" className="btn btn-text btn-sm" onClick={() => setQ("")}>
                Clear
              </button>
            )}
          </div>
          <nav className="chips" aria-label="FAQ categories">
            {CATS.map((c) => (
              <a key={c} className="chip" href={`#${slug(c)}`}>
                {c}
              </a>
            ))}
          </nav>
        </div>
      </section>
      <section className="sec">
        <div className="wrap faq-page">
          {groups.map(({ c, list }) => (
            <div key={c} className="faq-group" id={slug(c)}>
              <h2>{c}</h2>
              <FaqList faqs={list} />
            </div>
          ))}
          {!groups.length && (
            <p className="empty-state">
              No questions match. <Link to="/contact">Ask us directly</Link>.
            </p>
          )}
          <p className="muted">
            Still have a question? Call <a href="tel:+14377756910">(437) 775-6910</a> or{" "}
            <Link to="/contact">send us a message</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
