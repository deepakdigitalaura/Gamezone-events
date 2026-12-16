// Usage: bun scripts/gz-deposit-50.ts           dry run: prints what would change, writes nothing
//        bun scripts/gz-deposit-50.ts --apply   writes it. Safe to rerun.
// Dec 15 2026 made the trailer deposit a 0–1 fraction, but rows saved before that still hold the
// old fixed $150, which now reads as 15000%. Sets it to the client's 50%. Bookings already taken
// keep their snapshotted totals.
import { truckSettings } from "@/server/booking.server";
import { withDb } from "@/server/db/client.server";
import { saveTruckSettings } from "@/server/truck.server";

const apply = process.argv.includes("--apply");
const DEPOSIT = 0.5;

await withDb(async (db) => {
  const s = await truckSettings(db);
  console.log("deposit:", s.deposit, "->", DEPOSIT);
  if (s.deposit === DEPOSIT) return console.log("Already set; nothing to do.");
  if (!apply) return console.log("\nDry run. Rerun with --apply to write it.");
  await saveTruckSettings(db, {
    ...s,
    extraSlots: s.extraSlots,
    packageSlots: s.packageSlots ?? {},
    deposit: DEPOSIT,
  });
  console.log("saved:", (await truckSettings(db)).deposit);
});
