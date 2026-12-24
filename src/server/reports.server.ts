// Server-only: staff reports. Leads by where they came from x pipeline stage, and money
// actually taken (payments minus refunds) per Toronto month.
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { leads, payments, refunds } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;

const FORMS = ["group quote", "contact message", "availability check", "rental inquiry"];

/** One row per source; `stages` counts leads in each pipeline stage. */
export async function leadPipeline(db: Db) {
  const rows = await db
    .select({
      source: sql<string>`case when ${leads.legacyId} is not null then 'old website'
        when ${leads.step} in (${sql.join(
          FORMS.map((f) => sql`${f}`),
          sql`, `,
        )}) then ${leads.step} else 'trailer checkout' end`,
      stage: leads.stage,
      count: sql<number>`count(*)`,
    })
    .from(leads)
    .groupBy(sql`1, 2`);
  const by = new Map<string, { source: string; total: number; stages: Record<string, number> }>();
  for (const r of rows) {
    const row = by.get(r.source) ?? { source: r.source, total: 0, stages: {} };
    row.stages[r.stage] = Number(r.count);
    row.total += Number(r.count);
    by.set(r.source, row);
  }
  return [...by.values()].sort((a, b) => b.total - a.total);
}

/** Last `months` Toronto months, newest first: taken, refunded, net. Empty months included. */
export async function revenueByMonth(db: Db, months = 12, now = new Date()) {
  const month = (col: unknown) =>
    sql<string>`to_char(${col} at time zone 'America/Toronto', 'YYYY-MM')`;
  const [taken, back] = await Promise.all([
    db
      .select({ m: month(payments.createdAt), sum: sql<number>`sum(${payments.amount})` })
      .from(payments)
      .groupBy(sql`1`),
    db
      .select({ m: month(refunds.createdAt), sum: sql<number>`sum(${refunds.amount})` })
      .from(refunds)
      .groupBy(sql`1`),
  ]);
  const get = (xs: { m: string; sum: number }[], m: string) =>
    Number(xs.find((x) => x.m === m)?.sum ?? 0);
  const [y, mo] = now
    .toLocaleDateString("en-CA", { timeZone: "America/Toronto" })
    .split("-")
    .map(Number);
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y!, mo! - 1 - i, 1));
    const m = d.toISOString().slice(0, 7);
    const paid = get(taken, m);
    const refunded = get(back, m);
    return { month: m, paid, refunded, net: Math.round((paid - refunded) * 100) / 100 };
  });
}
