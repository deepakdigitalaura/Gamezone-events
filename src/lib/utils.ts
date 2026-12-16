import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Wall-clock date + time in Ontario as an instant, whatever zone the visitor's device is in. */
export function torontoTime(date: string, time: string) {
  const asUtc = new Date(`${date}T${time}Z`);
  const wall = (tz: string) => new Date(asUtc.toLocaleString("en-US", { timeZone: tz })).getTime();
  return new Date(asUtc.getTime() + wall("UTC") - wall("America/Toronto"));
}

/** Inverse of torontoTime: an instant as Ontario wall-clock `{ date: "YYYY-MM-DD", time: "HH:mm" }`. */
export function torontoParts(at: Date) {
  // sv-SE formats as "2026-11-26 14:00:00".
  const [date, time] = at.toLocaleString("sv-SE", { timeZone: "America/Toronto" }).split(" ");
  return { date: date!, time: time!.slice(0, 5) };
}
