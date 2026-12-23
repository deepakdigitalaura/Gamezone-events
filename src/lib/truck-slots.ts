import type { TruckSettings } from "./truck-pricing";

const toMin = (hm: string) => {
  const [h, m] = hm.split(":").map(Number) as [number, number];
  return h * 60 + m;
};
/** Closing "00:00" means midnight at the end of the day. */
export const closeMin = (hm: string) => (hm === "00:00" ? 24 * 60 : toMin(hm));
const toHm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Every `step` minutes from `open` whose `minutes`-long party still ends by `close`. */
export function gridTimes(hours: NonNullable<TruckSettings["hours"]>, minutes: number) {
  const out: string[] = [];
  for (let t = toMin(hours.open); t + minutes <= closeMin(hours.close); t += hours.step)
    out.push(toHm(t));
  return out;
}

/**
 * Start times offered for a package of `minutes` on `date` ("YYYY-MM-DD"): the package's own
 * times, else the opening-hours grid when set, else the daily list; plus that date's extras.
 * Clashes with bookings (length + buffer) are filtered later by the availability check.
 */
export function slotTimes(
  s: Pick<TruckSettings, "startSlots" | "extraSlots" | "packageSlots" | "hours">,
  date: string,
  listingId: string,
  minutes: number,
) {
  const own = s.packageSlots?.[listingId];
  const daily = own?.length ? own : s.hours ? gridTimes(s.hours, minutes) : s.startSlots;
  // Nothing that would run past closing (matters for long bookings with extra hours).
  const fits = (t: string) => !s.hours || toMin(t) + minutes <= closeMin(s.hours.close);
  return [...new Set([...daily, ...(s.extraSlots[date] ?? [])])].filter(fits).sort();
}

/** "13:30" -> "1:30 PM". */
export function slotLabel(hm: string) {
  const [h, m] = hm.split(":").map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}
