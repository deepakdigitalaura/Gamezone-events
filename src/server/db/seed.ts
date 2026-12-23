// Placeholder seed built from src/data/catalog.ts so the site's ids exist as real rows.
// Idempotent: existing rows are left alone (admin edits win), so it is safe to rerun.
// PLACEHOLDERS (client to confirm): yard address, tow/driver/coach pools of 2,
// 20 units of stock per retail product, partner commission from catalog.ts.
import { categories, listings, packages, storeProducts, vendors } from "@/data/catalog";
import { FREE_DELIVERY_KM, MIN_DELIVERY_FEE, SURCHARGE_PER_KM } from "@/lib/pricing";
import type { TruckSettings } from "@/lib/truck-pricing";
import * as s from "./schema";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

type Db = PgDatabase<PgQueryResultHKT>;

const PLACEHOLDER_STOCK = 20;
/** Until the client gives the real yard address; booking refuses to price delivery from it. */
export const YARD_TBD = "Game Zone yard (address TBD)";
// One per trailer until the client confirms tow vehicles, drivers and coaches.
const CREW_POOLS = ["tow-vehicles", "drivers", "coaches"];
/** Shared capacity pools, not equipment: never flagged for maintenance. */
export const FLEET_POOLS = ["trailers", ...CREW_POOLS];

// Gaming trailer checkout v2: the live WordPress packages, add-ons and rules (2026-10-29 audit).
// Prices, slots, deposit and add-on quantities are editable in admin; these are the start values.
// Base rates are the V1 master's (p11, 25 Nov 2026); the 4 h package has no approved new rate.
// Owner facts (Dec 16 2026): both trailers (24 ft / 6 TVs and 40 ft / 8 TVs) host up to 24 players
// at one time; we provide our own power. No unverified game counts. Editable per package in admin.
export const TRUCK_PACKAGE_PERKS = [
  "Up to 24 players at one time",
  "Game Coach included",
  "Setup and power provided",
];
export const TRUCK_PACKAGES = [
  {
    id: "truck-pkg-1-5h",
    minutes: 90,
    price: 499,
    label: "Starter",
    blurb: "A quick, high-energy party for younger kids.",
  },
  {
    id: "truck-pkg-2h",
    minutes: 120,
    price: 575,
    label: "Most Popular",
    blurb: "The classic party: time for every game and a group photo.",
  },
  {
    id: "truck-pkg-3h",
    minutes: 180,
    price: 699,
    label: "Best Value",
    blurb: "Our longest public package, for bigger groups and longer parties.",
  },
  {
    id: "truck-pkg-4h",
    minutes: 240,
    price: 749,
    label: "Extended",
    blurb: "Staff-booked long events.",
    adminOnly: true,
  },
];
/** `resource` = what it reserves (null = nothing to run out of); `extraMinutes` lengthens the event. */
// Dec 23 2026 (user-approved): Ismail v2.8.1 extras (lib/defaults.js addons), verbatim.
// The extra gaming hour stays as an add-on at his +$175/h rate.
export const TRUCK_ADDONS = [
  {
    id: "addon-players",
    name: "Additional Gaming Hour",
    desc: "One more hour of gaming on the same booking.",
    price: 175,
    resource: null,
    extraMinutes: 60,
  },
  {
    id: "addon-soccer-dart",
    name: "Soccer Dart",
    price: 149,
    resource: "soccer-dart",
    desc: "An active soccer target challenge. Needs a flat, open outdoor area.",
  },
  {
    id: "addon-basketball",
    name: "Basketball inflatable",
    price: 149,
    resource: "basketball",
    desc: "An inflatable basketball shoot-out. Needs a flat, open outdoor area.",
  },
  {
    id: "addon-vr",
    name: "VR headset",
    price: 149,
    resource: "vr-headsets",
    desc: "A VR session with one headset. Suitability and supervision apply.",
  },
  {
    id: "addon-karaoke",
    name: "Karaoke",
    price: 99,
    resource: "karaoke",
    desc: "A karaoke system with microphones.",
  },
  {
    id: "addon-cornhole",
    name: "Cornhole",
    price: 49,
    resource: "cornhole",
    desc: "A cornhole set for guests between games.",
  },
  {
    id: "addon-connect4",
    name: "Giant Connect 4",
    price: 49,
    resource: "connect4",
    desc: "An oversized Connect 4 for all ages.",
  },
  {
    id: "addon-axe",
    name: "Foam axe throwing",
    price: 49,
    resource: "foam-axe",
    desc: "A foam axe-throwing target.",
  },
];
// His stock: one of each.
export const ADDON_RESOURCES = [
  { id: "vr-headsets", name: "VR headsets", quantity: 1 },
  { id: "soccer-dart", name: "Soccer Dart inflatable", quantity: 1 },
  { id: "basketball", name: "Basketball inflatable", quantity: 1 },
  { id: "karaoke", name: "Karaoke system", quantity: 1 },
  { id: "cornhole", name: "Cornhole set", quantity: 1 },
  { id: "connect4", name: "Giant Connect 4", quantity: 1 },
  { id: "foam-axe", name: "Foam axe throwing target", quantity: 1 },
];
export const TRUCK_SETTINGS: TruckSettings = {
  startSlots: ["10:30", "11:00", "13:30", "14:00", "16:30", "17:00", "19:30", "20:00"],
  extraSlots: {},
  popularSlot: "13:30",
  // $25 off the start times that usually go empty (morning and late evening); staff edit both.
  // Dec 14 2026 client instruction: 50% of the final payable total upfront, not a flat dollar amount.
  deposit: 0.5,
  // Dec 14 2026 client instruction: both trucks, up to the seating upgrade is assessed.
  playerCapacity: 24,
  // Dec 23 2026: his rules — 3 h includes one of VR / Soccer Dart / Basketball, two bundles.
  addons: {
    upgradeHours: 3,
    upgradeKeys: ["addon-vr", "addon-soccer-dart", "addon-basketball"],
    upgradePrices: [0, 149, 149],
    requires: {},
    bundles: [
      { label: "Yard Games", items: ["addon-cornhole", "addon-connect4", "addon-axe"], price: 99 },
      {
        label: "Complete",
        items: [
          "addon-soccer-dart",
          "addon-basketball",
          "addon-cornhole",
          "addon-connect4",
          "addon-axe",
        ],
        price: 348,
      },
    ],
  },
};

