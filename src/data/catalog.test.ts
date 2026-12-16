import { describe, expect, it } from "vitest";
import {
  applyLive,
  categories,
  listings,
  packages,
  storeProducts,
  vendors,
  type LiveCatalog,
  type LiveListing,
} from "./catalog";

/** The seeded database: launch categories/vendors (no blurb/photo stored) plus extras. */
const db = (ls: Record<string, LiveListing>, extra: Partial<LiveCatalog> = {}): LiveCatalog => ({
  listings: ls,
  categories: [
    ...categories.map((c) => ({ id: c.id, name: c.name, blurb: "", image: null })),
    ...(extra.categories ?? []),
  ],
  vendors: [...vendors, ...(extra.vendors ?? [])],
});

const pub = (name: string, price: number): LiveListing => ({
  name,
  description: `${name} desc`,
  price,
  status: "published",
  kind: "rental",
  categoryId: "inflatables",
  vendorId: "gri",
  unit: "event",
  images: [],
  ladder: null,
  specs: [],
  accessories: [],
  hours: null,
  deposit: null,
  instant: false,
  quote: false,
  notice: 48,
});

describe("applyLive", () => {
  it("shows the placeholder catalogue when the database is not connected", () => {
    const c = applyLive(null);
    expect(c.listings).toEqual(listings);
    expect(c.packages).toEqual(packages);
  });

  it("shows only published listings, with database name, description and price", () => {
    const [truck, partner] = [listings[0]!, listings.find((l) => l.vendorId !== "gze")!];
    const [pkg, product] = [packages[0]!, storeProducts[0]!];
    const c = applyLive(
      db({
        [truck.slug]: pub("Edited truck", 1),
        [partner.slug]: { ...pub("Hidden", 2), status: "draft" },
        [pkg.id]: pub("Edited package", 3),
        [product.id]: { ...pub("Gone", 4), status: "unavailable" },
      }),
    );
    expect(c.listings.map((l) => l.slug)).toEqual([truck.slug]); // missing ids hidden too
    expect(c.getListing(truck.slug)).toMatchObject({
      name: "Edited truck",
      price: 1,
      description: "Edited truck desc",
      images: truck.images,
    });
    expect(c.getListing(partner.slug)).toBeUndefined();
    const photo = "https://img.example.com/photos/t.jpg";
    const withPhoto = applyLive(db({ [truck.slug]: { ...pub("T", 1), images: [photo] } }));
    expect(withPhoto.getListing(truck.slug)?.images).toEqual([photo]);
    const shopPhoto = applyLive(db({ [product.id]: { ...pub("P", 1), images: [photo] } }));
    expect(shopPhoto.storeProducts[0]?.image).toBe(photo);
    expect(c.packages).toEqual([
      { ...pkg, name: "Edited package", price: 3, tagline: "Edited package desc", notice: 48 },
    ]);
    expect(c.storeProducts).toEqual([]);
  });

  it("shows published rentals added in admin, with defaults for what the catalogue adds", () => {
    const c = applyLive(
      db({
        "new-slide": { ...pub("New slide", 90), description: "Tall. Wet." },
        "new-draft": { ...pub("Draft", 1), status: "draft" },
        "new-store": { ...pub("Mug", 1), kind: "retail" },
        "new-odd": { ...pub("Odd", 1), categoryId: "packages" },
      }),
    );
    expect(c.listings.map((l) => l.slug)).toEqual(["new-slide"]);
    expect(c.getListing("new-slide")).toMatchObject({
      name: "New slide",
      price: 90,
      category: "inflatables",
      short: "Tall.",
      reviews: 0,
      images: [categories.find((x) => x.id === "inflatables")!.image],
    });
    const withPhoto = applyLive(db({ a: { ...pub("A", 1), images: ["https://x/a.jpg"] } }));
    expect(withPhoto.getListing("a")!.images).toEqual(["https://x/a.jpg"]);
  });

  it("lists database categories and partners, hiding categories with nothing to rent", () => {
    const foam = { ...pub("Foam cannon", 300), categoryId: "foam", vendorId: "foam-co" };
    const c = applyLive(
      db(
        { foam },
        {
          categories: [
            { id: "foam", name: "Foam Parties", blurb: "Bubbles", image: null },
            { id: "empty", name: "Empty", blurb: "", image: null },
          ],
          vendors: [{ id: "foam-co", name: "Foam Co", own: false }],
        },
      ),
    );
    expect(c.categories.map((x) => x.id)).toEqual(["foam"]); // launch rentals unpublished here
    expect(c.getListing("foam")).toMatchObject({ category: "foam" });
    expect(c.getVendor("foam-co")).toMatchObject({ name: "Foam Co", own: false });
    expect(c.getCategory("foam")!.image).toBeTruthy(); // stock photo fallback
    const launch = categories[1]!;
    const renamed = applyLive({
      ...db({ x: { ...pub("X", 1), categoryId: launch.id } }),
      categories: [{ id: launch.id, name: "Bouncy", blurb: "", image: null }],
    });
    expect(renamed.categories).toEqual([{ ...launch, name: "Bouncy" }]); // launch blurb/photo kept
  });
});
