// §18: "integration failure and recovery" — a dead DB/Maps connection must surface as a
// clear customer message (not a 500), and the booking conflict path must offer alternatives.
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { NotConnected } from "./db/client.server";
import { MapsNotConnected, NoDeliveryQuote } from "./maps.server";
import { BookingConflict, RouteConflict } from "./booking.server";
import { holdError } from "./hold-deps.server";

vi.spyOn(console, "error").mockImplementation(() => {});

describe("holdError", () => {
  it("DB or Maps down: tells the customer to call, no alternatives offered", () => {
    expect(holdError(new NotConnected())).toEqual({
      error: "Online booking isn't connected yet. Please call or email us.",
      alternatives: false,
    });
    expect(holdError(new MapsNotConnected())).toEqual({
      error: "Online booking isn't connected yet. Please call or email us.",
      alternatives: false,
    });
  });

  it("delivery quote failure: asks them to check the address", () => {
    expect(holdError(new NoDeliveryQuote())).toMatchObject({ alternatives: false });
  });

  it("a taken slot offers alternatives; a route conflict passes its message through", () => {
    expect(holdError(new BookingConflict(["t1"]))).toMatchObject({ alternatives: true });
    expect(holdError(new RouteConflict("too far"))).toEqual({
      error: "too far",
      alternatives: true,
    });
  });

  it("an unrecognized error is a generic retry message, not raw internals", () => {
    expect(holdError(new Error("boom"))).toEqual({
      error: "We couldn't place this booking. Please try again.",
      alternatives: false,
    });
  });

  it("zod validation errors surface their first issue", () => {
    const result = z
      .object({ name: z.string().min(1, "Name is required") })
      .safeParse({ name: "" });
    expect(holdError(result.error)).toMatchObject({
      error: "Name is required",
      alternatives: false,
    });
  });
});
