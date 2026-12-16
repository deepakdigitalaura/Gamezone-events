// Usage: VENDOR_PASSWORD='...' bun run vendor:add gri@example.com "GRI Contact" gri
// Creates a vendor login tied to an existing vendors.id, or resets its password if it exists.
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { withDb } from "@/server/db/client.server";
import { accounts, users, vendors } from "@/server/db/schema";

const [email, name, vendorId] = process.argv.slice(2);
const password = process.env["VENDOR_PASSWORD"];
if (!email || !name || !vendorId || !password || password.length < 12) {
  console.error(
    'Usage: VENDOR_PASSWORD=<12+ chars> bun run vendor:add <email> "<name>" <vendorId>',
  );
  process.exit(1);
}

await withDb((db) =>
  db.transaction(async (tx) => {
    const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, vendorId));
    if (!vendor) throw new Error(`No vendor with id "${vendorId}" — create it in /admin first.`);
    const hash = await hashPassword(password);
    const [user] = await tx
      .insert(users)
      .values({
        id: crypto.randomUUID(),
        email: email.toLowerCase(),
        name,
        role: "vendor",
        vendorId,
        emailVerified: true,
      })
      .onConflictDoUpdate({ target: users.email, set: { name, role: "vendor", vendorId } })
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
    console.log(`Vendor login ready: ${user!.email} (vendor: ${vendorId})`);
  }),
);
