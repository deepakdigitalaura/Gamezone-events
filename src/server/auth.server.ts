// Server-only: sign-in (Better Auth, self-hosted on our Neon tables).
// Built per request because the DB pool is per request on Workers. Staff use a password and
// have no public sign-up (`bun run staff:add`); customers sign in with an emailed code.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { withDb } from "./db/client.server";
import { accounts, sessions, users, verifications } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;

export const STAFF_ROLES = ["admin", "super_admin"] as const;

/**
 * Customer code sign-in works only where a code can reach the customer. No email sender is
 * wired yet, so it's dev-only (codes print to the server console).
 * ponytail: swap the console for the real sender (Resend/HighLevel) and drop the dev check.
 */
export const customerSignInOpen = () => process.env["NODE_ENV"] !== "production";

export class NotStaff extends Error {
  constructor() {
    super("Staff sign-in required");
  }
}

export class NotVendor extends Error {
  constructor() {
    super("Vendor sign-in required");
  }
}

export function makeAuth(db: Db) {
  const secret = process.env["BETTER_AUTH_SECRET"];
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return betterAuth({
    secret,
    baseURL: process.env["BETTER_AUTH_URL"],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    emailAndPassword: { enabled: true, disableSignUp: true },
    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "customer", input: false },
        vendorId: { type: "string", required: false, input: false },
      },
    },
    // Closed endpoints answer 404 instead of a "success" that sends nothing.
    disabledPaths: customerSignInOpen()
      ? []
      : ["/email-otp/send-verification-otp", "/sign-in/email-otp"],
    telemetry: { enabled: false },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        async sendVerificationOTP({ email, otp }) {
          if (!customerSignInOpen()) throw new Error("Email sign-in isn't connected yet");
          console.info(`[sign-in code] ${email}: ${otp}`);
        },
      }),
      tanstackStartCookies(),
    ],
  });
}

/** The signed-in admin behind `headers`; throws NotStaff for anyone else. */
export async function staffOf(db: Db, headers: Headers) {
  const s = await makeAuth(db).api.getSession({ headers });
  if (!s || !(STAFF_ROLES as readonly string[]).includes(s.user.role ?? "")) throw new NotStaff();
  return { id: s.user.id, email: s.user.email };
}

/** Runs `fn` only for a signed-in admin; throws NotStaff otherwise. */
export function asStaff<T>(
  headers: Headers,
  fn: (db: Db, staff: { id: string; email: string }) => Promise<T>,
) {
  return withDb(async (db) => fn(db, await staffOf(db, headers)));
}

/** The signed-in vendor behind `headers`, with their vendorId; throws NotVendor otherwise. */
export async function vendorOf(db: Db, headers: Headers) {
  const s = await makeAuth(db).api.getSession({ headers });
  if (!s || s.user.role !== "vendor" || !s.user.vendorId) throw new NotVendor();
  return { id: s.user.id, vendorId: s.user.vendorId as string };
}

/** Runs `fn` only for a signed-in vendor, scoped to their own vendorId. */
export function asVendor<T>(
  headers: Headers,
  fn: (db: Db, vendor: { id: string; vendorId: string }) => Promise<T>,
) {
  return withDb(async (db) => fn(db, await vendorOf(db, headers)));
}
