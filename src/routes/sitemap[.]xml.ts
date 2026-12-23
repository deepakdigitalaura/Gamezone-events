import { createFileRoute } from "@tanstack/react-router";
import { SITE } from "@/components/site/ContentPage";
import { applyLive, eventTypes } from "@/data/catalog";
import { getLiveListings } from "@/lib/catalog.functions";

// Public, indexable pages only (robots.txt excludes cart/book/admin/links).
const STATIC = [
  "/",
  "/booking-gaming-trailer",
  "/rentals",
  "/party-packages",
  "/groups",
  "/corporate-events",
  "/schools-camps",
  "/shop",
  "/about",
  "/faq",
  "/contact",
  "/terms",
  "/privacy",
  "/partner-gaming",
  "/build-your-event",
  "/refund-cancellation-policy",
  "/locations",
  "/blog",
];

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const pages = (await import("@/server/content/pages.json")).default as Record<
          string,
          unknown
        >;
        const { listings } = applyLive(await getLiveListings());
        const paths = [
          ...STATIC,
          ...eventTypes.map((e) => `/events/${e.slug}`),
          ...listings.map((l) => `/rentals/${l.slug}`),
          ...Object.keys(pages).filter((p) => p !== "/blog"),
        ];
        const body =
          '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          paths.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join("\n") +
          "\n</urlset>\n";
        return new Response(body, {
          headers: { "content-type": "application/xml; charset=utf-8" },
        });
      },
    },
  },
});