export function seedRows() {
  const own = new Set(vendors.filter((v) => v.own).map((v) => v.id));
  const trucks = listings.filter((l) => own.has(l.vendorId));
  const partners = listings.filter((l) => !own.has(l.vendorId));
  const truckPool = { trailers: trucks.length, crew: trucks.length };

  const vendorRows = vendors.map((v) => ({ id: v.id, name: v.name, ownInventory: v.own }));
  const categoryRows = [
    ...categories.map((c, i) => ({ id: c.id, name: c.name, blurb: c.blurb, sortOrder: i })),
    { id: "packages", name: "Party Packages", sortOrder: categories.length },
    { id: "store", name: "Holiday store", sortOrder: categories.length + 1 },
    { id: "truck-packages", name: "Gaming trailer packages", sortOrder: categories.length + 2 },
    { id: "truck-addons", name: "Gaming trailer add-ons", sortOrder: categories.length + 3 },
  ];
  const dispatchRows = [
    {
      id: "gze-yard",
      vendorId: "gze",
      name: "Game Zone yard",
      baseAddress: YARD_TBD,
      includedKm: FREE_DELIVERY_KM,
      perKm: SURCHARGE_PER_KM,
      minimumFee: MIN_DELIVERY_FEE,
      trips: 1,
    },
  ];
  const resourceRows = [
    ...trucks.map((t) => ({
      id: t.slug,
      vendorId: "gze",
      name: t.name,
      // Each trailer keeps its own calendar; a package booking is assigned to one of them.
      memberOf: "trailers",
      dispatchProfileId: "gze-yard",
    })),
    // The group a package books against; its units are the trucks above.
    {
      id: "trailers",
      vendorId: "gze",
      name: "Gaming trailers",
      quantity: truckPool.trailers,
      dispatchProfileId: "gze-yard",
    },
    ...CREW_POOLS.map((id) => ({
      id,
      vendorId: "gze",
      name: id,
      quantity: truckPool.crew,
      bufferMinutes: 0,
    })),
    ...ADDON_RESOURCES.map((r) => ({ ...r, vendorId: "gze" })),
  ];
  const fleet = FLEET_POOLS;

  const base = { status: "published" as const };
  const listingRows = [
    ...trucks.map((t) => ({
      ...base,
      id: t.slug,
      slug: t.slug,
      vendorId: t.vendorId,
      categoryId: t.category,
      kind: "rental" as const,
      bookingMode: "instant" as const,
      name: t.name,
      description: t.description,
      price: t.price,
      unit: t.unit,
    })),
    ...packages.map((p) => ({
      ...base,
      id: p.id,
      slug: `package-${p.id}`,
      vendorId: "gze",
      categoryId: "packages",
      kind: "package" as const,
      bookingMode: "instant" as const,
      name: p.name,
      description: p.tagline,
      price: p.price,
      unit: "event",
      includedMinutes: p.hours * 60,
    })),
    // We don't own these: they are quoted by hand through the inquiry form, never cart-booked.
    ...partners.map((l) => ({
      ...base,
      id: l.slug,
      slug: l.slug,
      vendorId: l.vendorId,
      categoryId: l.category,
      kind: "rental" as const,
      bookingMode: "quote" as const,
      name: l.name,
      description: l.description,
      price: l.price,
      unit: l.unit,
    })),
    ...storeProducts.map((p) => ({
      ...base,
      id: p.id,
      slug: `store-${p.id}`,
      vendorId: "gze",
      categoryId: "store",
      kind: p.kind === "personalized" ? ("personalized" as const) : ("retail" as const),
      bookingMode: "instant" as const,
      name: p.name,
      description: p.blurb,
      price: p.price,
      unit: "item",
      stock: p.kind === "personalized" ? null : PLACEHOLDER_STOCK,
    })),
    ...TRUCK_PACKAGES.map((p) => ({
      ...base,
      id: p.id,
      slug: p.id,
      vendorId: "gze",
      categoryId: "truck-packages",
      kind: "package" as const,
      bookingMode: "instant" as const,
      name: `Gaming trailer, ${p.minutes / 60} hours`,
      description: p.blurb,
      price: p.price,
      unit: "event",
      includedMinutes: p.minutes,
      minNoticeHours: 24,
      details: {
        label: p.label,
        blurb: p.blurb,
        perks: TRUCK_PACKAGE_PERKS,
        ...(p.adminOnly && { adminOnly: true }),
      },
    })),
    ...TRUCK_ADDONS.map((a) => ({
      ...base,
      id: a.id,
      slug: a.id,
      vendorId: "gze",
      categoryId: "truck-addons",
      kind: "service" as const,
      bookingMode: "instant" as const,
      name: a.name,
      description: a.desc,
      price: a.price,
      unit: "item",
      minNoticeHours: 24,
      details: a.extraMinutes ? { extraMinutes: a.extraMinutes } : {},
    })),
  ];
  const componentRows = [
    // A named truck reserves itself plus crew. It must NOT also reserve the "trailers" group,
    // or booking one trailer would consume a second one through the group.
    ...trucks.flatMap((t) =>
      [t.slug, ...CREW_POOLS].map((r) => ({ listingId: t.slug, resourceId: r })),
    ),
    ...packages.flatMap((p) => fleet.map((r) => ({ listingId: p.id, resourceId: r }))),
    ...TRUCK_PACKAGES.flatMap((p) => fleet.map((r) => ({ listingId: p.id, resourceId: r }))),
    ...TRUCK_ADDONS.filter((a) => a.resource).map((a) => ({
      listingId: a.id,
      resourceId: a.resource!,
    })),
  ];
  const commissionRows = vendors
    .filter((v) => !v.own)
    .map((v) => ({ vendorId: v.id, rate: v.commissionPct / 100 }));

  return {
    vendorRows,
    categoryRows,
    dispatchRows,
    resourceRows,
    listingRows,
    componentRows,
    commissionRows,
    settingRows: [{ key: "truck", value: TRUCK_SETTINGS }],
    couponRows: [{ code: "GZE50", kind: "fixed", amount: 50, fullPaymentOnly: true }],
  };
}

export async function seed(db: Db) {
  const r = seedRows();
  await db.transaction(async (tx) => {
    await tx.insert(s.vendors).values(r.vendorRows).onConflictDoNothing();
    await tx.insert(s.categories).values(r.categoryRows).onConflictDoNothing();
    await tx.insert(s.dispatchProfiles).values(r.dispatchRows).onConflictDoNothing();
    await tx.insert(s.resources).values(r.resourceRows).onConflictDoNothing();
    await tx.insert(s.listings).values(r.listingRows).onConflictDoNothing();
    await tx.insert(s.listingComponents).values(r.componentRows).onConflictDoNothing();
    await tx.insert(s.settings).values(r.settingRows).onConflictDoNothing();
    await tx.insert(s.coupons).values(r.couponRows).onConflictDoNothing();
    // commission_rules has a random uuid key, so only seed when the table is empty.
    const existing = await tx.select({ id: s.commissionRules.id }).from(s.commissionRules).limit(1);
    if (!existing.length) await tx.insert(s.commissionRules).values(r.commissionRows);
  });
  return r;
}
