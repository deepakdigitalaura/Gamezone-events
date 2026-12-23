// Usage: bun scripts/iz-extras.ts           dry run: prints what would change, writes nothing
//        bun scripts/iz-extras.ts --apply   writes it (one transaction). Safe to rerun.
//
// Dec 23 2026 (user-approved): trailer add-ons become Ismail's v2.8.1 extras (seed TRUCK_ADDONS):
// 7 items at his prices, 3 h includes one of VR / Soccer Dart / Basketball, Yard Games $99 and
// Complete $348 bundles. Add-ons not on his list go to DRAFT (hidden), never deleted, so past
// bookings keep their lines. Accepted bookings keep their snapshot prices (booking_items).
import { and, eq, notInArray } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { listingComponents, listings, resources } from "@/server/db/schema";
import { ADDON_RESOURCES, TRUCK_ADDONS, TRUCK_SETTINGS } from "@/server/db/seed";
import { saveAddonRules } from "@/server/truck.server";

const apply = process.argv.includes("--apply");
const ids = TRUCK_ADDONS.map((a) => a.id);

await withDb((db) =>
  db.transaction(async (tx) => {
    for (const r of ADDON_RESOURCES) {
      const [cur] = await tx.select().from(resources).where(eq(resources.id, r.id));
      if (!cur) console.log(`  resource ${r.id}: NEW (qty ${r.quantity})`);
      else if (cur.quantity !== r.quantity)
        console.log(`  resource ${r.id}: qty ${cur.quantity} -> ${r.quantity}`);
      if (apply)
        await tx
          .insert(resources)
          .values({ ...r, vendorId: "gze" })
          .onConflictDoUpdate({
            target: resources.id,
            set: { quantity: r.quantity, name: r.name },
          });
    }

    for (const a of TRUCK_ADDONS) {
      const [cur] = await tx.select().from(listings).where(eq(listings.id, a.id));
      const set = {
        name: a.name,
        description: a.desc,
        price: a.price,
        status: "published" as const,
      };
      if (!cur) console.log(`  ${a.id}: NEW ${a.name} $${a.price}`);
      else
        for (const [k, v] of Object.entries(set))
          if (cur[k as keyof typeof set] !== v)
            console.log(`  ${a.id}.${k}: ${cur[k as keyof typeof set]} -> ${v}`);
      if (!apply) continue;
      // The wizard shows details.blurb first, so keep it equal to his description.
      const details = {
        ...(cur?.details ?? {}),
        blurb: a.desc,
        ...(a.extraMinutes ? { extraMinutes: a.extraMinutes } : {}),
      };
      if (cur)
        await tx
          .update(listings)
          .set({ ...set, details })
          .where(eq(listings.id, a.id));
      else
        await tx.insert(listings).values({
          ...set,
          id: a.id,
          slug: a.id,
          vendorId: "gze",
          categoryId: "truck-addons",
          kind: "service",
          bookingMode: "instant",
          unit: "item",
          minNoticeHours: 24,
          details,
        });
      if (a.resource)
        await tx
          .insert(listingComponents)
          .values({ listingId: a.id, resourceId: a.resource })
          .onConflictDoNothing();
    }

    const old = await tx
      .select({ id: listings.id, name: listings.name })
      .from(listings)
      .where(
        and(
          eq(listings.categoryId, "truck-addons"),
          eq(listings.status, "published"),
          notInArray(listings.id, ids),
        ),
      );
    for (const o of old) console.log(`  ${o.id} (${o.name}): published -> draft`);
    if (!apply) return;
    for (const o of old)
      await tx.update(listings).set({ status: "draft" }).where(eq(listings.id, o.id));
    await saveAddonRules(tx as never, TRUCK_SETTINGS.addons);
  }),
);
console.log("add-on rules ->", JSON.stringify(TRUCK_SETTINGS.addons));
console.log(apply ? "applied" : "(dry run)");
