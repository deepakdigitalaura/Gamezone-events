// §13 automations are enqueued (outbox.server.ts) but nothing ever called dispatchDue in
// production — this is the scheduled trigger. Sends through Resend (email.server.ts) once its
// env vars are set; until then messages park in the admin retry queue.
// ponytail: Vercel Hobby plan only allows one cron run/day (vercel.json), so a due message
// can sit up to ~24h before this fires. Upgrade to Pro (or call this endpoint from an
// external scheduler) for sub-hourly dispatch once real-time reminders matter.
import { createFileRoute } from "@tanstack/react-router";
import { dispatchDue } from "@/server/outbox.server";
import { withDb } from "@/server/db/client.server";
import { emailEnabled, sendEmail } from "@/server/email.server";

async function stub(m: { id: string; kind: string; to: string }) {
  // No provider configured: throw so dispatchDue() retries, then parks the message as "failed"
  // in the admin retry queue. Returning normally would mark it sent and lose it.
  console.log(`[outbox] no sender configured; parking ${m.kind} for ${m.to} (${m.id})`);
  throw new Error("No email provider configured — set RESEND_API_KEY, then re-send from /admin");
}

const handle = async ({ request }: { request: Request }) => {
  const secret = process.env["CRON_SECRET"];
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await withDb((db) =>
    dispatchDue(db, emailEnabled() ? (m) => sendEmail(db, m) : stub),
  );
  return Response.json(result);
};

export const Route = createFileRoute("/api/cron/dispatch")({
  server: { handlers: { GET: handle, POST: handle } },
});
