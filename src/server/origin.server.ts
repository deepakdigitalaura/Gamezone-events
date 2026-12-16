// Server-only: this site's public origin, for absolute links (Stripe return URLs, the
// customer links staff send out). Read per request — on Workers env arrives with the request.
import { getRequestHeaders } from "@tanstack/react-start/server";

export function siteOrigin() {
  const h = new Headers(getRequestHeaders() as HeadersInit);
  const host = h.get("host");
  const origin =
    process.env["BETTER_AUTH_URL"] || h.get("origin") || (host ? `https://${host}` : "");
  return origin.replace(/\/$/, "");
}
