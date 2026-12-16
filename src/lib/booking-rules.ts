// Pure booking rules (no DB, no I/O) so the server can call them and tests can prove them.
// The DB exclusion constraint is still the final guard against two customers taking the same slot.

export interface Resource {
  id: string;
  /** Units in the pool: 1 for a specific trailer, N for "drivers" or "tables". */
  quantity: number;
  bufferMinutes: number;
}

/** One resource need: a trailer listing needs the trailer plus a tow truck, driver and coach. */
export interface Demand {
  resourceId: string;
  qty: number;
  start: Date;
  end: Date;
}

const MIN = 60_000;

/** Peak units of `resource` in use during [start, end), counting each reservation's buffer. */
export function peakUsage(resource: Resource, reservations: Demand[], start: Date, end: Date) {
  const b = resource.bufferMinutes * MIN;
  const events: [number, number][] = [];
  for (const r of reservations) {
    if (r.resourceId !== resource.id) continue;
    const s = Math.max(r.start.getTime() - b, start.getTime());
    const e = Math.min(r.end.getTime() + b, end.getTime());
    if (s < e) events.push([s, r.qty], [e, -r.qty]);
  }
  // Ends sort before starts at the same instant: back-to-back is not overlap.
  events.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0;
  let peak = 0;
  for (const [, d] of events) peak = Math.max(peak, (cur += d));
  return peak;
}

/** Every demand must fit its resource. Returns the resource ids that don't. */
export function unavailable(resources: Resource[], demands: Demand[], existing: Demand[]) {
  const byId = new Map(resources.map((r) => [r.id, r]));
  const failed = new Set<string>();
  for (const d of demands) {
    const r = byId.get(d.resourceId);
    if (!r) {
      failed.add(d.resourceId);
      continue;
    }
    // Other demands in this same request count too (two packages sharing one bouncer).
    const others = [...existing, ...demands.filter((x) => x !== d)];
    if (peakUsage(r, others, d.start, d.end) + d.qty > r.quantity) failed.add(r.id);
  }
  return [...failed];
}

/**
 * Turn a demand on a group ("trailers") into a demand on one real unit ("GZ1"), so every trailer
 * keeps its own calendar instead of sharing a pooled count. `membersOf` lists each group's units
 * in preference order; a resource with no members is left alone. When no unit is free the first
 * one is returned unchanged, so `unavailable()` reports it through the normal path.
 */
export function assignUnits(
  resources: Resource[],
  membersOf: Record<string, string[]>,
  demands: Demand[],
  existing: Demand[],
): Demand[] {
  const byId = new Map(resources.map((r) => [r.id, r]));
  const out: Demand[] = [];
  for (const d of demands) {
    const members = membersOf[d.resourceId] ?? [];
    if (!members.length) {
      out.push(d);
      continue;
    }
    // Units already spoken for by this same request count too (two trailers in one cart).
    const taken = [...existing, ...out];
    const free = members.find((id) => {
      const r = byId.get(id);
      return r && peakUsage(r, taken, d.start, d.end) + d.qty <= r.quantity;
    });
    out.push({ ...d, resourceId: free ?? members[0]! });
  }
  return out;
}

/** Expand cart lines into resource demands via each listing's components (packages included). */
export function expandDemands(
  lines: { listingId: string; qty: number; start: Date; end: Date }[],
  components: Record<string, { resourceId: string; qty: number }[]>,
): Demand[] {
  return lines.flatMap((l) =>
    (components[l.listingId] ?? []).map((c) => ({
      resourceId: c.resourceId,
      qty: c.qty * l.qty,
      start: l.start,
      end: l.end,
    })),
  );
}

export interface DispatchProfile {
  includedKm: number;
  perKm: number;
  minimumFee: number;
  /** Delivery + collection = 2 trips. */
  trips: number;
  /** Imported flat amounts per city (gaming trailers); wins over the distance formula. */
  flatByCity?: Record<string, number> | undefined;
  /** Service radius in road km; past it there is no online price. null/undefined = no limit. */
  maxKm?: number | null | undefined;
}

/** Past the base's service radius: staff quote the travel instead. */
export class OutsideServiceArea extends Error {
  constructor() {
    super("That address is outside our online service area. Please call us for a travel quote.");
  }
}

/**
 * Customer delivery fee for one item from its dispatch location (city fee first, else distance).
 * `areas` = the address's place names, most specific first, so "Maple" beats "Vaughan".
 * A place not in the table (e.g. Toronto) pays the distance formula with the minimum as floor.
 */
export function deliveryFee(p: DispatchProfile, km: number, areas: string | string[] = []) {
  const flat = [areas]
    .flat()
    .map((a) => p.flatByCity?.[a.trim().toLowerCase()])
    .find((f) => f != null);
  if (flat != null) return flat;
  if (p.maxKm != null && km > p.maxKm) throw new OutsideServiceArea();
  const extra = Math.max(0, km - p.includedKm) * p.perKm * p.trips;
  // No free fallback: inside the included radius the customer still pays the base's minimum.
  return round(Math.max(extra, p.minimumFee));
}

export interface CommissionRule {
  vendorId?: string | undefined;
  categoryId?: string | undefined;
  regionId?: string | undefined;
  rate: number;
}

/** Most specific matching rule wins (vendor > category > region). Own inventory pays none. */
export function resolveCommission(
  rules: CommissionRule[],
  item: { vendorId: string; categoryId: string; regionId: string; ownInventory: boolean },
) {
  if (item.ownInventory) return 0;
  let best: CommissionRule | undefined;
  let bestScore = -1;
  for (const r of rules) {
    if (r.vendorId && r.vendorId !== item.vendorId) continue;
    if (r.categoryId && r.categoryId !== item.categoryId) continue;
    if (r.regionId && r.regionId !== item.regionId) continue;
    const score = (r.vendorId ? 4 : 0) + (r.categoryId ? 2 : 0) + (r.regionId ? 1 : 0);
    if (score > bestScore) [best, bestScore] = [r, score];
  }
  if (!best) throw new Error(`No commission rule for vendor ${item.vendorId}`);
  return best.rate;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** A supplier's price list by duration: `hourPrices[i]` = price for i+1 hours (partly started hours count). */
export interface PriceLadder {
  hourPrices: number[];
  /** Past the last hour on the list, up to 24 hours (one day / overnight). */
  dayPrice: number | null;
  /** Each further started day of a multi-day rental. */
  extraDayPrice?: number | null;
  /** Staff-set lengths (Admin → product): price for exactly that many minutes. Wins over the rest. */
  durations?: { minutes: number; price: number }[];
}

/** One rental's price for `hours`: the ladder when the listing has one, else per hour or flat. */
export function rentalPrice(
  l: { unit: string; price: number; ladder?: Partial<PriceLadder> | null | undefined },
  hours: number,
) {
  // Shortest staff-set length that covers the booking; past the longest, the usual rules below.
  const fit = [...(l.ladder?.durations ?? [])]
    .sort((a, b) => a.minutes - b.minutes)
    .find((d) => d.minutes >= hours * 60 - 1e-6);
  if (fit) return fit.price;
  const steps = l.ladder?.hourPrices;
  if (steps?.length) {
    const h = Math.max(1, Math.ceil(hours - 1e-9));
    if (h <= steps.length) return steps[h - 1]!;
    const day = l.ladder?.dayPrice ?? steps.at(-1)!;
    const days = Math.ceil(h / 24);
    return round(day + (days - 1) * (l.ladder?.extraDayPrice ?? day));
  }
  return l.unit === "hour" ? round(l.price * hours) : l.price;
}
