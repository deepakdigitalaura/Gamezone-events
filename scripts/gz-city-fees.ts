// Usage: bun scripts/gz-city-fees.ts           dry run: prints what would change, writes nothing
//        bun scripts/gz-city-fees.ts --apply   writes it. Safe to rerun.
// Client brief "GameZone website packages and travel" (2 Dec 2026) p3: fixed travel fee per
// listed city/locality, before HST. Toronto and its neighbourhoods (incl. Scarborough) are left
// OUT on purpose: unlisted places pay max($75, $2.50 x one-way road km) from the base's
// minimumFee/perKm. Localities (Maple, Bolton, Stoney Creek...) beat their municipality because
// deliveryFee matches the most specific place name first. Existing bookings keep their snapshot.
import { eq } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { dispatchProfiles } from "@/server/db/schema";

const ZONES: [number, string[]][] = [
  [75, ["Mississauga"]], // zone 0 (its Toronto entries use the distance rule)
  [75, ["Brampton", "Burlington", "Milton", "Oakville", "Vaughan", "Woodbridge"]], // zone 1
  [
    100,
    [
      "Bolton",
      "King City",
      "Kleinburg",
      "Maple",
      "Markham",
      "Georgetown",
      "Thornhill",
      "Richmond Hill",
      "Acton",
      "Halton Hills",
    ],
  ], // zone 2
  [
    150,
    [
      "Ajax",
      "Whitby",
      "Stouffville",
      "Whitchurch-Stouffville",
      "Orangeville",
      "Hamilton",
      "Ancaster",
      "Dundas",
      "Flamborough",
      "Waterdown",
      "Oshawa",
      "Guelph",
      "Aurora",
      "Newmarket",
      "Caledon",
      "Pickering",
      "Courtice",
      "East Gwillimbury",
    ],
  ], // zone 3
  [
    200,
    [
      "Bradford",
      "Bradford West Gwillimbury",
      "Rockwood",
      "Erin",
      "Grimsby",
      "Beamsville",
      "Binbrook",
      "Lincoln",
      "Stoney Creek",
      "Uxbridge",
      "Elora",
      "Fergus",
    ],
  ], // zone 4
  [
    250,
    [
      "Alliston",
      "New Tecumseth",
      "Barrie",
      "Bowmanville",
      "Brantford",
      "Paris",
      "Shelburne",
      "Keswick",
      "Georgina",
      "Sutton",
      "Port Perry",
      "Innisfil",
      "Thorold",
      "St. Catharines",
      "Welland",
      "Fort Erie",
      "Niagara Falls",
    ],
  ], // zone 5
];
const fees = Object.fromEntries(
  ZONES.flatMap(([fee, names]) => names.map((n) => [n.toLowerCase(), fee])),
);
// Same rule for every unlisted Ontario address: $75 floor, $2.50 per ONE-WAY km, 250 km.
// Brief p4: Zone 5 ($250) and unlisted > 100 km (fee > $250) need a 2-hour booking.
const tariff = {
  includedKm: 0,
  perKm: 2.5,
  minimumFee: 75,
  trips: 1,
  maxKm: 250,
  longTripFee: 250,
  longTripMinHours: 2,
};
const apply = process.argv.includes("--apply");

await withDb(async (db) => {
  const [row] = await db.select().from(dispatchProfiles).where(eq(dispatchProfiles.id, "gze-yard"));
  if (!row) return console.log("gze-yard: MISSING on this database");
  const before = row.flatByCity ?? {};
  for (const [k, v] of Object.entries(fees))
    if (before[k] !== v) console.log(`  ${k}: ${before[k] ?? "-"} -> $${v}`);
  for (const k of Object.keys(before))
    if (!(k in fees)) console.log(`  ${k}: $${before[k]} -> removed`);
  for (const [k, v] of Object.entries(tariff))
    if (row[k as keyof typeof tariff] !== v)
      console.log(`  ${k}: ${row[k as keyof typeof tariff]} -> ${v}`);
  console.log(`${Object.keys(fees).length} listed places${apply ? "" : "  (dry run)"}`);
  if (apply)
    await db
      .update(dispatchProfiles)
      .set({ ...tariff, flatByCity: fees })
      .where(eq(dispatchProfiles.id, "gze-yard"));
});
