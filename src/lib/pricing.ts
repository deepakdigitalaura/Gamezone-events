// Client-side estimate only. Production pricing must be recomputed server-side.
import { rentalPrice, type PriceLadder } from "./booking-rules";

export interface PricedLine {
  unitPrice: number;
  qty: number;
  unit: "hour" | "event" | "item";
  hours: number;
  packagePrice?: number | undefined;
  ladder?: PriceLadder | null | undefined;
}

export const TAX_RATE = 0.13; // Ontario HST — configurable per region in production
export const FREE_DELIVERY_KM = 25;
export const SURCHARGE_PER_KM = 2.5;
export const MIN_DELIVERY_FEE = 50; // never free; per-base value lives on the delivery base

export function lineTotal(l: PricedLine): number {
  if (l.packagePrice != null) return l.packagePrice;
  return round(rentalPrice({ ...l, price: l.unitPrice }, l.hours) * l.qty);
}

export function deliverySurcharge(distanceKm: number): number {
  const extra = Math.max(0, distanceKm - FREE_DELIVERY_KM) * SURCHARGE_PER_KM;
  return round(Math.max(extra, MIN_DELIVERY_FEE));
}

/** 10% bundle discount on partner items when a gaming truck is in the cart. */
export function bundleDiscount(partnerSubtotal: number, hasTruck: boolean): number {
  return hasTruck ? round(partnerSubtotal * 0.1) : 0;
}

/** `quoted` = the server's fee for the customer's real address; it wins over the km estimate. */
export function summarize(
  subtotal: number,
  partnerSubtotal: number,
  hasTruck: boolean,
  distanceKm: number,
  quoted?: number | null,
) {
  const discount = bundleDiscount(partnerSubtotal, hasTruck);
  // Nothing to deliver on an empty order (was showing $50 + HST on an empty cart).
  const delivery = subtotal <= 0 ? 0 : (quoted ?? deliverySurcharge(distanceKm));
  const taxable = subtotal - discount + delivery;
  const tax = round(taxable * TAX_RATE);
  return { subtotal, discount, delivery, tax, total: round(taxable + tax) };
}

const round = (n: number) => Math.round(n * 100) / 100;
export const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
