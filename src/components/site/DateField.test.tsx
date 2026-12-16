import { fireEvent, render, screen } from "@testing-library/react";
import { addDays, format, parseISO } from "date-fns";
import { describe, expect, it } from "vitest";

import { torontoParts } from "@/lib/utils";
import { DateField } from "./DateField";

const day = (iso: string) =>
  document.querySelector<HTMLButtonElement>(`[data-day="${parseISO(iso).toLocaleDateString()}"]`);

describe("DateField", () => {
  it("blocks past dates even when the caller passes no min", () => {
    const today = torontoParts(new Date()).date;
    const yesterday = format(addDays(parseISO(today), -1), "yyyy-MM-dd");
    // Pin the month to today's so yesterday may still be in view (it is unless today is the 1st).
    render(<DateField value={today} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button"));

    expect(day(today)?.disabled).toBe(false);
    const past = day(yesterday);
    if (past) expect(past.disabled).toBe(true);
  });
});
