import { describe, expect, it } from "vitest";
import {
  assignUnits,
  deliveryFee,
  expandDemands,
  OutsideServiceArea,
  rentalPrice,
  resolveCommission,
  unavailable,
  type Resource,
} from "./booking-rules";

const at = (h: number) => new Date(Date.UTC(2026, 10, 7, h));

// Placeholder numbers; real values come from the client checklist.
const resources: Resource[] = [
  { id: "trailer-1", quantity: 1, bufferMinutes: 60 },
  { id: "tow-truck", quantity: 1, bufferMinutes: 0 },
  { id: "coach", quantity: 2, bufferMinutes: 0 },
  { id: "bouncer", quantity: 1, bufferMinutes: 30 },
];
const components = {
  "trailer-1-listing": [
    { resourceId: "trailer-1", qty: 1 },
    { resourceId: "tow-truck", qty: 1 },
    { resourceId: "coach", qty: 1 },
  ],
  "bouncer-listing": [{ resourceId: "bouncer", qty: 1 }],
  "party-package": [{ resourceId: "bouncer", qty: 1 }],
};
const line = (listingId: string, from: number, to: number) => ({
  listingId,
  qty: 1,
  start: at(from),
  end: at(to),
});

describe("availability", () => {
  const booked = expandDemands([line("trailer-1-listing", 12, 15)], components);

  it("rejects a second customer on the same slot", () =>
    expect(
      unavailable(
        resources,
        expandDemands([line("trailer-1-listing", 13, 16)], components),
        booked,
      ),
    ).toContain("trailer-1"));

  it("enforces the buffer but allows after it", () => {
    const tooSoon = expandDemands([line("trailer-1-listing", 15, 17)], components);
    const ok = expandDemands([line("trailer-1-listing", 16, 18)], components);
    expect(unavailable(resources, tooSoon, booked)).toContain("trailer-1");
    expect(unavailable(resources, ok, booked)).toEqual([]);
  });

  it("a free trailer is not bookable without a tow truck", () => {
    const res = resources.map((r) => (r.id === "tow-truck" ? { ...r, quantity: 0 } : r));
    expect(
      unavailable(res, expandDemands([line("trailer-1-listing", 18, 20)], components), []),
    ).toEqual(["tow-truck"]);
  });

  it("a package and a standalone order share the same bouncer", () => {
    const pkg = expandDemands([line("party-package", 12, 15)], components);
    const standalone = expandDemands([line("bouncer-listing", 13, 14)], components);
    expect(unavailable(resources, standalone, pkg)).toEqual(["bouncer"]);
    // Same request containing both also fails.
    expect(unavailable(resources, [...pkg, ...standalone], [])).toEqual(["bouncer"]);
  });
});

describe("delivery", () => {
  const cambridge = { includedKm: 15, perKm: 1.5, minimumFee: 25, trips: 2 };
  it("charges the minimum inside the included distance, never $0", () =>
    expect(deliveryFee(cambridge, 10)).toBe(25));
  it("is free inside the radius only when the base's minimum is 0", () =>
    expect(deliveryFee({ ...cambridge, minimumFee: 0 }, 10)).toBe(0));
  it("per-km both trips, with minimum", () => {
    expect(deliveryFee(cambridge, 16)).toBe(25); // 1 km × 1.5 × 2 = 3 → minimum 25
    expect(deliveryFee(cambridge, 35)).toBe(60); // 20 km × 1.5 × 2
  });
  it("flat city amount wins for trailers", () =>
    expect(deliveryFee({ ...cambridge, flatByCity: { guelph: 90 } }, 40, "Guelph")).toBe(90));
});

