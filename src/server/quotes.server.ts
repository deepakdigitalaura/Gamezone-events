// Server-only: versioned quotes for leads (gap #3). A version is a snapshot; staff never edit
// one, they send a new version. The customer accepts the latest via its own link, and a
// booking tied to a quoted lead gets no payment link until that acceptance.
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { leads, quotes } from "./db/schema";
import { checkoutOptions, round } from "./booking.server";
import { hash, newToken } from "./links.server";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

type Db = PgDatabase<PgQueryResultHKT>;

export const quoteInput = z.object({
  leadId: z.string().uuid(),
  lines: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        qty: z.number().int().positive().max(999),
        price: z.number().nonnegative().max(100_000),
      }),
    )
    .min(1)
    .max(50),
  note: z.string().trim().max(2000).optional(),
});

/** Sends a new version; the open one (if any) is superseded. Returns the raw link token. */
export async function createQuote(
  db: Db,
  raw: z.input<typeof quoteInput>,
  opts: { staffId?: string } = {},
) {
  const input = quoteInput.parse(raw);
  const { taxRate } = await checkoutOptions(db);
  const subtotal = round(input.lines.reduce((s, l) => s + l.qty * l.price, 0));
  const tax = round(subtotal * taxRate);
  const token = newToken();
  const tokenHash = await hash(token);
  const version = await db.transaction(async (tx) => {
    // Lock the lead so two staff sending at once get v2 and v3, not two v2s.
    const [lead] = await tx.select().from(leads).where(eq(leads.id, input.leadId)).for("update");
    if (!lead) throw new Error("That lead no longer exists.");
    const prev = await tx
      .select({ version: quotes.version, status: quotes.status })
      .from(quotes)
      .where(eq(quotes.leadId, input.leadId))
      .orderBy(desc(quotes.version));
    if (prev.some((q) => q.status === "accepted"))
      throw new Error("The customer already accepted a quote for this lead.");
    await tx
      .update(quotes)
      .set({ status: "superseded" })
      .where(and(eq(quotes.leadId, input.leadId), eq(quotes.status, "sent")));
    const v = (prev[0]?.version ?? 0) + 1;
    await tx.insert(quotes).values({
      leadId: input.leadId,
      version: v,
      lines: input.lines,
      subtotal,
      tax,
      total: round(subtotal + tax),
      note: input.note || null,
      tokenHash,
      createdBy: opts.staffId ?? null,
    });
    if (lead.stage === "new" || lead.stage === "contacted")
      await tx
        .update(leads)
        .set({ stage: "quoted", updatedAt: new Date() })
        .where(eq(leads.id, lead.id));
    return v;
  });
  return { token, version };
}

async function byToken(db: Db, token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [q] = await db
    .select()
    .from(quotes)
    .where(eq(quotes.tokenHash, await hash(token)));
  return q ?? null;
}

/** What the customer sees: an explicit projection, no staff fields. */
export async function quoteView(db: Db, token: string) {
  const q = await byToken(db, token);
  if (!q) return null;
  const [lead] = await db.select({ name: leads.name }).from(leads).where(eq(leads.id, q.leadId));
  return {
    ref: `Q-${q.leadId.slice(0, 8).toUpperCase()}-v${q.version}`,
    name: lead?.name ?? "",
    version: q.version,
    status: q.status,
    lines: q.lines,
    subtotal: q.subtotal,
    tax: q.tax,
    total: q.total,
    note: q.note,
    createdAt: q.createdAt,
    acceptedAt: q.acceptedAt,
  };
}

/** Only an open (latest, unaccepted) version can be accepted. */
export async function acceptQuote(db: Db, token: string, now = new Date()) {
  const q = await byToken(db, token);
  if (!q) throw new Error("This quote link isn't valid.");
  const [row] = await db
    .update(quotes)
    .set({ status: "accepted", acceptedAt: now })
    .where(and(eq(quotes.id, q.id), eq(quotes.status, "sent")))
    .returning({ id: quotes.id });
  if (!row)
    throw new Error(
      q.status === "accepted"
        ? "You already accepted this quote."
        : "This quote was replaced by a newer version. Please use the latest link we sent.",
    );
}

/** Staff list: every version per lead, newest first. */
export async function quotesForLeads(db: Db, leadIds: string[]) {
  if (!leadIds.length) return [];
  return db
    .select({
      id: quotes.id,
      leadId: quotes.leadId,
      version: quotes.version,
      status: quotes.status,
      total: quotes.total,
      lines: quotes.lines,
      createdAt: quotes.createdAt,
      acceptedAt: quotes.acceptedAt,
    })
    .from(quotes)
    .where(inArray(quotes.leadId, leadIds))
    .orderBy(desc(quotes.version));
}

/** Why a booking can't get a payment link yet, or null. Only quoted leads are gated. */
export async function quoteBlocksPayment(db: Db, bookingId: string) {
  const rows = await db
    .select({ status: quotes.status })
    .from(quotes)
    .innerJoin(leads, eq(leads.id, quotes.leadId))
    .where(eq(leads.bookingId, bookingId));
  if (!rows.length || rows.some((r) => r.status === "accepted")) return null;
  return "The customer hasn't accepted the latest quote yet.";
}
