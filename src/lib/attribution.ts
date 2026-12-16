// §16: capture how a visitor arrived (utm_source/medium/campaign, or referrer) once per
// session, so bookings/orders can be reported on by source later. Session-only by design —
// we attribute the visit that led to checkout, not a permanent cross-session identity.
const KEY = "gze_source";
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

export function captureAttribution() {
  if (typeof window === "undefined") return;
  try {
    if (sessionStorage.getItem(KEY)) return;
    const params = new URLSearchParams(window.location.search);
    const found = Object.fromEntries(
      UTM_KEYS.map((k) => [k, params.get(k)]).filter(([, v]) => v),
    ) as Record<string, string>;
    if (!Object.keys(found).length && document.referrer) found["referrer"] = document.referrer;
    if (Object.keys(found).length) sessionStorage.setItem(KEY, JSON.stringify(found));
  } catch {
    /* sessionStorage unavailable (private mode, etc.) — attribution is a nice-to-have */
  }
}

export function getAttribution(): Record<string, string> | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}
