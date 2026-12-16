import { createFileRoute, notFound } from "@tanstack/react-router";
import { ContentPage, contentHead } from "@/components/site/ContentPage";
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

function Page() {
  return <ContentPage page={Route.useLoaderData()} />;
}
