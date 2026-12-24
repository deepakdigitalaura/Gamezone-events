import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { LinkProblem } from "@/components/site/LinkProblem";
import { PageHero } from "@/components/site/PageHero";
import { getCustomerView, sendChangeRequest, startPayment } from "@/lib/links.functions";
import { money } from "@/lib/pricing";

export const Route = createFileRoute("/b/$token")({
  loader: ({ params }) => getCustomerView({ data: params.token }),
  head: () => ({
    meta: [
      { title: "Your booking | Game Zone Events" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: CustomerLink,
});

const when = (d: Date | string | null) =>
  d
    ? new Date(d).toLocaleString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "To be confirmed";
const label = (s: string) => s.replace(/_/g, " ");
const approvalText = { confirmed: "Confirmed", pending: "Pending", declined: "Not available" };

function CustomerLink() {
  const res = Route.useLoaderData();
  if (res.state !== "ok") return <LinkProblem state={res.state} />;
  const v = res.view;

  return (
    <>
      <PageHero
        eyebrow={v.kind === "booking" ? "Your booking" : "Your order"}
        title={`Status: ${label(v.status)}`}
        intro={
          v.kind === "booking"
            ? `${when(v.eventStart)} – ${when(v.eventEnd)} · ${v.address}`
            : v.promisedBy
              ? `Ready by ${when(v.promisedBy)} · ${label(v.fulfilment)}`
              : label(v.fulfilment)
        }
      />
      <div className="mx-auto grid max-w-3xl gap-6 px-4 py-10">
        <section className="panel p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {v.kind === "booking" ? `Invoice ${v.ref}` : "Items"}
            </h2>
            <button type="button" className="btn btn-ghost noprint" onClick={() => window.print()}>
              Print / save PDF
            </button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Game Zone Events · issued {new Date().toLocaleDateString()}
          </p>
          <ul className="mt-3 divide-y divide-border text-sm">
            {v.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3 py-2">
                <span>
                  {i.qty} × {i.name}
                  {"approval" in i && (
                    <span
                      className={`ml-2 text-xs ${i.approval === "confirmed" ? "text-success" : "text-muted-foreground"}`}
                    >
                      {approvalText[i.approval]}
                    </span>
                  )}
                  {"request" in i && i.request && (
                    <span className="block text-xs text-muted-foreground">“{i.request}”</span>
                  )}
                </span>
                <span>{i.lineTotal ? money(i.lineTotal) : "Quote pending"}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 grid gap-1 border-t border-border pt-3 text-sm">
            <Row k="Subtotal" v={v.subtotal} />
            {v.kind === "booking" && !!v.discount && <Row k="Discount" v={-v.discount} />}
            {v.kind === "booking" && !!v.delivery && <Row k="Delivery" v={v.delivery} />}
            {v.kind === "order" && !!v.shipping && <Row k="Shipping" v={v.shipping} />}
            <Row k="Tax" v={v.tax} />
            <Row k="Total" v={v.total} />
            <Row k="Paid" v={v.amountPaid} />
            <Row k="Balance" v={v.balance} bold />
          </dl>
          {v.balance > 0 && v.kind === "booking" && <PayButton />}
          {v.balance > 0 && v.kind === "order" && (
            <button className="btn btn-primary mt-4" disabled>
              Pay balance (online payment for store orders isn't connected yet)
            </button>
          )}
        </section>

        {v.kind === "booking" && (
          <section className="panel grid gap-1 p-6 text-sm">
            <h2 className="text-lg font-semibold">Before your event</h2>
            <p>Access notes for our crew: {v.accessNotes ?? "None yet. Tell us below."}</p>
            <p>Rental agreement: {v.agreementSigned ? "Signed" : "Not signed yet"}</p>
          </section>
        )}
        {v.kind === "order" && v.proofUrl && (
          <a className="btn btn-ghost w-fit" href={v.proofUrl} target="_blank" rel="noreferrer">
            View your proof
          </a>
        )}

        <div className="noprint">
          <ChangeRequest />
        </div>
      </div>
    </>
  );
}

/** Sends the customer to Stripe Checkout; the webhook, not the return trip, confirms it. */
function PayButton() {
  const { token } = Route.useParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Stripe sends the customer back here with ?paid=1 before the webhook may have landed.
  const justPaid =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).has("paid");
  return (
    <div className="mt-4 grid gap-2">
      {justPaid && (
        <p className="text-sm text-success" role="status">
          Payment received — thank you. This page updates within a minute of Stripe confirming it;
          don't pay again if the balance still shows.
        </p>
      )}
      <button
        className="btn btn-primary w-fit"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const res = await startPayment({ data: { token } });
          if (res.url) window.location.href = res.url;
          else {
            setError(res.error ?? "Something went wrong.");
            setBusy(false);
          }
        }}
      >
        {busy ? "Opening secure payment…" : "Pay now"}
      </button>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function ChangeRequest() {
  const { token } = Route.useParams();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; error?: string } | null>(null);
  if (res?.ok)
    return (
      <p className="panel p-6 text-sm" role="status">
        Request sent to our team. Nothing changes until we confirm it with you.
      </p>
    );
  return (
    <form
      className="panel grid gap-3 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setRes(await sendChangeRequest({ data: { token, message: msg } }));
        setBusy(false);
      }}
    >
      <label className="grid gap-1 text-sm">
        <span className="text-lg font-semibold">Need a change?</span>
        Time, address, items, access details…
        <textarea
          className="field min-h-24"
          required
          maxLength={2000}
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
        />
      </label>
      {res?.error && (
        <p className="text-sm text-destructive" role="alert">
          {res.error}
        </p>
      )}
      <button className="btn btn-primary w-fit" disabled={busy}>
        {busy ? "Sending…" : "Send request"}
      </button>
    </form>
  );
}

function Row({ k, v, bold }: { k: string; v: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : "text-muted-foreground"}`}>
      <dt>{k}</dt>
      <dd>{money(v)}</dd>
    </div>
  );
}
