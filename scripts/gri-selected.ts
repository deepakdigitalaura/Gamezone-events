// Usage: bun scripts/gri-selected.ts           dry run: prints what would change, writes nothing
//        bun scripts/gri-selected.ts --apply   writes it (one transaction). Safe to rerun.
// The client's launch catalogue is material/selected_inventory.json (26 Steve-selected GRI items)
// plus our own gaming trucks — not the full GRI site. Those stay published (auto-confirm);
// every other listing is DELETED — including products added in /admin, so check the dry run. A listing a booking or store order still
// points at can't be deleted (that would break the order record), so it goes to draft instead.
// Prices on the 26 come from the client's file (raw_price_blocks), not our website scrape.
import { readFileSync } from "node:fs";
import { inArray } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { bookingItems, listingComponents, listings, storeOrderItems } from "@/server/db/schema";

type Selected = {
  source_url: string;
  title: string;
  supplier_item_ids: string | string[] | null;
  raw_price_blocks: string[] | null;
};
type Ladder = { hourPrices: number[]; dayPrice: number | null; extraDayPrice: number | null };

/** "$1,125.00per hour", "$375.00for 2 hours"... -> the same ladder shape the scraper writes.
 *  Only hours 1..16, per day and per additional day are used; GRI's "per item"/"per sq foot"
 *  /week/month rows are its hidden templates and are ignored. */
export function clientLadder(blocks: string[]): Ladder {
  const at = new Map<string, number>();
  for (const b of blocks) {
    const m = b.match(/^\$([\d,]+(?:\.\d+)?)\s*(.+)$/);
    if (m && !at.has(m[2]!.trim())) at.set(m[2]!.trim(), Number(m[1]!.replace(/,/g, "")));
  }
  const hours = Array.from({ length: 16 }, (_, i) =>
    at.get(i === 0 ? "per hour" : `for ${i + 1} hours`),
  );
  return {
    hourPrices: hours.every((p) => p !== undefined) ? (hours as number[]) : [],
    dayPrice: at.get("per day") ?? null,
    extraDayPrice: at.get("per additional day") ?? null,
  };
}

/** Our gaming trucks, their time packages and the truck-checkout add-ons. */
const OWN = [
  "game-zone-truck-1",
  "game-zone-truck-2",
  "truck-pkg-1-5h",
  "truck-pkg-2h",
  "truck-pkg-3h",
  "truck-pkg-4h",
  "addon-players",
  "addon-vr",
  "addon-vr-extra",
  "addon-soccer-dart",
  "addon-basketball",
  "addon-driveway",
];

const apply = process.argv.includes("--apply");
const sel: Selected[] = JSON.parse(readFileSync("material/selected_inventory.json", "utf8"));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const path = (u: string | null) => (u ? new URL(u).pathname.replace(/\/+$/, "") : "");

await withDb(async (db) => {
  const all = await db.select().from(listings);
  // GRI items now belong to Game Zone's vendor (scripts/own-products.ts), so match the source too.
  const gri = all.filter(
    (l) => l.vendorId === "gri" || !!l.sourceUrl?.includes("grandriverinflatables.com"),
  );
  const keep = new Set(OWN.filter((id) => all.some((l) => l.id === id)));
  const missing: string[] = [];
  const reprice: { id: string; name: string; was: number; ladder: Ladder }[] = [];
  for (const s of sel) {
    const ids = [s.supplier_item_ids ?? []]
      .flat()
      .join(",")
      .split(/[,\s]+/)
      .filter(Boolean);
    const hit =
      gri.find((l) => l.supplierProductId && ids.includes(l.supplierProductId)) ??
      gri.find((l) => path(l.sourceUrl) === path(s.source_url)) ??
      gri.find((l) => norm(l.name) === norm(s.title));
    if (!hit) {
      missing.push(`${s.title} (${s.source_url})`);
      continue;
    }
    keep.add(hit.id);
    const ladder = clientLadder(s.raw_price_blocks ?? []);
    const now = (hit.details as { ladder?: Ladder }).ladder;
    // Field by field: Postgres jsonb reorders keys, so whole-object JSON never matches.
    const same =
      now &&
      now.dayPrice === ladder.dayPrice &&
      now.extraDayPrice === ladder.extraDayPrice &&
      now.hourPrices.join() === ladder.hourPrices.join();
    if (ladder.hourPrices.length && !same)
      reprice.push({ id: hit.id, name: hit.name, was: hit.price, ladder });
  }
  const used = new Set([
    ...(await db.select({ id: bookingItems.listingId }).from(bookingItems)).map((r) => r.id),
    ...(await db.select({ id: storeOrderItems.listingId }).from(storeOrderItems)).map((r) => r.id),
  ]);
  const publish = gri.filter(
    (l) => keep.has(l.id) && (l.status !== "published" || l.bookingMode !== "instant"),
  );
  const drop = all.filter((l) => !keep.has(l.id));
  const del = drop.filter((l) => !used.has(l.id)).map((l) => l.id);
  const draft = drop.filter((l) => used.has(l.id) && l.status !== "draft").map((l) => l.id);

  console.log(`Selected in material: ${sel.length}, found in DB: ${keep.size - OWN.length}`);
  for (const m of missing) console.log(`  NOT IN DB  ${m}`);
  console.log(`Keep: ${keep.size} (${OWN.length} gaming-truck rows + material items)`);
  console.log(`To publish (auto-confirm): ${publish.length}`);
  for (const l of publish) console.log(`  ${l.id} [${l.status}/${l.bookingMode}]`);
  console.log(`To delete: ${del.length}`);
  for (const l of drop.filter((l) => l.vendorId !== "gri" && !used.has(l.id)))
    console.log(`  ${l.id} (${l.name})`);
  const blocked = drop.filter((l) => used.has(l.id));
  console.log(`Kept as draft (an order/booking points at it): ${blocked.length}`);
  for (const l of blocked) console.log(`  ${l.id} (${l.name})`);
  console.log(`Client prices to apply: ${reprice.length}`);
  for (const r of reprice)
    console.log(
      `  ${r.name}: 1h $${r.was} -> $${r.ladder.hourPrices[0]}, day $${r.ladder.dayPrice}, +day $${r.ladder.extraDayPrice}`,
    );

  if (!apply) return console.log("\nDry run: nothing written. Rerun with --apply to write.");
  await db.transaction(async (tx) => {
    if (publish.length)
      await tx
        .update(listings)
        .set({ status: "published", bookingMode: "instant" })
        .where(
          inArray(
            listings.id,
            publish.map((l) => l.id),
          ),
        );
    if (draft.length)
      await tx.update(listings).set({ status: "draft" }).where(inArray(listings.id, draft));
    for (const r of reprice) {
      const [row] = await tx
        .select()
        .from(listings)
        .where(inArray(listings.id, [r.id]));
      await tx
        .update(listings)
        .set({ price: r.ladder.hourPrices[0]!, details: { ...row!.details, ladder: r.ladder } })
        .where(inArray(listings.id, [r.id]));
    }
    if (del.length) {
      await tx.delete(listingComponents).where(inArray(listingComponents.listingId, del));
      await tx.delete(listings).where(inArray(listings.id, del));
    }
  });
  console.log("\nWritten.");
});
