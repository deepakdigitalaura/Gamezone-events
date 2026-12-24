// 301 map from the old WordPress site (gamezoneevents.ca) to new routes.
// Inventory: docs/seo/old-site-urls.txt (from the live sitemaps, 2026-10-23).
// City pages (/caledon/ …) and blog posts keep their URLs and are NOT here:
// they need their content migrated, and redirecting them to a generic page
// would throw away their search ranking.
export const REDIRECTS: Record<string, string> = {
  "/birthday-party": "/events/birthdays",
  "/corporate-school-events": "/groups",
  "/summer-camp-party": "/schools-camps",
  "/graduation-party": "/groups",
  "/church-youth-group-party": "/groups",
  "/video-tournaments": "/groups", // placeholder target, client to confirm
  // Ismail v2.8.1 URLs (his footer/nav) -> our routes.
  "/birthdays": "/events/birthdays",
  "/birthday-parties": "/events/birthdays", // Ismail v2.8.1 alias
  // Old Lovable /events/$type pages (no Ismail equivalent) -> closest Ismail page.
  "/events/corporate": "/corporate-events",
  "/events/schools": "/schools-camps",
  "/events/summer-camps": "/schools-camps",
  "/events/graduations": "/groups",
  "/events/youth-groups": "/groups",
  "/service-areas": "/locations",
  "/gaming-trailers": "/gaming-trucks",
  "/gaming-trailers/24-foot": "/gaming-trucks/24-foot",
  "/gaming-trailers/40-foot": "/gaming-trucks/40-foot",
  "/quote": "/cart",
  "/corporate": "/corporate-events",
  "/schools": "/schools-camps",
  "/corporate-schools": "/groups",
  "/terms-conditions": "/terms",
  "/refund-returns": "/refund-cancellation-policy",
  "/refund-policy": "/refund-cancellation-policy",
  "/cancellation-policy": "/refund-cancellation-policy",
  "/booking-terms": "/terms",
  "/privacy-policy": "/privacy",
  "/checkout": "/cart",
  "/my-account": "/",
  "/thank-you": "/",
  "/new-page": "/",
  "/category/blog": "/blog",
  // Not in the sitemap, but linked from old blog posts.
  "/gaming-trailer": "/booking-gaming-trailer", // old site sent this to /
  "/toronto-etobicoke": "/toronto",
  "/uncategorized/gaming-truck-rental-near-me-ontario-cities":
    "/blog/gaming-truck-rental-near-me-ontario-cities",
  "/gaming-truck-party-package-whats-included": "/blog/gaming-truck-party-package-whats-included", // 404 on old site
  "/blog/best-teen-birthday-party-ideas-ontario": "/blog/best-teen-birthday-party-ideas-toronto", // 404 on old site
};

const strip = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

export function redirectFor(pathname: string): string | undefined {
  const p = strip(pathname.toLowerCase());
  // Ismail's /service-areas/:city -> our root-level city page.
  return REDIRECTS[p] ?? (p.startsWith("/service-areas/") ? p.slice(14) : undefined);
}
