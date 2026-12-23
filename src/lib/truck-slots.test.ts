import { describe, expect, it } from "vitest";
import { slotTimes } from "./truck-slots";

const s = {
  startSlots: [],
  extraSlots: { "2027-01-02": ["21:00"] },
  packageSlots: { pkg3: ["12:00", "19:00", "21:00"] },
  hours: { open: "10:00", close: "00:00", step: 30 },
};

describe("slotTimes", () => {
  it("drops starts whose booking would run past closing", () => {
    // 3 h + 2 extra hours = 5 h; closing at midnight -> last start 19:00.
    expect(slotTimes(s, "2027-01-02", "pkg3", 300)).toEqual(["12:00", "19:00"]);
    expect(slotTimes(s, "2027-01-02", "pkg3", 180)).toEqual(["12:00", "19:00", "21:00"]);
    expect(slotTimes(s, "2027-01-02", "other", 300).at(-1)).toBe("19:00");
  });
});
