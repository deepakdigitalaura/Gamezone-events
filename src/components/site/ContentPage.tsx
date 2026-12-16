import { Link } from "@tanstack/react-router";
import { PageHero } from "@/components/site/PageHero";
import type { PageView } from "@/lib/content.functions";

export const SITE = "https://gamezoneevents.ca";

// Title, description, canonical, Open Graph and the page's original JSON-LD.
export function contentHead(path: string, page: PageView | null | undefined) {
  if (!page) return { meta: [{ title: "Page not found" }, { name: "robots", content: "noindex" }] };
  return {
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      { property: "og:url", content: SITE + path },
      { property: "og:type", content: page.kind === "post" ? "article" : "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: SITE + path }],
    scripts: page.ld.map((ld) => ({ type: "application/ld+json", children: ld })),
  };
}

// Shell, .prose body and .faq accordion all come from the client's approved
// redesign (src/styles/gamezone.css). The FAQ uses native <details>, which that CSS styles —
// same as the /faq page — so the Radix accordion is no longer needed here.
export function ContentPage({ page }: { page: PageView }) {
  return (
    <>
      <PageHero eyebrow={page.eyebrow ?? page.name} title={page.h1} intro={page.meta} />
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          {/* html is produced by scripts/migrate-content.ts, which only emits
              h2-h4, p, ul/li, strong, em, a and figure/img — no attributes beyond
              href/rel/target and src/alt/loading. */}
          {/* .content-body keeps the list bullets and heading sizes the migrated HTML needs. */}
          <article className="prose content-body" dangerouslySetInnerHTML={{ __html: page.html }} />
          {page.kind === "city" && page.faq.length > 0 && (
            <>
              <h2 style={{ margin: "40px 0 16px" }}>Frequently asked questions</h2>
              <div className="faq">
                {page.faq.map((f) => (
                  <details key={f.q}>
                    <summary>{f.q}</summary>
                    <p>{f.a}</p>
                  </details>
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}
