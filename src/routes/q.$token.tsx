import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { LinkProblem } from "@/components/site/LinkProblem";
import { PageHero } from "@/components/site/PageHero";
import { acceptQuoteFn, getQuoteView } from "@/lib/links.functions";
import { money } from "@/lib/pricing";

export const Route = createFileRoute("/q/$token")({
  loader: ({ params }) => getQuoteView({ data: params.token }),
  head: () => ({
    meta: [
      { title: "Your quote | Game Zone Events" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: QuotePage,
});

const statusText = {
  sent: "Waiting for your OK",
  accepted: "Accepted",
  superseded: "Replaced by a newer version",
} as Record<string, string>;

function QuotePage() {
  const res = Route.useLoaderData();
  const { token } = Route.useParams();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (res.state !== "ok") return <LinkProblem state={res.state} />;
  const q = res.view;

  const accept = async () => {
    setBusy(true);
    setError("");
    const r = await acceptQuoteFn({ data: token }).catch(() => ({
      ok: false,
      error: "Network problem. Please try again.",
    }));
    setBusy(false);
    if (!r.ok) return setError(r.error ?? "We couldn't save that.");
    await router.invalidate();
  };

  return (
    <>
      <PageHero
        eyebrow="Your quote"
        title={`Quote ${q.ref}`}
        intro={`Hi ${q.name}, status: ${statusText[q.status] ?? q.status}`}
      />
      <div className="mx-auto grid max-w-3xl gap-6 px-4 py-10">
        <section className="panel p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Items (version {q.version})</h2>
            <button type="button" className="btn btn-ghost noprint" onClick={() => window.print()}>
              Print / save PDF
            </button>
          </div>
          <ul className="mt-3 divide-y divide-border text-sm">
            {q.lines.map((l, n) => (
              <li key={n} className="flex justify-between gap-3 py-2">
                <span>
                  {l.qty} × {l.name}
                </span>
                <span>{money(l.qty * l.price)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 grid gap-1 border-t border-border pt-3 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <dt>Subtotal</dt>
              <dd>{money(q.subtotal)}</dd>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <dt>Tax</dt>
              <dd>{money(q.tax)}</dd>
            </div>
            <div className="flex justify-between font-semibold">
              <dt>Total</dt>
              <dd>{money(q.total)}</dd>
            </div>
          </dl>
          {q.note && <p className="mt-4 text-sm">{q.note}</p>}
          {q.status === "sent" && (
            <div className="noprint mt-4">
              <button className="btn btn-primary" disabled={busy} onClick={accept}>
                {busy ? "Saving…" : "Accept this quote"}
              </button>
              <p className="mt-2 text-xs text-muted-foreground">
                Accepting doesn't charge you. Our team then confirms the date and sends your payment
                link.
              </p>
            </div>
          )}
          {q.status === "accepted" && (
            <p className="mt-4 text-sm text-success">
              Thanks — you accepted on {new Date(q.acceptedAt!).toLocaleDateString()}. We'll send
              your payment link next.
            </p>
          )}
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
        </section>
      </div>
    </>
  );
}
