import { createFileRoute, Link } from "@tanstack/react-router";
import { contentHead } from "@/components/site/ContentPage";
import { PageHero } from "@/components/site/PageHero";
import { getContent, listContent } from "@/lib/content.functions";

export const Route = createFileRoute("/blog/")({
  loader: async () => ({
    page: await getContent({ data: { path: "/blog", kind: "blog" } }),
    posts: await listContent({ data: "post" }),
  }),
  head: ({ loaderData }) => contentHead("/blog", loaderData?.page),
  component: Blog,
});

function Blog() {
  const { page, posts } = Route.useLoaderData();
  return (
    <>
      <PageHero eyebrow="Blog" title={page?.h1 ?? "Blog"} intro={page?.description} />
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          <div className="gzgrid">
            {posts.map((p) => (
              // Same .card shell as the product cards, with the whole card clickable.
              <article key={p.path} className="card" style={{ position: "relative" }}>
                {p.image && (
                  <div className="cimg">
                    <img src={p.image.src} alt={p.image.alt} loading="lazy" />
                  </div>
                )}
                <div className="b">
                  {p.eyebrow && <p className="eyebrow">{p.eyebrow}</p>}
                  <h3>
                    {/* stretched link: the whole card is clickable, one tab stop */}
                    <Link to="/blog/$slug" params={{ slug: p.path.slice(6) }} className="is-link">
                      {p.h1}
                      <span style={{ position: "absolute", inset: 0 }} aria-hidden="true" />
                    </Link>
                  </h3>
                  <div className="meta">{p.description}</div>
                  <div className="meta" style={{ marginTop: 10 }}>
                    {p.date && <time dateTime={p.date}>{monthYear(p.date)}</time>}
                    {p.date && p.readMin && " · "}
                    {p.readMin && `${p.readMin} min read`}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "America/Toronto",
  });
