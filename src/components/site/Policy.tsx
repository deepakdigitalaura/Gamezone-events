import { Crumbs } from "@/components/site/iz";
import policies from "@/data/policies.json";

// Ismail v2.8.1 policyPage(): his POLICIES copy (lib/content.js) copied verbatim into policies.json.
export type PolicySlug = keyof typeof policies;
export const policyMeta = (slug: PolicySlug) =>
  [policies[slug].title, policies[slug].meta] as const;

// His markdown here is only paragraphs and [text](/path) links.
function Para({ text }: { text: string }) {
  const parts = text.split(/\[([^\]]+)\]\(([^)]+)\)/);
  return (
    <p>
      {parts.map((s, i) =>
        i % 3 === 1 ? (
          <a key={i} href={parts[i + 1]}>
            {s}
          </a>
        ) : i % 3 === 2 ? null : (
          s
        ),
      )}
    </p>
  );
}

export function PolicyPage({ slug }: { slug: PolicySlug }) {
  const p = policies[slug];
  const sections = p.sections as [string, string, string][];
  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", p.title],
            ]}
          />
          <h1>{p.title}</h1>
          <p className="lead">Effective December 19, 2026 · Version 2026-12-19</p>
          <nav className="toc" aria-label="On this page">
            <ol>
              {sections.map(([id, t]) => (
                <li key={id}>
                  <a href={`#${id}`}>{t}</a>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </section>
      <section className="sec">
        <div className="wrap prose policy">
          {sections.map(([id, t, txt]) => (
            <div key={id}>
              <h2 id={id}>{t}</h2>
              {txt.split("\n\n").map((x, i) => (
                <Para key={i} text={x} />
              ))}
            </div>
          ))}
          <p className="fine">GameZone Events · (437) 775-6910 · info@gamezoneevents.ca</p>
        </div>
      </section>
    </>
  );
}