describe("GameZone travel tariff (client rules, 2 Dec 2026)", () => {
  // Greater of $75 or $2.50 per ONE-WAY km, one charge, city fee first, 250 km radius.
  const gze = {
    includedKm: 0,
    perKm: 2.5,
    minimumFee: 75,
    trips: 1,
    maxKm: 250,
    flatByCity: { brampton: 50 },
  };
  it("charges the $75 floor on short trips", () =>
    expect(deliveryFee(gze, 20, "Oakville")).toBe(75));
  it("$2.50 per one-way km, not doubled", () => expect(deliveryFee(gze, 100, "Guelph")).toBe(250));
  it("city zone fee wins over distance, never both", () =>
    expect(deliveryFee(gze, 40, " Brampton ")).toBe(50));
  it("prices exactly 250 km", () => expect(deliveryFee(gze, 250, "Kingston")).toBe(625));
  it("refuses past 250 km instead of guessing", () =>
    expect(() => deliveryFee(gze, 250.1, "Ottawa")).toThrow(OutsideServiceArea));

  // Brief p3: the most specific place wins; Toronto isn't in the table, so it pays by distance.
  const zones = { ...gze, flatByCity: { vaughan: 75, maple: 100, mississauga: 75 } };
  it("a listed locality overrides its municipality", () =>
    expect(deliveryFee(zones, 30, ["Maple", "Vaughan"])).toBe(100));
  it("the municipality applies when the locality isn't listed", () =>
    expect(deliveryFee(zones, 30, ["Woodbridge West", "Vaughan"])).toBe(75));
  it("Toronto: greater of $75 or $2.50 per one-way km", () => {
    expect(deliveryFee(zones, 20, ["Scarborough", "Toronto"])).toBe(75);
    expect(deliveryFee(zones, 40, ["Scarborough", "Toronto"])).toBe(100);
    expect(deliveryFee(zones, 100.5, ["Toronto"])).toBe(251.25);
  });
  it("a listed fixed fee is never replaced by a higher distance result", () =>
    expect(deliveryFee(zones, 45, ["Mississauga"])).toBe(75));
});

describe("commission", () => {
  const rules = [
    { rate: 0.2 },
    { categoryId: "inflatables", rate: 0.18 },
    { vendorId: "grand-river", rate: 0.15 },
    { vendorId: "grand-river", categoryId: "inflatables", rate: 0.12 },
  ];
  const item = {
    vendorId: "grand-river",
    categoryId: "inflatables",
    regionId: "kw",
    ownInventory: false,
  };
  it("most specific wins", () => expect(resolveCommission(rules, item)).toBe(0.12));
  it("falls back to broader rules", () =>
    expect(resolveCommission(rules, { ...item, vendorId: "other" })).toBe(0.18));
  it("own inventory pays none", () =>
    expect(resolveCommission(rules, { ...item, ownInventory: true })).toBe(0));
});

describe("rentalPrice", () => {
  // Purple Castle Combo as GRI quotes it: same price up to 4 h, then +$53/h, day rate past 16 h.
  const ladder = {
    hourPrices: [445.5, 445.5, 445.5, 445.5, 498.5, 551.5, ...Array(10).fill(600)],
    dayPrice: 1505.5,
    extraDayPrice: 1272,
  };
  const castle = { unit: "event", price: 445.5, ladder };

  it("reads the supplier ladder, counting a started hour as a full one", () => {
    expect(rentalPrice(castle, 2)).toBe(445.5);
    expect(rentalPrice(castle, 4)).toBe(445.5);
    expect(rentalPrice(castle, 4.5)).toBe(498.5);
    expect(rentalPrice(castle, 6)).toBe(551.5);
    expect(rentalPrice(castle, 20)).toBe(1505.5);
  });

  it("overnight is the day rate; each further started day adds GRI's extra-day rate", () => {
    expect(rentalPrice(castle, 24)).toBe(1505.5);
    expect(rentalPrice(castle, 48)).toBe(2777.5); // GRI: "$2,777.50 for 2 days"
    expect(rentalPrice(castle, 72)).toBe(4049.5); // GRI: "$4,049.50 for 3 days"
    expect(rentalPrice(castle, 49)).toBe(4049.5);
  });

  it("staff-set lengths win: shortest one that covers, else the usual rules", () => {
    const durations = [
      { minutes: 180, price: 600 },
      { minutes: 90, price: 400 },
    ];
    const l = { unit: "event", price: 350, ladder: { hourPrices: [], dayPrice: null, durations } };
    expect(rentalPrice(l, 1)).toBe(400);
    expect(rentalPrice(l, 1.5)).toBe(400);
    expect(rentalPrice(l, 2)).toBe(600);
    expect(rentalPrice(l, 5)).toBe(350); // longer than any set length: flat price
  });

  it("without a ladder: per hour or flat, as before", () => {
    expect(rentalPrice({ unit: "hour", price: 50 }, 2.5)).toBe(125);
    expect(rentalPrice({ unit: "event", price: 300, ladder: null }, 9)).toBe(300);
  });
});

