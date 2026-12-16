// Stripe's callback: the only thing that turns a Checkout payment into a confirmed booking.
// Signature-verified (never trust the body), and idempotent — markBookingPaid keys the
// payment row on (booking, reference), so a retried delivery records nothing twice.
import { createFileRoute } from "@tanstack/react-router";
import { markBookingPaid } from "@/server/booking.server";
import { withDb } from "@/server/db/client.server";
import { stripe } from "@/server/stripe.server";

const handle = async ({ request }: { request: Request }) => {
  const secret = process.env["STRIPE_WEBHOOK_SECRET"];
  const sig = request.headers.get("stripe-signature");
  if (!secret || !sig) return new Response("Stripe webhook not configured", { status: 503 });

  let event;
  try {
    event = await stripe().webhooks.constructEventAsync(await request.text(), sig, secret);
  } catch (e) {
    console.error("[stripe] bad signature", e);
    return new Response("Bad signature", { status: 400 });
  }

  if (event.type !== "checkout.session.completed") return Response.json({ ignored: event.type });
  const s = event.data.object;
  // The same Stripe account also serves the old WordPress site, so most sessions aren't
  // ours. No bookingId = someone else's payment: ignore it quietly, 200, no retries.
  const bookingId = s.metadata?.["bookingId"];
  if (!bookingId) return Response.json({ ignored: "not a Game Zone booking session" });
  const amount = (s.amount_total ?? 0) / 100;
  if (s.payment_status !== "paid" || amount <= 0) {
    console.error("[stripe] unusable session", s.id, s.payment_status, amount);
    return new Response("Nothing to record", { status: 400 });
  }
  const intentId = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id;

  try {
    await withDb((db) =>
      markBookingPaid(
        db,
        { bookingId, amount, reference: intentId ?? s.id },
        intentId ? { method: "stripe", intentId } : { method: "stripe" },
      ),
    );
  } catch (e) {
    // Don't swallow it: a 500 makes Stripe retry and shows up in the dashboard.
    console.error("[stripe] could not record payment for booking", bookingId, e);
    return new Response("Could not record payment", { status: 500 });
  }
  return Response.json({ ok: true });
};

export const Route = createFileRoute("/api/stripe/webhook")({
  server: { handlers: { POST: handle } },
});
