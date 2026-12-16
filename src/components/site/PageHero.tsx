export function PageHero({
  eyebrow,
  title,
  intro,
}: {
  eyebrow?: string | undefined;
  title: string;
  intro?: string | undefined;
}) {
  return (
    // Design's section header (src/styles/gamezone.css) — same shell the ported pages use.
    <section className="sec page-hero">
      <div className="wrap">
        <div className="sec-head">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 style={{ fontSize: "clamp(1.9rem,4vw,3rem)" }}>{title}</h1>
          {intro && <p>{intro}</p>}
        </div>
      </div>
    </section>
  );
}

export const meta = (title: string, description: string) => ({
  meta: [
    { title: `${title} | Game Zone Events` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} | Game Zone Events` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ],
});
