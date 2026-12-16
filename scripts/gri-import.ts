// Usage: bun scripts/gri-import.ts           dry run: prints what would change, writes nothing
//        bun scripts/gri-import.ts --apply   writes it (one transaction). Safe to rerun.
// Input: material/gri-inventory.json from scripts/gri-scrape.ts.
// New GRI items go in as partner rentals in "Request availability" mode (launch rule: partner
// bookings are approved by hand until a live connection exists). Items already in the database
// only get GRI's current prices and source link; staff-edited names, text, photos, category
// and status are left alone.
import { readFileSync } from "node:fs";
import { inArray } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { categories, listings } from "@/server/db/schema";
import type { GriItem } from "./gri-scrape";

const VENDOR = "gri";
const apply = process.argv.includes("--apply");

/** GRI category -> ours. A [id, name] pair is a category we add. */
const CATEGORY: Record<string, string | [string, string]> = {
  "combo-bouncers": "inflatables",
  "basic-bouncers": "inflatables",
  "toddler-units": "inflatables",
  slides: "inflatables",
  interactives: "interactives",
  "obstacle-courses": "obstacle-courses",
  "games-and-activities": "yard-games",
  "whats-new": "yard-games",
  "fun-food-machines": "concessions",
  "photo-booth": "photo-booths",
  "tents-tables-chairs": "tents",
  "mechanical-bull": "specialty",
  "rock-climbing-wall": "specialty",
  "axe-throwing-trailer": "specialty",
  "trackless-train": "specialty",
  "escape-room": "specialty",
  "gaming-trailers": "specialty",
  "water-fun": ["water-fun", "Water Fun"],
  "casino-games": ["casino-games", "Casino Games"],
  "promotional-items": ["promotional-inflatables", "Promotional Inflatables"],
  mascots: ["mascots", "Mascots"],
  entertainers: ["entertainers", "Entertainers"],
  accessories: ["accessories", "Accessories"],
};

/** Imported but kept as drafts for staff to decide on. */
const draftReason = (i: GriItem) =>
  i.category === "gaming-trailers"
    ? "GRI's own gaming trailer (competes with ours)"
    : !i.hourPrices[0]
      ? "GRI quotes it on request ($0 online)"
      : null;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const items: GriItem[] = JSON.parse(readFileSync("material/gri-inventory.json", "utf8"));
// "What's New" repeats items listed elsewhere; keep the real category's copy.
const seen = new Map<string, GriItem>();
const isNew = (i: GriItem) => i.category === "whats-new";
for (const i of [...items.filter((i) => !isNew(i)), ...items.filter(isNew)]) {
  const key = i.supplierProductId ?? i.sourceUrl;
  if (!seen.has(key)) seen.set(key, i);
}
const unique = [...seen.values()];

await withDb(async (db) => {
  const have = await db.select().from(listings);
  const haveCats = new Set(
    (await db.select({ id: categories.id }).from(categories)).map((c) => c.id),
  );
  const gri = have.filter((l) => l.vendorId === VENDOR);
  const ids = new Set(have.map((l) => l.id));

  const newCats = new Map<string, string>();
  const inserts: (typeof listings.$inferInsert)[] = [];
  const updates: { id: string; set: Partial<typeof listings.$inferInsert>; was: number }[] = [];
  const drafts: string[] = [];
  const matched = new Set<string>();

  for (const i of unique) {
    const m = CATEGORY[i.category];
    if (!m) throw new Error(`No category mapping for GRI "${i.category}" (${i.sourceUrl})`);
    let categoryId = typeof m === "string" ? m : m[0];
    if (categoryId === "tents" && /table|chair/i.test(i.name)) categoryId = "tables-chairs";
    if (typeof m !== "string" && !haveCats.has(m[0])) newCats.set(m[0], m[1]);

    const ladder = { hourPrices: i.hourPrices, dayPrice: i.perDay, extraDayPrice: i.extraDay };
    const fromGri = { ladder, specs: i.specs, accessories: i.accessories };
    const source = {
      price: i.hourPrices[0] ?? 0,
      sourceUrl: i.sourceUrl,
      supplierProductId: i.supplierProductId,
    };
    const existing =
      gri.find((l) => l.sourceUrl === i.sourceUrl) ??
      gri.find((l) => !matched.has(l.id) && norm(l.name) === norm(i.name));
    if (existing) {
      matched.add(existing.id);
      updates.push({
        id: existing.id,
        was: existing.price,
        set: {
          ...source,
          details: { ...existing.details, ...fromGri },
          // No photo yet = the old built-in placeholder shows (often the wrong product); use GRI's.
          ...(!existing.images.length && i.image ? { images: [i.image] } : {}),
        },
      });
      continue;
    }
    let id = `gri-${new URL(i.sourceUrl).pathname.split("/").filter(Boolean).at(-1)}`;
    while (ids.has(id)) id += "-2";
    ids.add(id);
    const why = draftReason(i);
    if (why) drafts.push(`${id}: ${why}`);
    inserts.push({
      ...source,
      id,
      slug: id,
      vendorId: VENDOR,
      categoryId,
      kind: "rental",
      status: why ? "draft" : "published",
      bookingMode: "request",
      name: i.name,
      description: i.description,
      unit: "event",
      images: i.image ? [i.image] : [],
      details: fromGri,
    });
  }

  const unmatched = gri.filter((l) => !matched.has(l.id));
  const priced = updates.filter((u) => u.set.price !== u.was);
  console.log(
    `GRI products in snapshot: ${items.length} (${unique.length} after removing repeats)`,
  );
  console.log(`New categories: ${[...newCats.values()].join(", ") || "none"}`);
  console.log(
    `Add: ${inserts.length} (${inserts.length - drafts.length} published, ${drafts.length} drafts)`,
  );
  for (const d of drafts) console.log(`  draft  ${d}`);
  console.log(
    `Update GRI prices/source on existing: ${updates.length} (${priced.length} price changes)`,
  );
  for (const u of priced) console.log(`  ${u.id}: $${u.was} -> $${u.set.price}`);
  console.log(
    `Existing GRI listings not found on GRI's site (left as they are): ${unmatched.length}`,
  );
  for (const l of unmatched) console.log(`  ${l.id} (${l.name})`);
  const photoed = updates.filter((u) => u.set.images);
  console.log(`Existing listings getting GRI's photo (had none): ${photoed.length}`);
  for (const u of photoed) console.log(`  ${u.id}`);
  console.log(
    `No photo on GRI (category photo shows): ${inserts.filter((l) => !l.images?.length).length}`,
  );

  if (!apply) return console.log("\nDry run: nothing written. Rerun with --apply to write.");
  await db.transaction(async (tx) => {
    const top = Math.max(
      0,
      ...(await tx.select({ s: categories.sortOrder }).from(categories)).map((c) => c.s),
    );
    let n = top;
    for (const [id, name] of newCats)
      await tx.insert(categories).values({ id, name, sortOrder: ++n }).onConflictDoNothing();
    if (inserts.length) await tx.insert(listings).values(inserts).onConflictDoNothing();
    for (const u of updates)
      await tx
        .update(listings)
        .set(u.set)
        .where(inArray(listings.id, [u.id]));
  });
  console.log("\nWritten.");
});
