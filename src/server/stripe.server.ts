// Server-only: Stripe Checkout. The secret key is read per request (Workers inject env at
// request time) and never reaches the client — the browser only gets the hosted Checkout URL.
// Payment is confirmed by the webhook (api/stripe/webhook.ts), never by the browser coming
// back to the success URL: markBookingPaid is the only thing that confirms a booking.
import Stripe from "stripe";
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { bookings } from "./db/schema";
import { checkoutOptions, round } from "./booking.server";
import { daysUntil } from "@/lib/truck-pricing";
import { torontoParts } from "@/lib/utils";
import { bookingIdForToken, issueLink } from "./links.server";

type Db = PgDatabase<PgQueryResultHKT>;

export const stripeEnabled = () => !!process.env["STRIPE_SECRET_KEY"];

/** A fresh client per call: on Workers the key only exists inside a request. */
export function stripe() {
  const key = process.env["STRIPE_SECRET_KEY"];
  if (!key) throw new Error("Stripe isn't set up yet");
  return new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
}

/**
 * What this booking owes right now: the deposit while nothing is paid, the rest afterwards.
 * `depositDue` is 0 or equal to `total` on a full-payment booking, so both plans fall out
 * of the same two lines.
 */
export function dueNow(b: { total: number; amountPaid: number; depositDue: number }) {
  const first = b.depositDue > 0 ? Math.min(b.depositDue, b.total) : b.total;
  return round((b.amountPaid >= first ? b.total : first) - b.amountPaid);
}

/**
 * Starts Checkout for the booking behind a customer link. The amount comes from the booking
 * row, never from the client. Returns the hosted Checkout URL.
 */
export async function startCheckout(db: Db, token: string, origin: string) {
  const bookingId = await bookingIdForToken(db, token);
  if (!bookingId) return { error: "This link has expired." as const };
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b) return { error: "We couldn't find that booking." as const };
  if (b.status !== "awaiting_payment" && b.status !== "confirmed")
    return { error: `This booking is ${b.status.replace(/_/g, " ")} and can't be paid online.` };
  const amount = dueNow(b);
  if (amount <= 0) return { error: "Nothing left to pay — thank you!" as const };
  // The early full-payment saving needs the payment itself to be early enough, too.
  if (b.earlySaving > 0 && b.amountPaid === 0) {
    const { earlyPayment } = await checkoutOptions(db);
    const today = torontoParts(new Date()).date;
    if (daysUntil(torontoParts(b.eventStart).date, today) < earlyPayment.days)
      return {
        error:
          "The early full-payment saving on this booking has lapsed. Please call us and we'll update your total.",
      };
  }

  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    // Stripe emails its own receipt; we match the payment back by metadata, not by email.
    client_reference_id: b.id,
    metadata: { bookingId: b.id },
    payment_intent_data: { metadata: { bookingId: b.id } },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "cad",
          unit_amount: Math.round(amount * 100),
          product_data: {
            name:
              amount < b.total ? "Game Zone Events booking — deposit" : "Game Zone Events booking",
          },
        },
      },
    ],
    success_url: `${origin}/b/${token}?paid=1`,
    cancel_url: `${origin}/b/${token}`,
  });
  if (!session.url) throw new Error("Stripe returned no Checkout URL");
  return { url: session.url };
}

/**
 * Checkout for a customer still on the booking wizard: mints their own booking link first,
 * so the hosted Checkout returns them to the same page staff would have emailed them.
 */
export async function checkoutForBooking(db: Db, bookingId: string, origin: string) {
  const token = await issueLink(db, { bookingId }, "customer");
  return startCheckout(db, token, origin);
}

/** Refunds part of a Checkout payment. Old rows keyed by session id are refunded in Stripe's dashboard. */
export async function refundStripe(reference: string, cents: number, idempotencyKey: string) {
  if (!reference.startsWith("pi_"))
    throw new Error("This payment has no Stripe payment id; refund it in the Stripe dashboard");
  const r = await stripe().refunds.create(
    { payment_intent: reference, amount: cents },
    { idempotencyKey },
  );
  return r.id;
}
