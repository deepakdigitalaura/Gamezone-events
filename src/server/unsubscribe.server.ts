// Signed unsubscribe links (Ismail v2.8.1 /unsubscribe). The key is an HMAC of the email,
// so a link can only unsubscribe the address it was sent to.
import { createHmac, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { unsubscribes } from "./db/schema";

type Tx = PgDatabase<PgQueryResultHKT>;

/** Message kinds an unsubscribe stops. Everything else is a service message. */
export const MARKETING_KINDS = ["quote_followup"];

export function unsubKey(email: string, secret = process.env["BETTER_AUTH_SECRET"]) {
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret)
    .update("unsub:" + email.toLowerCase())
    .digest("base64url");
}

export const unsubLink = (site: string, email: string) =>
  `${site}/unsubscribe?e=${encodeURIComponent(email)}&k=${unsubKey(email)}`;

export function validUnsub(email: string, key: string, secret?: string) {
  const a = Buffer.from(unsubKey(email, secret));
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function unsubscribe(db: Tx, email: string) {
  await db.insert(unsubscribes).values({ email: email.toLowerCase() }).onConflictDoNothing();
}

export async function isUnsubscribed(db: Tx, email: string) {
  const r = await db
    .select()
    .from(unsubscribes)
    .where(eq(unsubscribes.email, sql`lower(${email})`));
  return r.length > 0;
}
