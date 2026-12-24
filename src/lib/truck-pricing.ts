// Pure gaming-trailer pricing rules (no DB, no I/O). The server prices holds with these;
// the wizard uses them only for a live preview before the server answers.

export interface AddonRules {
  /** Package length (hours) whose add-ons are "party upgrades" instead of list-price add-ons (0 = none). */
  upgradeHours: number;
  upgradeKeys: string[];
  /** Price of the 1st, 2nd, 3rd... upgrade, in the order picked (0 = free). */
  upgradePrices: number[];
  /** Add-on -> add-on it needs (extra VR headset needs VR). */
  requires: Record<string, string>;
  bundles: { label: string; items: string[]; price: number }[];
  /** Add-on -> its price from a package length up (VR $200 from 3 h); below the first, the list price. */
  lengthPrices?: Record<string, { hours: number; price: number }[]> | undefined;
}

export interface TruckSettings {
  startSlots: string[];
  /** "YYYY-MM-DD" -> extra start times opened by staff for that date only. */
  extraSlots: Record<string, string[]>;
  /** Package listing id -> its own daily start times, used instead of `startSlots`. */
  packageSlots?: Record<string, string[]>;
  /**
   * When set, daily start times are every `step` minutes from `open`, as long as the package
   * ends by `close` (HH:MM), instead of the fixed `startSlots` list.
   */
  hours?: { open: string; close: string; step: number } | null;
  popularSlot: string | null;
  /** Fraction of the final (tax-inclusive) total due now under the deposit plan — e.g. 0.5 = 50%. */
  deposit: number;
  /** Shown everywhere "up to N players" appears; both trucks share this value for now. */
  playerCapacity?: number;
  addons: AddonRules;
  /** Missing on rows saved before this existed; read it through `checkoutOf`. */
  checkout?: Partial<CheckoutOptions>;
}

export interface CheckoutOptions {
  phone: string;
  /** 0 = no limit. */
  maxDaysAhead: number;
  /** 0 = Sunday … 6 = Saturday. */
  closedWeekdays: number[];
  closedDates: string[];
  partnerStep: boolean;
  holdMinutes: number;
  requestHoldHours: number;
  taxRate: number;
  taxLabel: string;
  depositEnabled: boolean;
  termsUrl: string;
  paymentNotice: string;
  partnerIntro: string;
  priceHiddenNote: string;
  /** School/corporate starting rates (before travel and tax) shown on /groups; quotes, not checkout. */
  corporateRates: { hours: number; price: number }[];
  corporateExtraHour: number;
  /** Early full-payment saving: `amount` off the tax-inclusive total, event `days`+ away (0 = off). */
  earlyPayment: { amount: number; days: number };
}

export const CHECKOUT_DEFAULTS: CheckoutOptions = {
  phone: "(437) 775-6910",
  maxDaysAhead: 0,
  closedWeekdays: [],
  closedDates: [],
  partnerStep: true,
  holdMinutes: 10,
  requestHoldHours: 24,
  taxRate: 0.13,
  taxLabel: "HST",
  depositEnabled: true,
  termsUrl: "/terms",
  paymentNotice:
    'Online card payment isn\'t connected yet. "Book now" sends your booking to our team, who confirm it and email you a secure payment link. Your booking stays held for 24 hours.',
  partnerIntro:
    "Make it a bigger party. Add any you'd like — they go on the same booking, at no extra booking fee.",
  priceHiddenNote:
    "Your exact price, with travel fee and HST, is shown once you enter your party address.",
  corporateRates: [
    { hours: 2, price: 799 },
    { hours: 4, price: 1299 },
    { hours: 6, price: 1799 },
    { hours: 8, price: 2299 },
  ],
  corporateExtraHour: 250, // Ismail v2.8.1: $799 for 2 h + $250 each extra hour
  earlyPayment: { amount: 50, days: 28 },
};

export const checkoutOf = (s: Pick<TruckSettings, "checkout"> | null | undefined) => ({
  ...CHECKOUT_DEFAULTS,
  ...s?.checkout,
});

