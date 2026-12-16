// "Complete Your Party" suggestions (final requirements §3). Client-side hint only:
// availability and price are rechecked on the server when the booking is placed.
import { eventTypes, type Listing } from "@/data/catalog";
import { useCatalog } from "./use-catalog";
import { useCart } from "./cart";
import { lineTotal } from "./pricing";

export interface RecContext {
  inCart: string[];
  hasTruck: boolean;
  eventRecommended: string[];
  date: string;
  hours: number;
  age?: number | undefined;
  theme?: string | undefined;
  budget?: number | undefined;
  spent: number;
}

/** What adding one unit of this listing costs before tax and delivery. */
export const addOnPrice = (l: Listing, hours: number) =>
  lineTotal({
    unitPrice: l.price,
    qty: 1,
    unit: l.unit,
    hours: Math.max(hours, l.minHours ?? 0),
    ladder: l.ladder,
  });

export function recommend(all: Listing[], ctx: RecContext, limit = 3): Listing[] {
  const fits = (l: Listing) =>
    !ctx.inCart.includes(l.slug) &&
    !(ctx.hasTruck && l.category === "gaming-trucks") &&
    !(ctx.date && l.bookedDates.includes(ctx.date)) &&
    !(ctx.age != null && l.ages && (ctx.age < l.ages[0] || ctx.age > l.ages[1])) &&
    !(ctx.budget && ctx.spent + addOnPrice(l, ctx.hours) > ctx.budget);
  const score = (l: Listing) =>
    (l.category === "gaming-trucks" ? 10 : 0) + // trucks first
    (ctx.eventRecommended.includes(l.slug) ? 2 : 0) +
    (ctx.theme && l.themes?.includes(ctx.theme) ? 2 : 0) -
    (ctx.theme && l.themes && !l.themes.includes(ctx.theme) ? 1 : 0);
  return all
    .filter(fits)
    .map((l, i) => ({ l, s: score(l), i }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.l);
}

/** Suggestions for the current cart and event details. */
export function useSuggestions(limit = 3) {
  const { lines, event, totals } = useCart();
  const { listings, getListing } = useCatalog();
  return recommend(
    listings,
    {
      inCart: lines.map((l) => l.item.slug),
      hasTruck: lines.some((l) => getListing(l.item.slug)?.category === "gaming-trucks"),
      eventRecommended: eventTypes.find((t) => t.slug === event.eventType)?.recommended ?? [],
      date: event.date,
      hours: event.hours,
      age: event.age,
      theme: event.theme,
      budget: event.budget,
      spent: totals.subtotal,
    },
    limit,
  );
}
