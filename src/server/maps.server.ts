// Server-only: Google Routes API (drive distance/time) and Places API (New) (address autocomplete).
// The key is read per request and only ever sent to Google in a header, never to the browser.

export class MapsNotConnected extends Error {
  constructor() {
    super("Google Maps not connected yet");
  }
}

async function google<T>(url: string, fieldMask: string, body?: unknown): Promise<T> {
  const key = process.env["GOOGLE_MAPS_API_KEY"];
  if (!key) throw new MapsNotConnected();
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": fieldMask,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : null,
  });
  // Google's error body never echoes the key, so it's safe to surface.
  if (!res.ok) throw new Error(`Google Maps ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json() as Promise<T>;
}

const COORDS = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
/** "43.59,-79.64" is sent as a map point; anything else as an address. */
const waypoint = (place: string) => {
  const m = COORDS.exec(place);
  return m
    ? { location: { latLng: { latitude: Number(m[1]), longitude: Number(m[2]) } } }
    : { address: place };
};

/** Road distance and drive time between two places (no live traffic: stable quotes). */
export async function drive(origin: string, destination: string) {
  const { routes } = await google<{ routes?: { distanceMeters?: number; duration?: string }[] }>(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    "routes.distanceMeters,routes.duration",
    { origin: waypoint(origin), destination: waypoint(destination), travelMode: "DRIVE" },
  );
  const r = routes?.[0];
  if (!r) throw new Error("No driving route found to that address");
  return {
    km: (r.distanceMeters ?? 0) / 1000,
    minutes: Math.ceil(parseInt(r.duration ?? "0") / 60),
  };
}

/** createHold's `kmFrom` dependency. */
/** A route Google couldn't answer: the customer is told to call instead. */
export class NoDeliveryQuote extends Error {}

export const noQuote = (e: unknown): never => {
  if (e instanceof MapsNotConnected) throw e;
  console.error("Google Maps route failed", e);
  throw new NoDeliveryQuote();
};

/** Google drive time for §10 travel checks; any Maps failure becomes NoDeliveryQuote. */
export const driveMinutes = async (from: string, to: string) =>
  (await drive(from, to).catch(noQuote)).minutes;

export const kmFrom = async (base: string, event: string) => (await drive(base, event)).km;

/** Not an Ontario event address: no online travel price. */
export class OutsideOntario extends Error {
  constructor() {
    super("We book Ontario addresses online. Please call us for a quote for this location.");
  }
}

const AREA_TYPES = [
  "neighborhood",
  "sublocality_level_1",
  "sublocality",
  "locality",
  "administrative_area_level_3",
];

/**
 * Place names of an event address from Google, most specific first ("Maple", "Vaughan"),
 * so travel is priced from where the address really is, not the city the customer typed.
 */
export async function areasOf(address: string) {
  const { places } = await google<{
    places?: { addressComponents?: { longText: string; shortText: string; types: string[] }[] }[];
  }>("https://places.googleapis.com/v1/places:searchText", "places.addressComponents", {
    textQuery: address,
    regionCode: "ca",
  });
  const parts = places?.[0]?.addressComponents;
  if (!parts) throw new Error("Address not found");
  const province = parts.find((c) => c.types.includes("administrative_area_level_1"));
  if (province?.shortText !== "ON") throw new OutsideOntario();
  return AREA_TYPES.flatMap((t) => parts.filter((c) => c.types.includes(t)).map((c) => c.longText));
}

/** Canadian address suggestions. One sessionToken per typing session keeps Google billing per session. */
export async function suggestAddresses(input: string, sessionToken: string, cities = false) {
  const { suggestions = [] } = await google<{
    suggestions?: { placePrediction?: { placeId: string; text: { text: string } } }[];
  }>(
    "https://places.googleapis.com/v1/places:autocomplete",
    "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text",
    {
      input,
      sessionToken,
      includedRegionCodes: ["ca"],
      ...(cities && { includedPrimaryTypes: ["locality", "sublocality", "postal_town"] }),
    },
  );
  return suggestions.flatMap((s) =>
    s.placePrediction
      ? [{ placeId: s.placePrediction.placeId, text: s.placePrediction.text.text }]
      : [],
  );
}

/** Street address + city for a picked suggestion (ends the billing session). */
export async function addressOf(placeId: string, sessionToken: string) {
  const p = await google<{
    addressComponents?: { longText: string; types: string[] }[];
  }>(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(sessionToken)}`,
    "addressComponents",
  );
  const part = (t: string) => p.addressComponents?.find((c) => c.types.includes(t))?.longText ?? "";
  return {
    address: [part("street_number"), part("route")].filter(Boolean).join(" "),
    city: part("locality") || part("sublocality") || part("administrative_area_level_3"),
  };
}
