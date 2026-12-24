// @vitest-environment node
// Gap #3: quote versions are snapshots; only the latest can be accepted; a quoted lead's
// booking is blocked from a payment link until acceptance.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { leads } from "./db/schema";
import { acceptQuote, createQuote, quoteBlocksPayment, quoteView } from "./quotes.server";

const db = drizzle(new PGlite({ extensions: { btree_gist } }));
beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
});

describe("quotes", () => {
  it("versions, supersedes, accepts only the latest", async () => {
    const [lead] = await db
      .insert(leads)
      .values({ name: "Ann", phone: "4375551234", email: "a@example.com", city: "Toronto" })
      .returning();
    const lines = [{ name: "Bouncer", qty: 2, price: 150 }];
    const v1 = await createQuote(db, { leadId: lead!.id, lines });
    const v2 = await createQuote(db, { leadId: lead!.id, lines: [{ ...lines[0]!, price: 140 }] });
    expect([v1.version, v2.version]).toEqual([1, 2]);

    const first = await quoteView(db, v1.token);
    expect(first!.status).toBe("superseded");
    expect(first!.subtotal).toBe(300); // the v1 snapshot is unchanged by v2
    expect((await quoteView(db, v2.token))!.subtotal).toBe(280);

    await expect(acceptQuote(db, v1.token)).rejects.toThrow(/newer version/);
    await acceptQuote(db, v2.token);
    await expect(acceptQuote(db, v2.token)).rejects.toThrow(/already accepted/);
    await expect(createQuote(db, { leadId: lead!.id, lines })).rejects.toThrow(/accepted/);

    const [row] = await db.select().from(leads).where(eq(leads.id, lead!.id));
    expect(row!.stage).toBe("quoted");
    expect(await quoteView(db, "x".repeat(43))).toBeNull();
  });

  it("no quotes means no payment block", async () => {
    expect(await quoteBlocksPayment(db, crypto.randomUUID())).toBeNull();
  });
});