describe("assignUnits", () => {
  // Two real trailers behind the "trailers" group, each with its own calendar and a shared
  // one-hour buffer after an event (the hour belongs between two events, not on both sides).
  const trailers: Resource[] = [
    { id: "gz1", quantity: 1, bufferMinutes: 60 },
    { id: "gz2", quantity: 1, bufferMinutes: 60 },
  ];
  const members = { trailers: ["gz1", "gz2"] };
  /** Hours past midnight, fractions allowed (19.5 = 7:30 pm). */
  const t = (h: number) => new Date(Date.UTC(2026, 10, 7) + h * 3_600_000);
  const want = (from: number, to: number) => [
    { resourceId: "trailers", qty: 1, start: t(from), end: t(to) },
  ];

  it("leaves a resource that is not a group alone", () => {
    const d = [{ resourceId: "drivers", qty: 1, start: t(10), end: t(12) }];
    expect(assignUnits(trailers, members, d, [])).toEqual(d);
  });

  it("puts the first booking on the preferred unit", () => {
    expect(assignUnits(trailers, members, want(10, 12), [])[0]!.resourceId).toBe("gz1");
  });

  it("sends a back-to-back booking to the second trailer, buffer respected", () => {
    const existing = [{ resourceId: "gz1", qty: 1, start: t(10), end: t(12) }];
    // 12:00 start is inside gz1's 60-minute tail, so it must go to gz2.
    expect(assignUnits(trailers, members, want(12, 14), existing)[0]!.resourceId).toBe("gz2");
  });

  it("reuses the first trailer once its buffer has passed", () => {
    const existing = [{ resourceId: "gz1", qty: 1, start: t(10), end: t(12) }];
    expect(assignUnits(trailers, members, want(13, 15), existing)[0]!.resourceId).toBe("gz1");
  });

  it("spreads two trailers in one cart across both units", () => {
    const two = [...want(10, 12), ...want(10, 12)];
    expect(assignUnits(trailers, members, two, []).map((d) => d.resourceId)).toEqual([
      "gz1",
      "gz2",
    ]);
  });

  it("when both are busy it returns the first unit so unavailable() reports the clash", () => {
    const existing = [
      { resourceId: "gz1", qty: 1, start: t(10), end: t(12) },
      { resourceId: "gz2", qty: 1, start: t(10), end: t(12) },
    ];
    const got = assignUnits(trailers, members, want(11, 13), existing);
    expect(got[0]!.resourceId).toBe("gz1");
    expect(unavailable(trailers, got, existing)).toEqual(["gz1"]);
  });

  it("a group whose units are all switched off is refused, not booked on the group", () => {
    // assignUnits only knows the unit ids; unavailable() is given the active resources, so an
    // offline trailer resolves to nothing bookable rather than falling back to a pooled count.
    const got = assignUnits([], members, want(10, 12), []);
    expect(got[0]!.resourceId).toBe("gz1");
    expect(unavailable([], got, [])).toEqual(["gz1"]);
  });

  it("Dec 12: four back-to-back parties fit across two trailers, no time changed", () => {
    // The real imported day: 11-14, 14-17, 17-19:30, 19:30-22:30.
    const day = [...want(11, 14), ...want(14, 17), ...want(17, 19.5), ...want(19.5, 22.5)];
    const got = assignUnits(trailers, members, day, []);
    expect(got.map((d) => d.resourceId)).toEqual(["gz1", "gz2", "gz1", "gz2"]);
    expect(unavailable(trailers, got, [])).toEqual([]);
  });
});

// V1 master: ONE shared 60-minute gap between bookings on a resource, not one each side.
describe("buffer gap", () => {
  const trailer = [{ id: "t", quantity: 1, bufferMinutes: 60 }];
  const at = (h: number) => new Date(`2026-12-01T${String(h).padStart(2, "0")}:00:00Z`);
  // takenDemands strips the stored trailing buffer, so existing rows are the real party times.
  const existing = [{ resourceId: "t", qty: 1, start: at(10), end: at(12) }];
  const want = (a: number, b: number) => [{ resourceId: "t", qty: 1, start: at(a), end: at(b) }];

  it("needs 60 minutes after, not 120", () => {
    expect(unavailable(trailer, want(12, 13), existing)).toEqual(["t"]);
    expect(unavailable(trailer, want(13, 14), existing)).toEqual([]);
  });
  it("needs 60 minutes before, not 120", () => {
    expect(unavailable(trailer, want(9, 10), existing)).toEqual(["t"]);
    expect(unavailable(trailer, want(8, 9), existing)).toEqual([]);
  });
});
