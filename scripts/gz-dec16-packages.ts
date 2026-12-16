// Usage: bun scripts/gz-dec16-packages.ts           dry run: prints what would change
//        bun scripts/gz-dec16-packages.ts --apply   writes it. Safe to rerun.
// Dec 16 2026 (owner rules, user-approved): the old cart packages still sold at $595/$845/$1,095.
// Quick Party (2 h) -> $575, Party Pro (3 h) -> $699, Ultimate Play (4 h) retired (unavailable);
// the extra gaming hour add-on -> $175. Bookings already taken keep their snapshotted prices.
import { neon } from "@neondatabase/serverless";

const apply = process.argv.includes("--apply");
const q = neon(process.env.DATABASE_URL!);
const ids = ["quick-party", "party-pro", "ultimate-play", "addon-players"];

for (const r of await q`select id, name, price, status, description from listings where id = any(${ids}) order by id`)
  console.log(`${r.id}: $${r.price} ${r.status} | ${r.description}`);
console.log(
  "-> quick-party $575 'Recommended for birthday parties'; party-pro $699 'More time for your group';",
);
console.log("   ultimate-play unavailable; addon-players $175");

if (!apply) {
  console.log("\nDry run. Rerun with --apply to write it.");
} else {
  await q.transaction([
    q`update listings set price = 575, description = 'Recommended for birthday parties' where id = 'quick-party'`,
    q`update listings set price = 699, description = 'More time for your group' where id = 'party-pro'`,
    q`update listings set status = 'unavailable' where id = 'ultimate-play'`,
    q`update listings set price = 175 where id = 'addon-players'`,
  ]);
  for (const r of await q`select id, price, status from listings where id = any(${ids}) order by id`)
    console.log(`now ${r.id}: $${r.price} ${r.status}`);
}
