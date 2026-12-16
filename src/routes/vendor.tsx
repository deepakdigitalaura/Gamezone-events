import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createAuthClient } from "better-auth/react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Clock,
  Inbox,
  Loader2,
  LogOut,
  MapPin,
  Pencil,
  Store,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { SignIn } from "@/components/admin/SignIn";
import { meta } from "@/components/site/PageHero";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Toaster } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { money } from "@/lib/pricing";
import { cn, torontoTime } from "@/lib/utils";
import {
  blockAvailabilityFn,
  getVendorDashboard,
  proposeDraftFn,
  unblockAvailabilityFn,
  vendorDecideItemFn,
} from "@/lib/vendor.functions";

const authClient = createAuthClient();

export const Route = createFileRoute("/vendor")({
  loader: () => getVendorDashboard(),
  head: () => ({
    meta: [
      ...meta("Vendor portal", "Game Zone Events partner area.").meta,
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Vendor,
});

type Loaded = Extract<Awaited<ReturnType<typeof getVendorDashboard>>, { state: "ok" }>;
type Result = { ok: boolean; error?: string };

const when = (
  iso: string,
  opts: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  },
) => new Date(iso).toLocaleString("en-CA", { timeZone: "America/Toronto", ...opts });

/** Runs a server action, toasts the outcome, and reloads the dashboard on success. */
function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function run(call: () => Promise<Result>, success: string) {
    setBusy(true);
    const r = await call().catch(() => ({ ok: false, error: "Something went wrong." }));
    setBusy(false);
    if (r.ok) {
      toast.success(success);
      await router.invalidate();
    } else toast.error(r.error ?? "Something went wrong.");
    return r.ok;
  }
  return { busy, run };
}

function Vendor() {
  const res = Route.useLoaderData();
  const router = useRouter();
  if (res.state === "not_connected")
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="text-3xl font-bold">Vendor portal</h1>
        <p className="mt-2 text-muted-foreground">Not connected yet.</p>
      </div>
    );
  if (res.state === "signed_out")
    return (
      <SignIn
        title="Vendor sign in"
        note="Game Zone Events partners only."
        onDone={() => router.invalidate()}
      />
    );

  return (
    <div className="min-h-screen bg-slate-50">
      <Toaster richColors />
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-10 border-b bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <h1 className="flex items-center gap-2 text-lg font-bold">
            <Store className="h-5 w-5 text-primary" /> Vendor portal
          </h1>
          <Button
            variant="ghost"
            size="sm"
            className="gap-2"
            onClick={() => authClient.signOut().then(() => router.invalidate())}
          >
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8">
        <Requests items={res.pendingItems} />
        <Availability resources={res.resources} blocks={res.blocks} />
        <Listings listings={res.listings} />
      </main>
    </div>
  );
}

function SectionTitle({
  icon: Icon,
  title,
  count,
}: {
  icon: typeof Store;
  title: string;
  count?: number;
}) {
  return (
    <h2 className="mb-4 flex items-center gap-2 text-xl font-bold">
      <Icon className="h-5 w-5 text-primary" /> {title}
      {count != null && (
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-sm text-primary">{count}</span>
      )}
    </h2>
  );
}

function Requests({ items }: { items: Loaded["pendingItems"] }) {
  const { busy, run } = useAction();
  return (
    <section aria-labelledby="requests">
      <SectionTitle icon={Inbox} title="Booking requests" count={items.length} />
      {!items.length ? (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-muted-foreground">
          No requests waiting for you.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((i) => (
            <li
              key={i.id}
              className="rounded-2xl border-l-4 border-amber-400 bg-white p-5 shadow-sm"
            >
              <p className="flex items-center gap-1 text-xs font-semibold uppercase text-amber-700">
                <Clock className="h-3.5 w-3.5" /> Waiting for your answer
              </p>
              <h3 className="mt-1 text-lg font-bold">
                {i.listingName} {i.qty > 1 && `× ${i.qty}`}
              </h3>
              <p className="mt-2 flex items-center gap-2 text-sm">
                <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
                {when(i.eventStart)} – {when(i.eventEnd, { hour: "numeric", minute: "2-digit" })}
              </p>
              <p className="mt-1 flex items-center gap-2 text-sm">
                <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" /> {i.address}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">For {i.customerName}</p>
              <div className="mt-4 flex gap-2">
                <Button
                  className="flex-1 gap-1"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => vendorDecideItemFn({ data: { itemId: i.id, approve: true } }),
                      "Approved",
                    )
                  }
                >
                  <Check className="h-4 w-4" /> Approve
                </Button>
                <Button
                  variant="outline"
                  className="flex-1 gap-1"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => vendorDecideItemFn({ data: { itemId: i.id, approve: false } }),
                      "Declined",
                    )
                  }
                >
                  <X className="h-4 w-4" /> Decline
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Days are Toronto calendar days, so the server (UTC) and any browser draw the same ones.
const TZ = "America/Toronto";
const torontoDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ }); // YYYY-MM-DD
/** A YYYY-MM-DD day as the local-midnight Date the calendar widget matches on. */
const pickerDate = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};
/** The picker's clicked day as YYYY-MM-DD (its local fields are the day meant). */
const ymdOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const nextDay = (ymd: string) => {
  const d = pickerDate(ymd);
  return ymdOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
};

