// Usage: bun scripts/crew-link.ts                  lists bookings a crew link can be made for
//        bun scripts/crew-link.ts <bookingId>      issues a crew link for that booking (prints it once)
// Until the admin dashboard can send crew links, this is how to get one.
import { desc, gt, ne, and } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { bookings } from "@/server/db/schema";
import { CREW_LINK_DAYS_AFTER, issueLink } from "@/server/links.server";

const bookingId = process.argv[2];
const site = process.env.SITE_URL ?? "https://gamezone-events-phi.vercel.app";

await withDb(async (db) => {
  if (!bookingId) {
    const since = new Date(Date.now() - CREW_LINK_DAYS_AFTER * 86_400_000);
    const rows = await db
      .select({
        id: bookings.id,
        status: bookings.status,
        start: bookings.eventStart,
        address: bookings.address,
      })
      .from(bookings)
      .where(and(ne(bookings.status, "cancelled"), gt(bookings.eventEnd, since)))
      .orderBy(desc(bookings.createdAt))
      .limit(15);
    for (const r of rows)
      console.log(`${r.id}  ${r.status.padEnd(10)}  ${r.start.toISOString()}  ${r.address}`);
    return console.log(rows.length ? "Rerun with a booking id to issue a link." : "None found.");
  }
  const token = await issueLink(db, { bookingId }, "crew");
  console.log(`${site}/crew/${token}`);
});
