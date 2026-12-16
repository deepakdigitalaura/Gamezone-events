// Usage: bun scripts/gz-extras.ts           dry run: prints what would change, writes nothing
//        bun scripts/gz-extras.ts --apply   writes it. Safe to rerun.
// Client brief "GameZone website packages and travel" (2 Dec 2026) §2: soccer darts and basketball
// $149 each with no pair discount (all add-on bundles go), no free upgrade on the 3 h package,
// VR $150 up to 2 h / $200 for 3 h, extra headset $75, extra gaming hour $150. Accepted bookings
// keep their snapshot prices (booking_items).
import { eq } from "drizzle-orm";
import { truckSettings } from "@/server/booking.server";
import { withDb } from "@/server/db/client.server";
import { listings } from "@/server/db/schema";
import { TRUCK_ADDONS, TRUCK_PACKAGES, TRUCK_SETTINGS } from "@/server/db/seed";
import { saveAddonRules } from "@/server/truck.server";

const apply = process.argv.includes("--apply");
const ADDONS = [
  "addon-players",
  "addon-vr",
  "addon-vr-extra",
  "addon-soccer-dart",
  "addon-basketball",
];

await withDb(async (db) => {
  const before = (await truckSettings(db)).addons;
  console.log("add-on rules:", JSON.stringify(before), "->", JSON.stringify(TRUCK_SETTINGS.addons));

  const rows = [
    ...TRUCK_ADDONS.filter((a) => ADDONS.includes(a.id)).map((a) => ({
      id: a.id,
      set: { name: a.name, description: a.desc, price: a.price },
      details: a.extraMinutes ? { extraMinutes: a.extraMinutes } : {},
    })),
    ...TRUCK_PACKAGES.filter((p) => p.id === "truck-pkg-3h").map((p) => ({
      id: p.id,
      set: { description: p.blurb },
      details: { blurb: p.blurb },
    })),
  ];
  for (const r of rows) {
    const [l] = await db.select().from(listings).where(eq(listings.id, r.id));
    if (!l) {
      console.log(`  ${r.id}: MISSING on this database`);
      continue;
    }
    const details = { ...l.details, ...r.details };
    for (const [k, v] of Object.entries(r.set))
      if (l[k as keyof typeof r.set] !== v)
        console.log(`  ${r.id}.${k}: ${l[k as keyof typeof r.set]} -> ${v}`);
    for (const [k, v] of Object.entries(r.details))
      if (l.details[k] !== v) console.log(`  ${r.id}.details.${k}: ${l.details[k]} -> ${v}`);
    if (apply)
      await db
        .update(listings)
        .set({ ...r.set, details })
        .where(eq(listings.id, r.id));
  }
  if (apply) await saveAddonRules(db, TRUCK_SETTINGS.addons);
  console.log(apply ? "applied" : "(dry run)");
});
