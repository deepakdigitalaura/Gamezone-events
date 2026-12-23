// Usage: bun scripts/iz-rentals.ts           dry run: prints what would change, writes nothing
//        bun scripts/iz-rentals.ts --apply   writes it (one transaction). Safe to rerun.
//
// Dec 23 2026 (user-approved): the launch rental catalogue is the 40 client-provided Grand River
// items in Ismail's v2.8.1 site (src/data/iz-rentals.json), replacing the 26 from
// scripts/gri-selected.ts. Each is published, quote-only, with his photo, use-case line and
// category; categories take his names and order. Imported (gri-) rentals not on the list go to
// DRAFT (hidden), never deleted. Our own supply (trailers, packages, add-ons, store) is untouched.
// Existing rows keep their id, price ladder and details; only new rows take his reference price.
import { eq, inArray } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { categories, listings } from "@/server/db/schema";
import iz from "@/data/iz-rentals.json";

const apply = process.argv.includes("--apply");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** His name → our existing row, where the spelling differs. */
const ALIAS: Record<string, string> = {
  "9 Hole Mini Golf": "gri-9-hole-mini-golf",
  "Pink Princess Castle Jump and Slide": "gri-pink-princess-combo",
  "Clown Toddler Bouncer": "gri-clown-toddler-bouncer-2",
  "Screamer Slide (20 ft Dual Lane)": "gri-20-dual-lane-screamer-slide",
  "Guess Who? (Giant)": "gri-guess-who",
  "Half Court Press Basketball": "gri-half-court-basketball",
  "Dual Lane Axe Throwing Inflatable": "gri-dual-lane-axe-throwing-inflatable",
  "Paddle Boats and Lagoon": "gri-paddle-boats-and-lagoon",
  "Adrenaline Rush Obstacle Course": "gri-adrenaline-rush",
  "Camo Obstacle Course (40 ft)": "gri-camo-obstacle-course",
};

/** His 8 categories (his order) → our category ids. */
const CATS: [string, string][] = [
  ["Signature Attractions", "specialty"],
  ["Obstacle Courses", "obstacle-courses"],
  ["Interactive Games", "interactives"],
  ["Bouncers & Slides", "inflatables"],
  ["Toddler Bouncers", "toddler-bouncers"],
  ["Yard & Carnival Games", "yard-games"],
  ["Fun Food", "concessions"],
  ["Water Fun", "water-fun"],
];
const catId = new Map(CATS);

await withDb(async (db) => {
  const all = await db.select().from(listings);
  const cats = await db.select().from(categories);
  const vendorId = all.find((l) => l.id === "gri-mechanical-bull")?.vendorId;
  if (!vendorId) throw new Error("gri-mechanical-bull missing: can't tell which vendor owns imports");

  const updates: { id: string; set: Partial<typeof listings.$inferInsert> }[] = [];
  const inserts: (typeof listings.$inferInsert)[] = [];
  const keep = new Set<string>();
  for (const r of iz) {
    const hit =
      all.find((l) => l.id === ALIAS[r.name]) ??
      all.find((l) => l.id.startsWith("gri-") && norm(l.name) === norm(r.name));
    const fields = {
      name: r.name,
      description: r.summary,
      categoryId: catId.get(r.cat)!,
      images: [r.image],
      status: "published" as const,
      bookingMode: "quote" as const,
    };
    if (hit) {
      keep.add(hit.id);
      updates.push({ id: hit.id, set: fields });
    } else {
      const id = `gri-${slugify(r.name)}`;
      keep.add(id);
      inserts.push({ id, slug: id, vendorId, kind: "rental", price: String(r.price), unit: "event", ...fields });
    }
  }
  const hide = all.filter((l) => l.id.startsWith("gri-") && !keep.has(l.id) && l.status !== "draft");

  console.log(`His list: ${iz.length} | matched existing: ${updates.length} | new: ${inserts.length}`);
  for (const u of updates) {
    const was = all.find((l) => l.id === u.id)!;
    console.log(`  UPDATE ${u.id}  "${was.name}" -> "${u.set.name}"  [${was.categoryId} -> ${u.set.categoryId}, ${was.status}]`);
  }
  for (const n of inserts) console.log(`  NEW    ${n.id}  "${n.name}"  [${n.categoryId}]`);
  console.log(`Hide (draft): ${hide.length}`);
  for (const l of hide) console.log(`  DRAFT  ${l.id}  "${l.name}"`);
  console.log("Categories:");
  CATS.forEach(([name, id], i) => {
    const c = cats.find((x) => x.id === id);
    console.log(`  ${c ? "RENAME" : "NEW   "} ${id}: "${c?.name ?? "-"}" -> "${name}" (order ${i + 1})`);
  });

  if (!apply) return console.log("\nDry run: nothing written. Rerun with --apply to write.");
  await db.transaction(async (tx) => {
    for (const [i, [name, id]] of CATS.entries()) {
      if (cats.some((c) => c.id === id))
        await tx.update(categories).set({ name, sortOrder: i + 1 }).where(eq(categories.id, id));
      else await tx.insert(categories).values({ id, name, sortOrder: i + 1 });
    }
    for (const u of updates) await tx.update(listings).set(u.set).where(eq(listings.id, u.id));
    if (inserts.length) await tx.insert(listings).values(inserts);
    if (hide.length)
      await tx
        .update(listings)
        .set({ status: "draft" })
        .where(
          inArray(
            listings.id,
            hide.map((l) => l.id),
          ),
        );
  });
  console.log("\nWritten.");
});
