/** Rental lengths customers can pick. 24 h and up = overnight / multi-day. */
export const DURATIONS = [2, 3, 4, 5, 6, 8, 10, 12, 24, 48, 72, 96, 120];

/** From this many hours a booking is overnight / multi-day: partner rentals only. */
export const MULTI_DAY_HOURS = 24;

export const durationLabel = (h: number) =>
  h % 1
    ? `${Math.floor(h) ? `${Math.floor(h)} hr ` : ""}${Math.round((h % 1) * 60)} min`
    : h < MULTI_DAY_HOURS
      ? `${h} hours`
      : h === MULTI_DAY_HOURS
        ? "Overnight (24 hours)"
        : `${h / 24} days`;
