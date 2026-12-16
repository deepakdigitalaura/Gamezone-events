import { sql } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
await withDb(async (db) => {
  const r = await db.execute(sql`select table_name, column_name from information_schema.columns where (table_name='bookings' and column_name='early_saving') or (table_name='coupons' and column_name in ('weekdays','excluded_dates','stacks_with_early','customer_email')) or (table_name='messages' and column_name='lead_id') order by 1,2`);
  console.log(JSON.stringify(r.rows ?? r));
});
