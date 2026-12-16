// Usage: bun run db:seed   (needs DATABASE_URL; run db:migrate first). Safe to rerun.
import { withDb } from "@/server/db/client.server";
import { seed } from "@/server/db/seed";

const r = await withDb(seed);
console.log(
  `Seeded (existing rows kept): ${r.listingRows.length} listings, ${r.resourceRows.length} resources`,
);
