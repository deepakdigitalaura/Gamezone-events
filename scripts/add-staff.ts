// Usage: STAFF_PASSWORD='...' bun run staff:add someone@example.com "Their Name" [admin|super_admin]
// Creates the staff login, or resets its password and role if it exists. No public sign-up exists.
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { accounts, users } from "@/server/db/schema";

const [email, name, role = "admin"] = process.argv.slice(2);
const password = process.env["STAFF_PASSWORD"];
if (
  !email ||
  !name ||
  !password ||
  password.length < 12 ||
  !["admin", "super_admin"].includes(role)
) {
  console.error(
    'Usage: STAFF_PASSWORD=<12+ chars> bun run staff:add <email> "<name>" [admin|super_admin]',
  );
  process.exit(1);
}

await withDb((db) =>
  db.transaction(async (tx) => {
    const hash = await hashPassword(password);
    const [user] = await tx
      .insert(users)
      .values({
        id: crypto.randomUUID(),
        email: email.toLowerCase(),
        name,
        role: role as "admin",
        emailVerified: true,
      })
      .onConflictDoUpdate({ target: users.email, set: { name, role: role as "admin" } })
      .returning();
    const cred = and(eq(accounts.userId, user!.id), eq(accounts.providerId, "credential"));
    const updated = await tx
      .update(accounts)
      .set({ password: hash, updatedAt: new Date() })
      .where(cred)
      .returning();
    if (!updated.length)
      await tx.insert(accounts).values({
        id: crypto.randomUUID(),
        userId: user!.id,
        accountId: user!.id,
        providerId: "credential",
        password: hash,
      });
    console.log(`Staff login ready: ${user!.email} (${role})`);
  }),
);
