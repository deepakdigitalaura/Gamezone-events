// Usage: bun scripts/gz-budget-slots.ts           dry run: prints what would change, writes nothing
//        bun scripts/gz-budget-slots.ts --apply   writes it. Safe to rerun.
// Turns on the quiet-time credit with a sensible default: $25 off any start before noon or from
// 7 PM, read off whatever start times are configured (fixed list or opening-hours grid). Staff
// can change both the amount and which times in Admin -> Trailer checkout -> Start times.
// Bookings already taken keep their snapshotted totals.
import { truckSettings } from "@/server/booking.server";
import { withDb } from "@/server/db/client.server";
import { gridTimes } from "@/lib/truck-slots";
import { saveTruckSettings } from "@/server/truck.server";

const apply = process.argv.includes("--apply");
const CREDIT = 25;
/** Quiet = the morning and late-evening ends of the day; the afternoon block is prime time. */
const quiet = (t: string) => t < "12:00" || t >= "19:00";

await withDb(async (db) => {
  const s = await truckSettings(db);
  // In grid mode the offered times depend on package length; take the widest grid (0 min).
  // gridTimes with 0 min runs up to closing itself, so drop the "24:00" end marker.
  const all = (s.hours ? gridTimes(s.hours, 0) : s.startSlots).filter((t) => t < "24:00");
  const budgetSlots = all.filter(quiet);
  console.log("start times:", all.join(", "));
  console.log(
    "quiet-time credit:",
    `$${s.budgetCredit ?? 0} on [${(s.budgetSlots ?? []).join(", ")}]`,
    "->",
    `$${CREDIT} on [${budgetSlots.join(", ")}]`,
  );
  if (!budgetSlots.length) return console.log("No quiet start times to credit; nothing to do.");
  if (!apply) return console.log("\nDry run. Rerun with --apply to write it.");
  await saveTruckSettings(db, {
    ...s,
    extraSlots: s.extraSlots,
    packageSlots: s.packageSlots ?? {},
    budgetSlots,
    budgetCredit: CREDIT,
  });
  const after = await truckSettings(db);
  console.log("saved:", `$${after.budgetCredit}`, "on", after.budgetSlots?.join(", "));
});
