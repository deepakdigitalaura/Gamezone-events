// Server-only outbox (§13). Business code calls enqueue/cancelMessages inside its own
// transaction, so a message exists exactly when the change it describes was committed.
// dispatchDue() hands due messages to the one chosen sender (email or HighLevel, not wired yet).
import { and, desc, eq, inArray, isNotNull, lte } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { customers, messages } from "./db/schema";
import { MARKETING_KINDS, isUnsubscribed } from "./unsubscribe.server";

// Placeholders until the client confirms timings (docs/client-checklist.html).
export const APPROVAL_REMINDER_HOURS = 4;
export const APPROVAL_ESCALATE_HOURS = 20;
export const QUOTE_FOLLOWUP_HOURS = 48;
export const MAX_ATTEMPTS = 5;
const HOUR = 3_600_000;

// A transaction is a PgDatabase too, so these take either.
type Tx = PgDatabase<PgQueryResultHKT>;
type Message = typeof messages.$inferSelect;
type Ref = { bookingId: string } | { storeOrderId: string } | { leadId: string };

export const hoursFrom = (now: Date, h: number) => new Date(now.getTime() + h * HOUR);

export async function customerEmail(tx: Tx, customerId: string) {
  const [c] = await tx.select().from(customers).where(eq(customers.id, customerId));
  return c!.email;
}

/** Records a message once; the same dedupeKey again is a no-op. Default key: kind + ref. */
export async function enqueue(
  tx: Tx,
  m: Ref & {
    kind: string;
    to: string;
    sendAt: Date;
    payload?: Record<string, unknown>;
    eventOffsetMinutes?: number;
    dedupeKey?: string;
  },
) {
  const ref = "bookingId" in m ? m.bookingId : "storeOrderId" in m ? m.storeOrderId : m.leadId;
  await tx
    .insert(messages)
    .values({ ...m, dedupeKey: m.dedupeKey ?? `${m.kind}:${ref}` })
    .onConflictDoNothing({ target: messages.dedupeKey });
}

const refWhere = (ref: Ref | { bookingIds: string[] } | { storeOrderIds: string[] }) =>
  "bookingId" in ref
    ? eq(messages.bookingId, ref.bookingId)
    : "storeOrderId" in ref
      ? eq(messages.storeOrderId, ref.storeOrderId)
      : "leadId" in ref
        ? eq(messages.leadId, ref.leadId)
        : "bookingIds" in ref
          ? inArray(messages.bookingId, ref.bookingIds)
          : inArray(messages.storeOrderId, ref.storeOrderIds);

/** Stops not-yet-sent messages (all, or only `kinds`) — after cancellation, a reply, etc. */
export async function cancelMessages(
  tx: Tx,
  ref: Ref | { bookingIds: string[] } | { storeOrderIds: string[] },
  kinds?: string[],
) {
  await tx
    .update(messages)
    .set({ status: "cancelled" })
    .where(
      and(
        refWhere(ref),
        eq(messages.status, "scheduled"),
        kinds ? inArray(messages.kind, kinds) : undefined,
      ),
    );
}

/** Rescheduling: event reminders follow the new start instead of firing on the old date. */
export async function moveEventMessages(tx: Tx, bookingId: string, newStart: Date) {
  const rows = await tx
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.bookingId, bookingId),
        eq(messages.status, "scheduled"),
        isNotNull(messages.eventOffsetMinutes),
      ),
    );
  for (const r of rows)
    await tx
      .update(messages)
      .set({ sendAt: new Date(newStart.getTime() + r.eventOffsetMinutes! * 60_000) })
      .where(eq(messages.id, r.id));
}

/** Messages that gave up after MAX_ATTEMPTS, newest first, for the staff alert list. */
export const failedMessages = (db: Tx) =>
  db.select().from(messages).where(eq(messages.status, "failed")).orderBy(desc(messages.sendAt));

/** Staff "try again": a failed message goes back in the queue with fresh attempts. */
export async function retryMessage(db: Tx, id: string, now = new Date()) {
  const [m] = await db
    .update(messages)
    .set({ status: "scheduled", attempts: 0, sendAt: now })
    .where(and(eq(messages.id, id), eq(messages.status, "failed")))
    .returning();
  if (!m) throw new Error("That message isn't in the failed list any more");
  return m;
}

/**
 * Sends due messages one by one. A failure retries with backoff (2, 4, 8... min); after
 * MAX_ATTEMPTS it is marked failed, which the admin view must surface as an alert.
 * `send` should pass message.id to the provider as an idempotency key: if the provider
 * succeeds but our update fails, the message is retried.
 */
export async function dispatchDue(
  db: Tx,
  send: (m: Message) => Promise<void>,
  opts: { now?: Date; limit?: number } = {},
) {
  const now = opts.now ?? new Date();
  const result = { sent: 0, retrying: 0, failed: 0 };
  for (let i = 0; i < (opts.limit ?? 50); i++) {
    const done = await db.transaction(async (tx) => {
      // ponytail: holds the row lock during the provider call; fine at this volume,
      // claim-then-send if sends get slow.
      const [m] = await tx
        .select()
        .from(messages)
        .where(and(eq(messages.status, "scheduled"), lte(messages.sendAt, now)))
        .orderBy(messages.sendAt)
        .limit(1)
        .for("update", { skipLocked: true });
      if (!m) return true;
      if (MARKETING_KINDS.includes(m.kind) && (await isUnsubscribed(tx, m.to))) {
        await tx.update(messages).set({ status: "cancelled" }).where(eq(messages.id, m.id));
        return false;
      }
      try {
        await send(m);
        await tx
          .update(messages)
          .set({ status: "sent", sentAt: now, attempts: m.attempts + 1 })
          .where(eq(messages.id, m.id));
        result.sent++;
      } catch (e) {
        const attempts = m.attempts + 1;
        const failed = attempts >= MAX_ATTEMPTS;
        await tx
          .update(messages)
          .set({
            attempts,
            lastError: e instanceof Error ? e.message : String(e),
            status: failed ? "failed" : "scheduled",
            sendAt: new Date(now.getTime() + 2 ** attempts * 60_000),
          })
          .where(eq(messages.id, m.id));
        result[failed ? "failed" : "retrying"]++;
      }
      return false;
    });
    if (done) break;
  }
  return result;
}