/** Why online booking is closed on `date` ("YYYY-MM-DD"), or null when it's open. */
export function dateClosed(
  o: Pick<CheckoutOptions, "maxDaysAhead" | "closedWeekdays" | "closedDates">,
  date: string,
  today: string,
) {
  if (o.closedDates.includes(date)) return "We're closed that day";
  if (o.closedWeekdays.includes(new Date(`${date}T12:00:00Z`).getUTCDay()))
    return "We're closed that day of the week";
  const days = (Date.parse(date) - Date.parse(today)) / 86_400_000;
  if (o.maxDaysAhead > 0 && days > o.maxDaysAhead)
    return `Online booking opens ${o.maxDaysAhead} days ahead`;
  return null;
}

/** Calendar days from `today` to `date` (both "YYYY-MM-DD", Toronto dates). */
export const daysUntil = (date: string, today: string) =>
  Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);

/**
 * Early full-payment saving (Dec 14 owner rule): `amount` off the final tax-inclusive total
 * when the event is at least `days` Toronto calendar days away. Returned as the pre-tax
 * discount that lowers the total by `amount` to the cent where rounding allows, so HST is
 * charged on what is actually paid. Never more than the products left after other discounts.
 */
export function earlySaving(x: {
  products: number;
  delivery: number;
  taxRate: number;
  rule: { amount: number; days: number };
  eventDate: string;
  today: string;
}) {
  const { amount, days } = x.rule;
  if (amount <= 0 || x.products <= 0 || daysUntil(x.eventDate, x.today) < days) return 0;
  const total = (d: number) =>
    moneyTotals({ subtotal: x.products, discount: d, delivery: x.delivery, taxRate: x.taxRate })
      .total;
  const base = total(0);
  const guess = round(amount / (1 + x.taxRate));
  const best = [guess - 0.01, guess, guess + 0.01]
    .map((d) => Math.min(round(d), x.products))
    .reduce((a, b) =>
      Math.abs(base - total(b) - amount) < Math.abs(base - total(a) - amount) ? b : a,
    );
  return best;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A price the customer can't have as asked; the message is safe to show them. */
export class PriceRefused extends Error {}

const round = (n: number) => Math.round(n * 100) / 100;

export function addonCharges(
  hours: number,
  picks: { addons: string[]; upgrades: string[] },
  prices: Record<string, number>,
  rules: AddonRules,
) {
  const all = [...picks.addons, ...picks.upgrades];
  if (new Set(all).size !== all.length) throw new PriceRefused("An add-on was picked twice");
  for (const k of all) if (!(k in prices)) throw new PriceRefused("That add-on isn't available");
  for (const k of all) {
    const need = rules.requires[k];
    if (need && !all.includes(need)) throw new PriceRefused("That add-on needs another one first");
  }
  const at = (k: string) =>
    (rules.lengthPrices?.[k] ?? [])
      .filter((t) => hours >= t.hours)
      .reduce((p, t) => (t.hours >= p.hours ? t : p), { hours: 0, price: prices[k]! }).price;
  const list = (k: string) => ({ listingId: k, unitPrice: at(k), charge: at(k) });

  if (rules.upgradeHours > 0 && hours === rules.upgradeHours) {
    if (picks.upgrades.some((k) => !rules.upgradeKeys.includes(k)))
      throw new PriceRefused("That isn't one of the party upgrades");
    if (picks.upgrades.length > rules.upgradePrices.length)
      throw new PriceRefused("Too many party upgrades");
    if (picks.addons.some((k) => rules.upgradeKeys.includes(k)))
      throw new PriceRefused("Pick that one as a party upgrade");
    const upgrades = picks.upgrades.map((k, i) => ({
      ...list(k),
      charge: rules.upgradePrices[i]!,
    }));
    return { lines: [...upgrades, ...picks.addons.map(list)], savings: 0, label: null };
  }

  if (picks.upgrades.length)
    throw new PriceRefused(
      rules.upgradeHours
        ? `Party upgrades come with the ${rules.upgradeHours}-hour package`
        : "Party upgrades aren't offered",
    );
  let best: { savings: number; label: string | null } = { savings: 0, label: null };
  for (const b of rules.bundles) {
    if (!b.items.every((k) => picks.addons.includes(k) && k in prices)) continue;
    const savings = round(b.items.reduce((s, k) => s + at(k), 0) - b.price);
    if (savings > best.savings) best = { savings, label: b.label };
  }
  return { lines: picks.addons.map(list), ...best };
}

export interface CouponRow {
  code: string;
  kind: "fixed" | "percent";
  amount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  minSubtotal: number;
  fullPaymentOnly: boolean;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  listingIds: string[];
  categoryIds: string[];
  active: boolean;
  /** Event-day weekdays it works on, 0 = Sunday (empty = any day) — e.g. Mon–Thu = [1,2,3,4]. */
  weekdays: number[];
  /** Event dates it never works on ("YYYY-MM-DD"), e.g. holidays. */
  excludedDates: string[];
  /** May be combined with the early full-payment saving (otherwise the bigger one applies). */
  stacksWithEarly: boolean;
  /** Legacy-quote adjustment: only this customer email may use it (null = anyone). */
  customerEmail: string | null;
}

/** Discount on products only (never delivery), capped at what the coupon applies to. */
export function couponDiscount(
  c: CouponRow,
  ctx: {
    lines: { listingId: string; categoryId: string; amount: number }[];
    plan: "full" | "deposit";
    now: Date;
    uses: number;
    usesByCustomer: number;
    /** Toronto date of the event, "YYYY-MM-DD" — weekday rules check the event, not today. */
    eventDate: string;
    email: string;
  },
) {
  const no = (why: string) => new PriceRefused(`Coupon ${c.code} ${why}`);
  if (!c.active) throw no("is no longer active");
  if (c.customerEmail && c.customerEmail.toLowerCase() !== ctx.email.trim().toLowerCase())
    throw no("is linked to a different booking email");
  const day = new Date(`${ctx.eventDate}T12:00:00Z`).getUTCDay();
  if (c.weekdays.length && !c.weekdays.includes(day))
    throw no(`is for events on ${c.weekdays.map((d) => WEEKDAYS[d]).join(", ")} only`);
  if (c.excludedDates.includes(ctx.eventDate)) throw no("doesn't apply on that date");
  if (c.startsAt && ctx.now < c.startsAt) throw no("isn't active yet");
  if (c.endsAt && ctx.now > c.endsAt) throw no("has expired");
  if (c.usageLimit != null && ctx.uses >= c.usageLimit) throw no("has been fully used");
  if (c.perCustomerLimit != null && ctx.usesByCustomer >= c.perCustomerLimit)
    throw no("has already been used with this email");
  if (c.fullPaymentOnly && ctx.plan === "deposit") throw no("is for full payment only");
  const scoped = !c.listingIds.length && !c.categoryIds.length;
  const eligible = round(
    ctx.lines
      .filter(
        (l) => scoped || c.listingIds.includes(l.listingId) || c.categoryIds.includes(l.categoryId),
      )
      .reduce((s, l) => s + l.amount, 0),
  );
  if (eligible <= 0) throw no("doesn't apply to these items");
  if (eligible < c.minSubtotal)
    throw no(`needs at least $${c.minSubtotal.toFixed(2)} of eligible items`);
  const off = c.kind === "fixed" ? c.amount : round((eligible * c.amount) / 100);
  return Math.min(off, eligible);
}

/** Tax applies after the discount; the discount never touches delivery or goes below 0. */
export function moneyTotals(x: {
  subtotal: number;
  discount: number;
  delivery: number;
  taxRate: number;
}) {
  const taxable = round(Math.max(0, x.subtotal - x.discount) + x.delivery);
  const tax = round(taxable * x.taxRate);
  return { taxable, tax, total: round(taxable + tax) };
}

/** Deposit plan (other products): the flat deposit plus its tax now, everything else on event day. */
export function depositSplit(total: number, deposit: number, taxRate: number) {
  const dueNow = Math.min(round(deposit * (1 + taxRate)), total);
  return { dueNow, eventDay: round(total - dueNow) };
}

/**
 * Gaming trailer deposit (Dec 14 client instruction): a fraction of the final tax-inclusive
 * total, not a flat dollar amount — so it scales with package, add-ons and travel.
 */
export function truckDepositDue(total: number, depositFraction: number) {
  return Math.min(round(total * depositFraction), total);
}

/** Staff lead pipeline, in order. */
export const LEAD_STAGES = ["new", "contacted", "quoted", "won", "lost"] as const;
export const SUPPLIER_STATUSES = ["not asked", "asked", "accepted", "declined"] as const;
