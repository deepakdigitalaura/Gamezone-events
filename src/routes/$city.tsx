import { createFileRoute, notFound } from "@tanstack/react-router";
import { ContentPage, contentHead } from "@/components/site/ContentPage";
import { getContent } from "@/lib/content.functions";

// Old-site city pages keep their root-level URLs (/caledon, /toronto …).
export const Route = createFileRoute("/$city")({
  loader: async ({ params }) => {
    const page = await getContent({ data: { path: `/${params.city}`, kind: "city" } });
    if (!page) throw notFound();
    return page;
  },
  head: ({ params, loaderData }) => contentHead(`/${params.city}`, loaderData),
  component: Page,
});

function Page() {
  return <ContentPage page={Route.useLoaderData()} />;
}
