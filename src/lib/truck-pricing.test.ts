import { describe, expect, it } from "vitest";
import {
  addonCharges,
  couponDiscount,
  earlySaving,
  dateClosed,
  depositSplit,
  moneyTotals,
  PriceRefused,
  type AddonRules,
  type CouponRow,
} from "./truck-pricing";

const prices = {
  "addon-players": 75,
  "addon-vr": 150,
  "addon-vr-extra": 75,
  "addon-soccer-dart": 149,
  "addon-basketball": 149,
  "addon-driveway": 79,
};
const rules: AddonRules = {
  upgradeHours: 3,
  upgradeKeys: ["addon-vr", "addon-soccer-dart", "addon-basketball"],
  upgradePrices: [0, 99, 149],
  requires: { "addon-vr-extra": "addon-vr" },
  bundles: [
    {
      label: "Ultimate Bundle",
      items: ["addon-vr", "addon-soccer-dart", "addon-basketball"],
      price: 349,
    },
    { label: "VR + Soccer Dart Bundle", items: ["addon-vr", "addon-soccer-dart"], price: 249 },
    { label: "VR + Basketball Bundle", items: ["addon-vr", "addon-basketball"], price: 249 },
    { label: "2 Inflatables Bundle", items: ["addon-soccer-dart", "addon-basketball"], price: 249 },
  ],
};
const pick = (addons: string[], upgrades: string[] = []) => ({ addons, upgrades });

describe("addonCharges", () => {
  it("length prices: VR $150 up to 2 h, $200 from 3 h; upgradeHours 0 = no upgrades", () => {
    const off: AddonRules = {
      ...rules,
      upgradeHours: 0,
      bundles: [],
      lengthPrices: {
        "addon-vr": [
          { hours: 4, price: 250 },
          { hours: 3, price: 200 },
        ],
      },
    };
    const vr = (h: number) => addonCharges(h, pick(["addon-vr"]), prices, off).lines[0]!.charge;
    expect([vr(1.5), vr(2), vr(3), vr(4)]).toEqual([150, 150, 200, 250]);
    expect(() => addonCharges(3, pick([], ["addon-vr"]), prices, off)).toThrow(PriceRefused);
  });
  it("Ultimate bundle saves 99 and wins over the 2-item bundles", () => {
    const r = addonCharges(
      2,
      pick(["addon-vr", "addon-soccer-dart", "addon-basketball"]),
      prices,
      rules,
    );
    expect(r).toMatchObject({ savings: 99, label: "Ultimate Bundle" });
    expect(r.lines.reduce((s, l) => s + l.charge, 0)).toBe(448);
  });
  it("VR + one inflatable saves 50; driveway never bundles", () => {
    expect(
      addonCharges(2, pick(["addon-vr", "addon-basketball", "addon-driveway"]), prices, rules),
    ).toMatchObject({
      savings: 50,
      label: "VR + Basketball Bundle",
    });
    expect(
      addonCharges(1.5, pick(["addon-driveway", "addon-players"]), prices, rules).savings,
    ).toBe(0);
  });
  it("3 h: first upgrade free, then 99, then 149, priced in pick order", () => {
    const r = addonCharges(
      3,
      pick([], ["addon-vr", "addon-basketball", "addon-soccer-dart"]),
      prices,
      rules,
    );
    expect(r.lines.map((l) => [l.listingId, l.charge])).toEqual([
      ["addon-vr", 0],
      ["addon-basketball", 99],
      ["addon-soccer-dart", 149],
    ]);
    expect(r.savings).toBe(0);
  });
  it("extra VR headset needs VR, as add-on or upgrade", () => {
    expect(() => addonCharges(2, pick(["addon-vr-extra"]), prices, rules)).toThrow(PriceRefused);
    expect(
      addonCharges(3, pick(["addon-vr-extra"], ["addon-vr"]), prices, rules).lines,
    ).toHaveLength(2);
  });
  it("refuses duplicates, unknown ids, upgrades off-package and upgrade keys as add-ons on 3 h", () => {
    expect(() => addonCharges(2, pick(["addon-vr", "addon-vr"]), prices, rules)).toThrow(
      PriceRefused,
    );
    expect(() => addonCharges(2, pick(["addon-pony"]), prices, rules)).toThrow(PriceRefused);
    expect(() => addonCharges(2, pick([], ["addon-vr"]), prices, rules)).toThrow(PriceRefused);
    expect(() => addonCharges(3, pick(["addon-vr"]), prices, rules)).toThrow(PriceRefused);
    expect(() => addonCharges(3, pick([], ["addon-driveway"]), prices, rules)).toThrow(
      PriceRefused,
    );
  });
});

const gze50: CouponRow = {
  code: "GZE50",
  kind: "fixed",
  amount: 50,
  startsAt: null,
  endsAt: null,
  minSubtotal: 0,
  fullPaymentOnly: true,
  usageLimit: null,
  perCustomerLimit: null,
  listingIds: [],
  categoryIds: [],
  active: true,
  weekdays: [],
  excludedDates: [],
  stacksWithEarly: false,
  customerEmail: null,
};
const now = new Date("2026-11-01T12:00:00Z");
const ctx = {
  lines: [{ listingId: "truck-pkg-2h", categoryId: "truck-packages", amount: 499 }],
  plan: "full" as const,
  now,
  uses: 175,
  usesByCustomer: 0,
  eventDate: "2026-11-05", // a Thursday
  email: "Ann@Example.com",
};

