// Server-only: turns an outbox message into an email and sends it through Resend's HTTPS API
// (plain fetch, so it runs on Vercel and Workers alike). Env is read per call, never at module
// scope. Nothing here decides *whether* to send — the outbox does; this only renders + delivers.
//
// Env: RESEND_API_KEY, EMAIL_FROM (e.g. "Game Zone Events <bookings@gamezoneevents.ca>"),
// EMAIL_TEAM (the bookings inbox), EMAIL_INFO (info@ — only for corporate/school/larger
// enquiries). Replies always go to EMAIL_TEAM.
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { bookingItems, bookings, listings, messages } from "./db/schema";

type Db = PgDatabase<PgQueryResultHKT>;
type Message = typeof messages.$inferSelect;

export const emailEnabled = () =>
  !!(process.env["RESEND_API_KEY"] && process.env["EMAIL_FROM"] && process.env["EMAIL_TEAM"]);

/** Owner-approved acknowledgement (Dec 14 handoff §2), used after every saved enquiry. */
export const ENQUIRY_ACK =
  "Thanks for reaching out! We've received your enquiry and will be in touch shortly. Enquiries received outside business hours may be answered the next business day. Larger event quotes are reviewed during business hours.";

const money = (n: number) => `$${n.toFixed(2)}`;
const when = (d: Date) =>
  d.toLocaleString("en-CA", {
    timeZone: "America/Toronto",
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const time = (d: Date) =>
  d.toLocaleTimeString("en-CA", {
    timeZone: "America/Toronto",
    hour: "numeric",
    minute: "2-digit",
  });

async function bookingSummary(db: Db, bookingId: string) {
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  if (!b) throw new Error(`Booking ${bookingId} not found`);
  const items = await db
    .select({ name: listings.name, qty: bookingItems.qty })
    .from(bookingItems)
    .innerJoin(listings, eq(bookingItems.listingId, listings.id))
    .where(eq(bookingItems.bookingId, bookingId));
  const ref = `GZE-${b.id.slice(0, 8).toUpperCase()}`;
  const balance = Math.max(0, b.total - b.amountPaid);
  const lines = [
    `Booking ${ref}`,
    `When: ${when(b.eventStart)} to ${time(b.eventEnd)}`,
    `Where: ${b.address}`,
    `Items: ${items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(", ")}`,
    `Total (incl. HST): ${money(b.total)}`,
    `Paid: ${money(b.amountPaid)}`,
    ...(balance > 0 ? [`Balance due on arrival, before gameplay: ${money(balance)}`] : []),
  ];
  return { b, ref, text: lines.join("\n") };
}

/** Subject and plain-text body. Plain text on purpose: nothing customer-typed is ever HTML. */
export async function render(db: Db, m: Message): Promise<{ subject: string; text: string }> {
  const p = m.payload as Record<string, unknown>;
  if (m.kind === "enquiry_ack")
    return { subject: "We've received your enquiry — Game Zone Events", text: ENQUIRY_ACK };
  if (m.kind === "enquiry_team") {
    const fields = Object.entries(p)
      .filter(([, v]) => v !== "" && v != null && !(Array.isArray(v) && !v.length))
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`);
    return {
      subject: `New enquiry (${String(p["step"] ?? "website")}) — ${String(p["name"] ?? "")}`,
      text: `A new enquiry was saved. It is in Admin → Leads.\n\n${fields.join("\n")}`,
    };
  }
  if (!m.bookingId) return { subject: `Game Zone Events: ${m.kind}`, text: JSON.stringify(p) };
  const { ref, text } = await bookingSummary(db, m.bookingId);
  const by: Record<string, [string, string]> = {
    request_received: [
      `Booking request received — ${ref}`,
      "We have your booking request. Our team reviews it and will be in touch shortly. This is not yet a confirmed booking.",
    ],
    payment_receipt: [
      `Payment receipt — ${ref}`,
      `We received your payment of ${money(Number(p["amount"] ?? 0))}. Your slot is held while our team reviews the booking. This receipt is not the final booking confirmation; that follows team approval.`,
    ],
    booking_confirmed: [
      `Your booking is confirmed — ${ref}`,
      "Your gaming session is confirmed. Our team plans to arrive before your start time for setup. Please have the agreed parking space clear and keep your event-day contact available by phone. If an unexpected delay occurs, we'll contact you promptly with an updated arrival time.",
    ],
    booking_rescheduled: [
      `Your booking has moved — ${ref}`,
      "Your booking has a new date or time.",
    ],
    booking_cancelled: [`Booking cancelled — ${ref}`, "Your booking has been cancelled."],
    payment_request: [
      `Your booking is ready for payment — ${ref}`,
      "Our team has reviewed your request. We'll send your secure payment link separately.",
    ],
    request_declined: [
      `About your booking request — ${ref}`,
      "Unfortunately we can't accept this request as asked. Our team will contact you about alternatives.",
    ],
  };
  const team: Record<string, string> = {
    payment_link_needed: "needs a payment link",
    partner_request: "has partner items to request",
    route_review: "needs a travel/route review",
    approval_reminder: "is waiting for approval",
    approval_escalation: "is still waiting for approval (overdue)",
  };
  if (m.to === "team" || m.to === "team+info")
    return {
      subject: `[Staff] ${ref} ${team[m.kind] ?? m.kind.replace(/_/g, " ")}`,
      text: `${text}\n\nOpen Admin to act on it.`,
    };
  const [subject, intro] = by[m.kind] ?? [
    `Update on your booking — ${ref}`,
    "There's an update on your booking.",
  ];
  return {
    subject,
    text: `${intro}\n\n${text}\n\nQuestions? Reply to this email or call 437-775-6910.`,
  };
}

/** The outbox `send` callback: throws on any failure so dispatchDue retries / parks it. */
export async function sendEmail(db: Db, m: Message) {
  const key = process.env["RESEND_API_KEY"];
  const from = process.env["EMAIL_FROM"];
  const teamInbox = process.env["EMAIL_TEAM"];
  if (!key || !from || !teamInbox) throw new Error("Email isn't set up yet (RESEND_API_KEY)");
  const info = process.env["EMAIL_INFO"];
  const to =
    m.to === "team"
      ? [teamInbox]
      : m.to === "team+info"
        ? [teamInbox, ...(info ? [info] : [])]
        : [m.to];
  const { subject, text } = await render(db, m);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      // A retried message (our DB update failed after a send) is not delivered twice.
      "Idempotency-Key": m.id,
    },
    body: JSON.stringify({ from, to, reply_to: teamInbox, subject, text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
