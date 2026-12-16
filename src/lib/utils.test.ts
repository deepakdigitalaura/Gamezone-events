import { expect, it } from "vitest";
import { torontoParts, torontoTime } from "./utils";

it("reads booking times as Ontario time on both sides of DST", () => {
  expect(torontoTime("2026-11-21", "14:00").toISOString()).toBe("2026-11-21T19:00:00.000Z");
  expect(torontoTime("2026-07-04", "14:00").toISOString()).toBe("2026-07-04T18:00:00.000Z");
});

it("torontoParts undoes torontoTime, summer and winter", () => {
  for (const [date, time] of [
    ["2026-07-01", "14:00"],
    ["2026-11-26", "00:30"],
    ["2026-12-31", "23:45"],
  ] as const)
    expect(torontoParts(torontoTime(date, time))).toEqual({ date, time });
});