/** Every Toronto day a block touches (its end is exclusive), as YYYY-MM-DD. */
function daysOf(from: string, to: string) {
  const out: string[] = [];
  for (let d = torontoDay(new Date(from)); torontoTime(d, "00:00") < new Date(to); d = nextDay(d))
    out.push(d);
  return out;
}

function Availability({
  resources,
  blocks,
}: {
  resources: Loaded["resources"];
  blocks: Loaded["blocks"];
}) {
  const { busy, run } = useAction();
  const today = pickerDate(torontoDay(new Date()));
  return (
    <section aria-labelledby="availability">
      <SectionTitle icon={CalendarDays} title="Availability" />
      <p className="mb-4 text-sm text-muted-foreground">
        Tap a day to mark an item unavailable; tap a red day again to open it back up.
      </p>
      {!resources.length ? (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-muted-foreground">
          No items are set up for you yet.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {resources.map((r) => {
            const mine = blocks.filter((b) => b.resourceId === r.id);
            const blocked = mine.flatMap((b) => daysOf(b.from, b.to)).map(pickerDate);
            return (
              <div key={r.id} className="rounded-2xl bg-white p-4 shadow-sm">
                <h3 className="flex items-center justify-between font-semibold">
                  {r.name}
                  {!r.active && (
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs">
                      Out of service
                    </span>
                  )}
                </h3>
                <Calendar
                  className={cn("mx-auto", busy && "pointer-events-none opacity-60")}
                  disabled={{ before: today }}
                  modifiers={{ blocked }}
                  modifiersClassNames={{
                    blocked:
                      "[&_button]:bg-red-500! [&_button]:text-white! [&_button]:hover:bg-red-600!",
                  }}
                  onDayClick={(day, m) => {
                    if (m["disabled"]) return;
                    const key = ymdOf(day);
                    const block = mine.find((b) => daysOf(b.from, b.to).includes(key));
                    if (block)
                      void run(
                        () => unblockAvailabilityFn({ data: { reservationId: block.id } }),
                        "Day opened up",
                      );
                    else
                      void run(
                        () =>
                          blockAvailabilityFn({
                            data: {
                              resourceId: r.id,
                              from: torontoTime(key, "00:00"),
                              to: torontoTime(nextDay(key), "00:00"),
                            },
                          }),
                        "Day blocked",
                      );
                  }}
                />
                <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="inline-block h-3 w-3 rounded bg-red-500" aria-hidden />{" "}
                  Unavailable
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

const STATUS: Record<Loaded["listings"][number]["status"], string> = {
  published: "bg-emerald-100 text-emerald-800",
  draft: "bg-slate-200 text-slate-700",
  unavailable: "bg-red-100 text-red-800",
};

function Listings({ listings }: { listings: Loaded["listings"] }) {
  const [editing, setEditing] = useState<Loaded["listings"][number]>();
  return (
    <section aria-labelledby="listings">
      <SectionTitle icon={Store} title="My listings" count={listings.length} />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {listings.map((l) => (
          <li key={l.id} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm">
            {l.images[0] ? (
              <img src={l.images[0]} alt={l.name} className="aspect-video w-full object-cover" />
            ) : (
              <div className="grid aspect-video place-items-center bg-slate-100 text-sm text-muted-foreground">
                No photo yet
              </div>
            )}
            <div className="flex flex-1 flex-col gap-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold">{l.name}</h3>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs capitalize",
                    STATUS[l.status],
                  )}
                >
                  {l.status}
                </span>
              </div>
              <p className="text-sm">
                <span className="font-semibold">{money(l.price)}</span>
                <span className="text-muted-foreground"> / {l.unit} · set by Game Zone</span>
              </p>
              {l.draft ? (
                <p className="mt-auto flex items-center gap-1 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
                  <Clock className="h-4 w-4" /> Your changes are waiting for review
                </p>
              ) : (
                <Button variant="outline" className="mt-auto gap-2" onClick={() => setEditing(l)}>
                  <Pencil className="h-4 w-4" /> Suggest changes
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(undefined)}>
        <DialogContent>
          {editing && <DraftForm listing={editing} onDone={() => setEditing(undefined)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function DraftForm({
  listing: l,
  onDone,
}: {
  listing: Loaded["listings"][number];
  onDone: () => void;
}) {
  const { busy, run } = useAction();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const images = String(f.get("images"))
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const ok = await run(
      () =>
        proposeDraftFn({
          data: { listingId: l.id, description: String(f.get("description")), images },
        }),
      "Sent for review",
    );
    if (ok) onDone();
  }
  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Suggest changes to {l.name}</DialogTitle>
        <DialogDescription>
          Game Zone reviews changes before they go live. Prices are set by Game Zone.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="description" className="font-semibold">
          Description
        </Label>
        <Textarea id="description" name="description" rows={6} defaultValue={l.description ?? ""} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="images" className="font-semibold">
          Photo links (one per line)
        </Label>
        <Textarea id="images" name="images" rows={3} defaultValue={l.images.join("\n")} />
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <AlertTriangle className="h-3.5 w-3.5" /> Nothing changes on the site until approved.
      </p>
      <Button type="submit" disabled={busy} className="w-full gap-2">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send for review
      </Button>
    </form>
  );
}