describe("couponDiscount", () => {
  it("GZE50: $50 off on full payment, refused on deposit", () => {
    expect(couponDiscount(gze50, ctx)).toBe(50);
    expect(() => couponDiscount(gze50, { ...ctx, plan: "deposit" })).toThrow(/full payment only/);
  });
  it("refuses inactive, not started, expired, used up, per-customer, below minimum, out of scope", () => {
    const bad: [Partial<CouponRow>, Partial<typeof ctx>?][] = [
      [{ active: false }],
      [{ startsAt: new Date("2026-12-01") }],
      [{ endsAt: new Date("2026-10-01") }],
      [{ usageLimit: 175 }],
      [{ perCustomerLimit: 1 }, { usesByCustomer: 1 }],
      [{ minSubtotal: 500 }],
      [{ listingIds: ["addon-vr"] }],
      [{ weekdays: [1, 2, 3, 4] }, { eventDate: "2026-11-06" }], // Friday event
      [{ excludedDates: ["2026-11-05"] }],
      [{ customerEmail: "bob@example.com" }],
    ];
    for (const [c, x] of bad)
      expect(() => couponDiscount({ ...gze50, ...c }, { ...ctx, ...x })).toThrow(PriceRefused);
  });
  it("Mon–Thu code checks the event day, not today; legacy code matches its email in any case", () => {
    const weekday = { ...gze50, fullPaymentOnly: false, weekdays: [1, 2, 3, 4] };
    expect(couponDiscount(weekday, { ...ctx, plan: "deposit" })).toBe(50);
    expect(() => couponDiscount(weekday, { ...ctx, eventDate: "2026-11-06" })).toThrow(
      /Mon, Tue, Wed, Thu only/,
    );
    expect(couponDiscount({ ...gze50, customerEmail: "ann@example.com" }, ctx)).toBe(50);
  });
  it("percent rounds to cents; never more than the eligible amount", () => {
    expect(couponDiscount({ ...gze50, kind: "percent", amount: 15 }, ctx)).toBe(74.85);
    expect(couponDiscount({ ...gze50, amount: 900 }, ctx)).toBe(499);
    expect(
      couponDiscount(
        { ...gze50, categoryIds: ["truck-addons"] },
        {
          ...ctx,
          lines: [...ctx.lines, { listingId: "addon-vr", categoryId: "truck-addons", amount: 30 }],
        },
      ),
    ).toBe(30);
  });
});

describe("moneyTotals / depositSplit", () => {
  it("2 h + GZE50 + $50 delivery: tax after discount", () => {
    // The live WP site taxes before the coupon and charges 570.37 here.
    expect(moneyTotals({ subtotal: 499, discount: 50, delivery: 50, taxRate: 0.13 })).toEqual({
      taxable: 499,
      tax: 64.87,
      total: 563.87,
    });
  });
  it("a discount never eats delivery", () => {
    expect(moneyTotals({ subtotal: 40, discount: 50, delivery: 20, taxRate: 0.13 }).taxable).toBe(
      20,
    );
  });
  it("deposit $150 + tax due now", () => {
    const total = moneyTotals({ subtotal: 429, discount: 0, delivery: 0, taxRate: 0.13 }).total;
    expect(depositSplit(total, 150, 0.13)).toEqual({ dueNow: 169.5, eventDay: 315.27 });
    expect(depositSplit(100, 150, 0.13)).toEqual({ dueNow: 100, eventDay: 0 });
  });
});

describe("dateClosed", () => {
  const o = { maxDaysAhead: 0, closedWeekdays: [] as number[], closedDates: [] as string[] };
  it("open by default", () => expect(dateClosed(o, "2026-11-07", "2026-11-01")).toBeNull());
  it("closed weekday (Sat = 6)", () =>
    expect(dateClosed({ ...o, closedWeekdays: [6] }, "2026-11-07", "2026-11-01")).toMatch(/week/));
  it("closed date", () =>
    expect(dateClosed({ ...o, closedDates: ["2026-11-07"] }, "2026-11-07", "2026-11-01")).toMatch(
      /closed/,
    ));
  it("window counts whole days from today", () => {
    expect(dateClosed({ ...o, maxDaysAhead: 6 }, "2026-11-07", "2026-11-01")).toBeNull();
    expect(dateClosed({ ...o, maxDaysAhead: 5 }, "2026-11-07", "2026-11-01")).toMatch(/5 days/);
  });
});

describe("earlySaving", () => {
  const rule = { amount: 50, days: 28 };
  // Design example: $575 package + $75 travel + HST = $734.50; paid in full early = $684.50.
  const x = { products: 575, delivery: 75, taxRate: 0.13, rule, today: "2026-11-01" };
  const totalWith = (d: number) =>
    moneyTotals({ subtotal: 575, discount: d, delivery: 75, taxRate: 0.13 }).total;
  it("takes exactly $50 off the tax-inclusive total at 28+ Toronto days", () => {
    const d = earlySaving({ ...x, eventDate: "2026-11-29" });
    expect(totalWith(0)).toBe(734.5);
    expect(totalWith(d)).toBe(684.5);
  });
  it("27/28/29-day boundary", () => {
    expect(earlySaving({ ...x, eventDate: "2026-11-28" })).toBe(0);
    expect(earlySaving({ ...x, eventDate: "2026-11-29" })).toBeGreaterThan(0);
    expect(earlySaving({ ...x, eventDate: "2026-11-30" })).toBeGreaterThan(0);
  });
  it("off when the amount is 0; never more than the products", () => {
    expect(earlySaving({ ...x, rule: { amount: 0, days: 28 }, eventDate: "2027-01-01" })).toBe(0);
    expect(earlySaving({ ...x, products: 20, eventDate: "2027-01-01" })).toBe(20);
  });
});
