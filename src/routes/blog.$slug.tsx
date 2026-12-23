import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { contentHead } from "@/components/site/ContentPage";
import { Crumbs } from "@/components/site/iz";
import { getContent } from "@/lib/content.functions";

export const Route = createFileRoute("/blog/$slug")({
  loader: async ({ params }) => {
    const page = await getContent({ data: { path: `/blog/${params.slug}`, kind: "post" } });
    if (!page) throw notFound();
    return page;
  },
  head: ({ params, loaderData }) => contentHead(`/blog/${params.slug}`, loaderData),
  component: Page,
});

// Ismail v2.8.1 blogPost(): crumbs, date, h1, body, Book CTA.
function Page() {
  const page = Route.useLoaderData();
  const date = page.ld.join("").match(/"datePublished":"([^"]+)"/)?.[1];
  return (
    <section className="sec">
      <div className="wrap narrow">
        <Crumbs
          list={[
            ["/", "Home"],
            ["/blog", "Blog"],
            ["", page.h1],
          ]}
        />
        <article className="prose content-body">
          {date && (
            <p className="muted">
              {new Date(date).toLocaleDateString("en-CA", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
                timeZone: "America/Toronto",
              })}
            </p>
          )}
          <h1>{page.h1}</h1>
          {/* html comes from scripts/migrate-content.ts (h2-h4, p, lists, links, images only). */}
          <div dangerouslySetInnerHTML={{ __html: page.html }} />
          <p>
            <Link className="btn btn-lime" to="/booking-gaming-trailer">
              Book a Gaming Trailer
            </Link>
          </p>
        </article>
      </div>
    </section>
  );
}
