import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createAuthClient } from "better-auth/react";
import { emailOTPClient } from "better-auth/client/plugins";
import { useState, type FormEvent } from "react";
import { meta } from "@/components/site/PageHero";
import { Crumbs } from "@/components/site/iz";
import { getMyAccount } from "@/lib/account.functions";
import { money } from "@/lib/pricing";

const authClient = createAuthClient({ plugins: [emailOTPClient()] });

export const Route = createFileRoute("/account")({
  loader: () => getMyAccount(),
  head: () => ({
    meta: [
      ...meta("My bookings", "See your Game Zone Events bookings and payments.").meta,
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Account,
});

type Booking = Extract<Awaited<ReturnType<typeof getMyAccount>>, { state: "ok" }>["bookings"][0];

const STATUS: Record<string, string> = {
  pending_approval: "Waiting for our OK",
  awaiting_payment: "Payment due",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

const day = (d: string) =>
  new Date(d).toLocaleString("en-CA", {
    timeZone: "America/Toronto",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

function Account() {
  const res = Route.useLoaderData();
  const router = useRouter();
  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "My bookings"],
            ]}
          />
          <h1>My bookings</h1>
          <p className="lead">See your Game Zone Events bookings and payments.</p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap" style={{ maxWidth: 760 }}>
          {res.state === "offline" && (
            <div className="err-summary" role="alert">
              Accounts aren't available right now.
            </div>
          )}
          {res.state === "signed-out" &&
            (res.signInOpen ? (
              <SignIn done={() => router.invalidate()} />
            ) : (
              <section className="enq panel">
                <h3>Customer sign-in is coming soon</h3>
                <p>
                  Soon you'll be able to see your bookings and payments here. Until then, call (437)
                  775-6910 or email us and we'll look up your booking.
                </p>
              </section>
            ))}
          {res.state === "ok" && (
            <Bookings
              email={res.email}
              bookings={res.bookings}
              signOut={async () => {
                await authClient.signOut();
                await router.invalidate();
              }}
            />
          )}
        </div>
      </section>
    </>
  );
}

function SignIn({ done }: { done: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = sent
      ? await authClient.signIn.emailOtp({ email, otp: code.trim() })
      : await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
    setBusy(false);
    if (r.error) return setError(r.error.message ?? "Something went wrong. Try again.");
    if (sent) done();
    else setSent(true);
  }

  return (
    <form onSubmit={submit} className="enq panel" style={{ maxWidth: 460 }}>
      <div>
        <h3>Sign in</h3>
        <p className="muted">
          Use the email you booked with. We'll send you a 6-digit code — no password needed.
        </p>
      </div>
      <div className="field">
        <label htmlFor="acct-email">Email</label>
        <input
          id="acct-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          disabled={sent}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      {sent && (
        <div className="field">
          <label htmlFor="acct-code">Code from your email</label>
          <input
            id="acct-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
      )}
      {error && (
        <div className="err-summary" role="alert">
          {error}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Please wait…" : sent ? "Sign in" : "Email me a code"}
        </button>
        {sent && (
          <button
            type="button"
            className="text-sm underline"
            onClick={() => {
              setSent(false);
              setCode("");
              setError("");
            }}
          >
            Use a different email
          </button>
        )}
      </div>
    </form>
  );
}

function Bookings({
  email,
  bookings,
  signOut,
}: {
  email: string;
  bookings: Booking[];
  signOut: () => void;
}) {
  const now = new Date().toISOString();
  const upcoming = bookings.filter((b) => b.eventEnd >= now && b.status !== "cancelled").reverse(); // soonest first
  const past = bookings.filter((b) => !upcoming.includes(b));
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm muted">
          Signed in as <strong>{email}</strong>
        </p>
        <button type="button" className="text-sm underline" onClick={signOut}>
          Sign out
        </button>
      </div>
      {!bookings.length && (
        <p className="muted">
          No bookings under this email yet. Booked with a different email? Sign in with that one.
        </p>
      )}
      {upcoming.length > 0 && <List title="Upcoming" bookings={upcoming} />}
      {past.length > 0 && <List title="Past & cancelled" bookings={past} />}
    </div>
  );
}

function List({ title, bookings }: { title: string; bookings: Booking[] }) {
  return (
    <section>
      <h2 className="text-lg font-bold">{title}</h2>
      <ul className="mt-3 space-y-4">
        {bookings.map((b) => (
          <li key={b.id} className="enq panel">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{day(b.eventStart)}</p>
                <p className="text-sm muted">{b.address}</p>
              </div>
              <span className="rounded-full border px-3 py-1 text-xs font-semibold">
                {STATUS[b.status] ?? b.status}
              </span>
            </div>
            <ul className="mt-3 space-y-1 text-sm">
              {b.items.map((i, n) => (
                <li key={n} className="flex justify-between gap-3">
                  <span>
                    {i.qty > 1 && `${i.qty} × `}
                    {i.name}
                    {i.approval === "pending" && <span className="muted"> (pending)</span>}
                    {i.approval === "declined" && <span className="muted"> (not available)</span>}
                  </span>
                  <span>{money(i.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t pt-3 text-sm">
              <p className="flex justify-between font-semibold">
                <span>Total</span>
                <span>{money(b.total)}</span>
              </p>
              {b.payments.map((p) => (
                <p key={p.id} className="flex justify-between muted">
                  <span>
                    Paid {new Date(p.at).toLocaleDateString("en-CA", { dateStyle: "medium" })}
                    {p.method === "manual" ? "" : ` (${p.method})`}
                  </span>
                  <span>{money(p.amount)}</span>
                </p>
              ))}
              {b.status !== "cancelled" && b.total > b.amountPaid && (
                <p className="flex justify-between font-semibold">
                  <span>Balance due</span>
                  <span>{money(b.total - b.amountPaid)}</span>
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
