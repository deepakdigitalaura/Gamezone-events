// Server-only: admin review of vendor-proposed listing drafts (vendor self-serve).
import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { recordEdit } from "./catalog.server";
import { listingDrafts, listings, vendors } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;

export async function pendingDrafts(db: Db) {
  return db
    .select({
      id: listingDrafts.id,
      listingId: listingDrafts.listingId,
      listingName: listings.name,
      currentDescription: listings.description,
      currentImages: listings.images,
      vendorName: vendors.name,
      proposedFields: listingDrafts.proposedFields,
      createdAt: listingDrafts.createdAt,
    })
    .from(listingDrafts)
    .innerJoin(vendors, eq(vendors.id, listingDrafts.vendorId))
    .leftJoin(listings, eq(listings.id, listingDrafts.listingId))
    .where(eq(listingDrafts.status, "pending"))
    .orderBy(listingDrafts.createdAt);
}

/** Only description/images ever merge — proposedFields structurally never carries price/unit. */
export async function decideDraft(
  db: Db,
  draftId: string,
  approve: boolean,
  reviewerId: string,
  note?: string,
) {
  await db.transaction(async (tx) => {
    const [draft] = await tx
      .select()
      .from(listingDrafts)
      .where(and(eq(listingDrafts.id, draftId), eq(listingDrafts.status, "pending")))
      .for("update");
    if (!draft) throw new Error("That suggestion was already reviewed.");
    if (approve && draft.listingId) {
      const { description, images } = draft.proposedFields as {
        description?: string;
        images?: string[];
      };
      const fields = {
        ...(description !== undefined && { description }),
        ...(images !== undefined && { images }),
      };
      const [before] = await tx.select().from(listings).where(eq(listings.id, draft.listingId));
      if (!before) throw new Error("That listing no longer exists.");
      await tx.update(listings).set(fields).where(eq(listings.id, draft.listingId));
      await recordEdit(
        tx,
        { staffId: reviewerId, entity: "listing", entityId: draft.listingId },
        before,
        fields,
      );
    }
    await tx
      .update(listingDrafts)
      .set({
        status: approve ? "approved" : "rejected",
        note: note || null,
        reviewedAt: new Date(),
        reviewedBy: reviewerId,
      })
      .where(eq(listingDrafts.id, draftId));
  });
}
