// Usage: bun scripts/gz-dec16-facts.ts           dry run: prints what would change, writes nothing
//        bun scripts/gz-dec16-facts.ts --apply   writes it. Safe to rerun.
// Dec 16 2026 owner inputs: package perks without the unverified "100+ games" and with the
// published capacity wording; the automatic $25 off-peak credit's stale keys removed from the
// settings row (the code no longer reads them). Prints the Pink Princess rows so the photo
// mismatch can be checked by eye. Uses Neon's HTTP driver (the WebSocket one can't connect from
// the dev machine). Bookings already taken are untouched.
import { neon } from "@neondatabase/serverless";
import { TRUCK_PACKAGE_PERKS, TRUCK_PACKAGES } from "@/server/db/seed";

const apply = process.argv.includes("--apply");
const q = neon(process.env.DATABASE_URL!);
const ids = TRUCK_PACKAGES.filter((p) => !p.adminOnly).map((p) => p.id);

for (const r of await q`select id, details->'perks' as perks from listings where id = any(${ids})`)
  console.log(`perks ${r.id}:`, JSON.stringify(r.perks), "->", JSON.stringify(TRUCK_PACKAGE_PERKS));
const [s] =
  await q`select value ? 'budgetSlots' as a, value ? 'budgetCredit' as b, value->'budgetCredit' as credit from settings where key = 'truck'`;
console.log("stale $25 keys:", s?.a || s?.b ? `yes (credit ${s.credit})` : "none");
for (const p of await q`select id, name, status, images from listings where name ilike '%princess%'`)
  console.log("princess:", p.id, "|", p.name, "| status:", p.status, "|", JSON.stringify(p.images));

if (!apply) {
  console.log("\nDry run. Rerun with --apply to write it.");
} else {
  await q.transaction([
    q`update listings set details = details || jsonb_build_object('perks', ${JSON.stringify(TRUCK_PACKAGE_PERKS)}::jsonb) where id = any(${ids})`,
    q`update settings set value = value - 'budgetSlots' - 'budgetCredit' where key = 'truck'`,
  ]);
  console.log("Applied.");
}
