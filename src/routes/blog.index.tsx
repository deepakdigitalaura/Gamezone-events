import { createFileRoute, Link } from "@tanstack/react-router";
import { contentHead } from "@/components/site/ContentPage";
import { Crumbs } from "@/components/site/iz";
import { getContent, listContent } from "@/lib/content.functions";

export const Route = createFileRoute("/blog/")({
  loader: async () => ({
    page: await getContent({ data: { path: "/blog", kind: "blog" } }),
    posts: await listContent({ data: "post" }),
  }),
  head: ({ loaderData }) => contentHead("/blog", loaderData?.page),
  component: Blog,
});

// Ismail v2.8.1 blogIndex(), filled with our migrated posts (their URLs keep their SEO).
function Blog() {
  const { posts } = Route.useLoaderData();
  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "Blog"],
            ]}
          />
          <h1>Ideas for a better event</h1>
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          {posts.length ? (
            <div className="pgrid">
              {posts.map((p) => {
                const slug = p.path.slice(6);
                return (
                  <article key={p.path} className="pcard">
                    <Link className="pcard-img fit-cover" to="/blog/$slug" params={{ slug }}>
                      <img
                        src={p.image?.src ?? "/iz/photo-group-sm.webp"}
                        alt=""
                        loading="lazy"
                        width={480}
                        height={320}
                      />
                    </Link>
                    <div className="pcard-b">
                      {p.date && <p className="pcard-cat">{longDate(p.date)}</p>}
                      <h3>
                        <Link to="/blog/$slug" params={{ slug }}>
                          {p.h1}
                        </Link>
                      </h3>
                      <p className="muted">{p.description}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="empty-state">No posts yet.</p>
          )}
        </div>
      </section>
    </>
  );
}

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Toronto",
  });
