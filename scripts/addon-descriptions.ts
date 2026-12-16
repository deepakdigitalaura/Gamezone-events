// Usage: bun scripts/addon-descriptions.ts   (idempotent) — fills the truck add-ons' one-line
// descriptions, which the design shows under each add-on name but the original seed left blank.
import { eq } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { listings } from "@/server/db/schema";
import { TRUCK_ADDONS } from "@/server/db/seed";

await withDb(async (db) => {
  for (const a of TRUCK_ADDONS) {
    if (!a.desc) continue;
    const r = await db
      .update(listings)
      .set({ description: a.desc })
      .where(eq(listings.id, a.id))
      .returning({ id: listings.id });
    console.log(r.length ? `set ${a.id}` : `missing ${a.id}`);
  }
});
