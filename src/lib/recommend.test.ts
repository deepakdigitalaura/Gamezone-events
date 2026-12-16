import { describe, expect, it } from "vitest";
import { listings } from "@/data/catalog";
import { recommend, type RecContext } from "./recommend";

const base: RecContext = {
  inCart: [],
  hasTruck: false,
  eventRecommended: [],
  date: "",
  hours: 2,
  spent: 0,
};
const slugs = (ctx: Partial<RecContext>, limit = 20) =>
  recommend(listings, { ...base, ...ctx }, limit).map((l) => l.slug);

describe("recommend", () => {
  it("puts trucks first until one is in the cart, then hides them", () => {
    expect(slugs({}).slice(0, 2)).toEqual(["game-zone-truck-1", "game-zone-truck-2"]);
    expect(slugs({ hasTruck: true }).some((s) => s.startsWith("game-zone-truck"))).toBe(false);
  });

  it("skips items in the cart and items booked on the date", () => {
    const s = slugs({ inCart: ["gri-big-jenga"], date: "2026-10-24" });
    expect(s).not.toContain("gri-big-jenga");
    expect(s).not.toContain("game-zone-truck-1");
    expect(s).toContain("game-zone-truck-2");
  });

  it("filters by age", () => {
    expect(slugs({ age: 3 })).toContain("gri-clown-toddler-bouncer");
    expect(slugs({ age: 9 })).not.toContain("gri-clown-toddler-bouncer");
    expect(slugs({ age: 2 })).not.toContain("gri-big-jenga");
    // a young guest never hides the trucks
    expect(slugs({ age: 2 })[0]).toBe("game-zone-truck-1");
  });

  it("drops add-ons that would go over budget", () => {
    // purple castle is $425; with $550 already spent and a $1000 budget it fits; at $600 it does not
    expect(slugs({ hasTruck: true, spent: 600, budget: 1000 })).not.toContain(
      "gri-purple-castle-combo",
    );
    expect(slugs({ hasTruck: true, spent: 500, budget: 1000 })).toContain(
      "gri-purple-castle-combo",
    );
    // hourly items are costed at the event length: truck = $325 x 3h
    expect(slugs({ hours: 3, budget: 975 })).toContain("game-zone-truck-1");
    expect(slugs({ hours: 3, budget: 974 })).not.toContain("game-zone-truck-1");
  });

  it("ranks event-type picks and theme matches higher", () => {
    expect(slugs({ hasTruck: true, eventRecommended: ["gri-big-jenga"] })[0]).toBe("gri-big-jenga");
    expect(slugs({ hasTruck: true, theme: "toddler" })[0]).toBe("gri-clown-toddler-bouncer");
  });
});
