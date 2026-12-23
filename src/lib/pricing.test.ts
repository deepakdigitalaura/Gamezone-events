import { describe, it, expect } from "vitest";
import { deliverySurcharge, bundleDiscount, lineTotal, summarize } from "./pricing";

describe("pricing", () => {
  it("never free: inside 25 km the $50 minimum applies", () =>
    expect(deliverySurcharge(25)).toBe(50));
  it("charges per km beyond the free zone, above the minimum", () => {
    expect(deliverySurcharge(35)).toBe(50); // 10 km x 2.50 = 25 -> minimum wins
    expect(deliverySurcharge(60)).toBe(87.5);
  });
  it("bundle discount only applies with a truck", () => {
    expect(bundleDiscount(200, true)).toBe(20);
    expect(bundleDiscount(200, false)).toBe(0);
  });
  it("hourly items multiply by hours", () =>
    expect(lineTotal({ unitPrice: 325, qty: 1, unit: "hour", hours: 3 })).toBe(975));
});

describe("empty order", () => {
  it("charges no delivery or tax when nothing is in the cart", () => {
    expect(summarize(0, 0, false, 30).total).toBe(0);
  });
});
