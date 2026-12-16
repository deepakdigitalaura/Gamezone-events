// Server-only: what every booking server function passes to createHold, and how its
// refusals turn into messages a customer can read.
import { ZodError } from "zod";
import { OutsideServiceArea } from "@/lib/booking-rules";
import { NotConnected } from "./db/client.server";
import { YARD_TBD } from "./db/seed";
import { BookingConflict, BookingRefused, PriceRefused, RouteConflict } from "./booking.server";
import {
  areasOf,
  driveMinutes,
  kmFrom,
  MapsNotConnected,
  NoDeliveryQuote,
  noQuote,
  OutsideOntario,
} from "./maps.server";

export const holdDeps = {
  kmFrom: async (base: string, event: string) => {
    if (base === YARD_TBD) throw new NoDeliveryQuote();
    return kmFrom(base, event).catch(noQuote);
  },
  // A failed lookup refuses the quote rather than falling back to the typed city.
  areasOf: (event: string) =>
    areasOf(event).catch((e: unknown) => {
      if (e instanceof OutsideOntario) throw e;
      return noQuote(e);
    }),
  driveMinutes,
  // ponytail: flips to a 15-min checkout hold once a Stripe key exists; the payment step itself is still to build.
  payNow: Boolean(process.env["STRIPE_SECRET_KEY"]),
};

/** `alternatives` = the refusal is a taken time or a route clash, so offers can help. */
export function holdError(e: unknown): { error: string; alternatives: boolean } {
  if (e instanceof NotConnected || e instanceof MapsNotConnected)
    return {
      error: "Online booking isn't connected yet. Please call or email us.",
      alternatives: false,
    };
  if (e instanceof NoDeliveryQuote)
    return {
      error:
        "We couldn't work out delivery to that address online. Please check it, or call us to book.",
      alternatives: false,
    };
  // 23P01 = the reservations exclusion constraint (a race lockAndCheck didn't catch).
  const pg = e as { code?: string; cause?: { code?: string } };
  if (e instanceof BookingConflict || (pg.cause ?? pg).code === "23P01")
    return {
      error: "Something you picked is already booked for that time. Try another time or date.",
      alternatives: true,
    };
  if (e instanceof RouteConflict) return { error: e.message, alternatives: true };
  if (
    e instanceof BookingRefused ||
    e instanceof PriceRefused ||
    e instanceof OutsideServiceArea ||
    e instanceof OutsideOntario
  )
    return { error: e.message, alternatives: false };
  if (e instanceof ZodError)
    return { error: e.issues[0]?.message ?? "Invalid booking details", alternatives: false };
  console.error("booking failed", e);
  return { error: "We couldn't place this booking. Please try again.", alternatives: false };
}
