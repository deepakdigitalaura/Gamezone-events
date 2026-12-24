// Admin → Trailer checkout: coupons, start times / deposit, time blocks, checkout options,
// add-on rules and package details.
// Every save goes through a staff-only server function; the server validates it again.
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Ban,
  Clock,
  Gift,
  Package,
  Plus,
  Settings2,
  Timer,
  TicketPercent,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/pricing";
import { LEAD_STAGES, SUPPLIER_STATUSES } from "@/lib/truck-pricing";
import { gridTimes, slotLabel } from "@/lib/truck-slots";
import {
  blockTruckTime,
  getTruckAdmin,
  saveTruckAddonRules,
  saveLeadStage,
  saveLeadSupplier,
  saveTruckBuffer,
  saveTruckCheckout,
  saveTruckCoupon,
  saveTruckListingDetails,
  saveTruckSlots,
  unblockTruckTime,
} from "@/lib/truck.functions";
import { createQuoteFn } from "@/lib/admin.functions";
import { torontoParts, torontoTime } from "@/lib/utils";

type Data = Extract<Awaited<ReturnType<typeof getTruckAdmin>>, { ok: true }>["data"];
type Coupon = Data["coupons"][number];
type Result = { ok: true } | { ok: false; error: string };

const TZ = "America/Toronto";
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: TZ,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const today = () => torontoParts(new Date()).date;
const network = { ok: false as const, error: "Network problem. Please try again." };

export type TruckSection =
  "leads" | "coupons" | "times" | "buffers" | "checkout" | "addons" | "packages";

export function TruckPanels({ section }: { section: TruckSection }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = () =>
    getTruckAdmin()
      .catch(() => network)
      .then((r) => (r.ok ? setData(r.data) : setError(r.error)));
  useEffect(() => {
    void load();
  }, []);
  if (error) return <p className="text-destructive">{error}</p>;
  if (!data) return <p className="text-muted-foreground">Loading…</p>;
  return (
    <div className="space-y-10">
      {section === "leads" && (
        <>
          <p className="text-sm">
            <a
              href="/booking-gaming-trailer?staff=1"
              className="font-semibold text-primary underline"
            >
              New phone booking
            </a>{" "}
            opens the customer checkout in staff mode: the 4-hour package, any start time and no
            minimum notice. Availability is still checked.
          </p>
          <LeadsPanel leads={data.leads} onDone={load} />
        </>
      )}
      {section === "coupons" && <CouponsPanel coupons={data.coupons} onDone={load} />}
      {section === "times" && (
        <SlotsPanel settings={data.settings} packages={data.packages} onDone={load} />
      )}
      {section === "buffers" && (
        <>
          <BuffersPanel resources={data.resources} onDone={load} />
          <BlocksPanel blocks={data.blocks} resources={data.resources} onDone={load} />
        </>
      )}
      {section === "checkout" && <CheckoutPanel checkout={data.checkout} onDone={load} />}
      {section === "addons" && (
        <AddonRulesPanel rules={data.settings.addons} listings={data.listings} onDone={load} />
      )}
      {section === "packages" && <DetailsPanel listings={data.listings} onDone={load} />}
    </div>
  );
}

/** Inside the product editor: this product's coupons and time blocks. */
export function ProductExtras({
  listingId,
  resourceId,
}: {
  listingId: string;
  resourceId: string | null;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = () =>
    getTruckAdmin()
      .catch(() => network)
      .then((r) => (r.ok ? setData(r.data) : setError(r.error)));
  useEffect(() => {
    void load();
  }, []);
  if (error) return <p className="text-destructive">{error}</p>;
  if (!data) return <p className="text-muted-foreground">Loading coupons and blocks…</p>;
  const res = data.resources.filter((r) => r.id === resourceId);
  return (
    <div className="space-y-10">
      {res.length ? (
        <BlocksPanel
          blocks={data.blocks.filter((b) => b.resourceId === resourceId)}
          resources={res}
          onDone={load}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Save the booking settings once to turn on time blocks for this product.
        </p>
      )}
      <CouponsPanel
        coupons={data.coupons.filter((c) => c.listingIds.includes(listingId))}
        listingId={listingId}
        onDone={load}
      />
    </div>
  );
}

function Panel({
  icon: Icon,
  title,
  tip,
  children,
}: {
  icon: typeof Clock;
  title: string;
  tip: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </span>
        {title}
      </h2>
      <p className="text-sm text-muted-foreground">{tip}</p>
      {children}
    </section>
  );
}

function L({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`grid gap-1 text-sm ${className}`}>
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

function useSave(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (call: () => Promise<Result>, ok: string) => {
    setBusy(true);
    setError("");
    const r = await call().catch(() => network);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    toast.success(ok);
    onDone();
    return true;
  };
  return { busy, error, run };
}

// ---- Leads (abandoned checkouts)

type Lead = Data["leads"][number];

function LeadsPanel({ leads, onDone }: { leads: Lead[]; onDone: () => void }) {
  const { busy, run } = useSave(onDone);
  const [openId, setOpenId] = useState<string | null>(null);
  // Looked up from fresh data, so a new quote version shows right after saving.
  const open = leads.find((l) => l.id === openId) ?? null;
  return (
    <Panel
      icon={Users}
      title="Leads"
      tip="Every visitor who entered contact info in the booking flow (even if they never finished), plus quote requests from the Schools, Corporate & Groups page. Newest first."
    >
      {leads.length === 0 ? (
        <p className="text-sm text-muted-foreground">No leads yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3">Name</th>
                <th className="p-3">Contact</th>
                <th className="p-3">City</th>
                <th className="p-3">Step</th>
                <th className="p-3">First seen</th>
                <th className="p-3">Updated</th>
                <th className="p-3">Status</th>
                <th className="p-3">Stage</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} className="border-t border-border">
                  <td className="p-3 font-medium">{l.name}</td>
                  <td className="p-3 text-muted-foreground">
                    <a href={`tel:${l.phone}`} className="hover:underline">
                      {l.phone}
                    </a>
                    {" · "}
                    <a href={`mailto:${l.email}`} className="hover:underline">
                      {l.email}
                    </a>
                  </td>
                  <td className="p-3">{l.city}</td>
                  <td className="p-3">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">
                      {l.step}
                    </span>
                  </td>
                  <td className="p-3 text-muted-foreground">{when(l.createdAt)}</td>
                  <td className="p-3 text-muted-foreground">{when(l.updatedAt)}</td>
                  <td className="p-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${l.bookingId ? "bg-emerald-100 text-emerald-800" : l.step === "group quote" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800"}`}
                    >
                      {l.bookingId
                        ? "Booked"
                        : l.step === "group quote"
                          ? "Group quote"
                          : "Abandoned"}
                    </span>
                  </td>
                  <td className="p-3">
                    <select
                      aria-label={`Stage for ${l.name}`}
                      value={l.stage}
                      disabled={busy}
                      onChange={(e) =>
                        void run(
                          () =>
                            saveLeadStage({
                              data: {
                                id: l.id,
                                stage: e.target.value as (typeof LEAD_STAGES)[number],
                              },
                            }),
                          "Stage saved",
                        )
                      }
                      className="rounded-lg border border-border bg-background px-2 py-1 text-xs font-semibold capitalize"
                    >
                      {LEAD_STAGES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 text-right">
                    <Button variant="outline" size="sm" onClick={() => setOpenId(l.id)}>
                      Details
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <div className="panel space-y-2 p-5">
          <div className="flex items-center justify-between">
            <p className="font-semibold">{open.name}'s progress</p>
            <Button variant="ghost" size="sm" onClick={() => setOpenId(null)}>
              Close
            </Button>
          </div>
          <dl className="grid gap-x-6 gap-y-2 border-b border-border/60 pb-3 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-3 sm:block">
              <dt className="text-muted-foreground">Phone</dt>
              <dd className="font-medium">{open.phone}</dd>
            </div>
            <div className="flex justify-between gap-3 sm:block">
              <dt className="text-muted-foreground">Email</dt>
              <dd className="font-medium">{open.email}</dd>
            </div>
            <div className="flex justify-between gap-3 sm:block">
              <dt className="text-muted-foreground">City (contact form)</dt>
              <dd className="font-medium">{open.city}</dd>
            </div>
            <div className="flex justify-between gap-3 sm:block">
              <dt className="text-muted-foreground">First seen</dt>
              <dd className="font-medium">{when(open.createdAt)}</dd>
            </div>
            <div className="flex justify-between gap-3 sm:block">
              <dt className="text-muted-foreground">Last updated</dt>
              <dd className="font-medium">{when(open.updatedAt)}</dd>
            </div>
            <div className="flex justify-between gap-3 sm:block">
              <dt className="text-muted-foreground">Booking</dt>
              <dd className="font-medium">
                {open.bookingId ? `#${open.bookingId.slice(0, 8)}` : "Not booked"}
              </dd>
            </div>
          </dl>
          <LeadProgress lead={open} />
          <SupplierBox key={open.id} lead={open} onDone={onDone} />
          <QuoteBox lead={open} onDone={onDone} />
        </div>
      )}
    </Panel>
  );
}

/** Partner request: supplier's answer, how long they hold the item, and what it costs us. */
function SupplierBox({ lead, onDone }: { lead: Lead; onDone: () => void }) {
  const { busy, error, run } = useSave(onDone);
  const [status, setStatus] = useState(lead.supplierStatus);
  // datetime-local wants local "YYYY-MM-DDTHH:mm".
  const local = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  };
  const [hold, setHold] = useState(local(lead.holdExpiresAt));
  const [cost, setCost] = useState(lead.supplierCost == null ? "" : String(lead.supplierCost));
  const expired = lead.holdExpiresAt && new Date(lead.holdExpiresAt) < new Date();
  return (
    <div className="space-y-3 border-t border-border/60 pt-3">
      <p className="font-semibold">Partner request</p>
      {expired && lead.supplierStatus === "accepted" && (
        <p className="text-sm font-semibold text-destructive">
          Supplier hold expired {when(lead.holdExpiresAt!)} — ask them again.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <L label="Supplier answer">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-border bg-background px-2 py-2 text-sm capitalize"
          >
            {SUPPLIER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </L>
        <L label="Hold expires">
          <Input type="datetime-local" value={hold} onChange={(e) => setHold(e.target.value)} />
        </L>
        <L label="Supplier cost ($)">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
          />
        </L>
      </div>
      <Button
        variant="outline"
        disabled={busy}
        onClick={() =>
          void run(
            () =>
              saveLeadSupplier({
                data: {
                  id: lead.id,
                  supplierStatus: status as (typeof SUPPLIER_STATUSES)[number],
                  holdExpiresAt: hold ? new Date(hold).toISOString() : null,
                  supplierCost: cost === "" ? null : Number(cost),
                },
              }),
            "Partner request saved",
          )
        }
      >
        Save partner request
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Quote versions for one lead: history plus a form that sends the next version. */
function QuoteBox({ lead, onDone }: { lead: Lead; onDone: () => void }) {
  const blank = { name: "", qty: 1, price: 0 };
  const [lines, setLines] = useState([blank]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const accepted = lead.quotes.some((q) => q.status === "accepted");
  const set = (i: number, patch: Partial<typeof blank>) =>
    setLines(lines.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const send = async () => {
    setBusy(true);
    setError("");
    const r = await createQuoteFn({
      data: { leadId: lead.id, lines: lines.filter((l) => l.name.trim()), note },
    }).catch(() => network);
    setBusy(false);
    if (!r.ok) return setError(r.error ?? "Couldn't save that quote.");
    setLink(r.url ?? "");
    setLines([blank]);
    setNote("");
    toast.success(`Quote v${r.version} saved`);
    onDone();
  };
  return (
    <div className="space-y-3 border-t border-border/60 pt-3">
      <p className="font-semibold">Quotes</p>
      {lead.quotes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No quote sent yet.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {lead.quotes.map((q) => (
            <li key={q.id} className="flex flex-wrap justify-between gap-2">
              <span>
                v{q.version} · {q.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}
              </span>
              <span>
                {money(q.total)} ·{" "}
                <b className={q.status === "accepted" ? "text-success" : undefined}>
                  {q.status === "accepted" ? `accepted ${when(q.acceptedAt!)}` : q.status}
                </b>
              </span>
            </li>
          ))}
        </ul>
      )}
      {link && (
        <p className="text-sm">
          Send this link to the customer (shown once):{" "}
          <Input readOnly value={link} onFocus={(e) => e.target.select()} className="mt-1" />
        </p>
      )}
      {accepted ? (
        <p className="text-sm text-muted-foreground">
          Accepted — the payment link for this lead's booking is now allowed.
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            New version {lead.quotes.length + 1} (replaces the open one; prices before tax)
          </p>
          {lines.map((l, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <Input
                aria-label="Item"
                placeholder="Item"
                value={l.name}
                onChange={(e) => set(i, { name: e.target.value })}
                className="min-w-0 flex-1"
              />
              <Input
                aria-label="Qty"
                type="number"
                min={1}
                value={l.qty}
                onChange={(e) => set(i, { qty: Number(e.target.value) })}
                className="w-20"
              />
              <Input
                aria-label="Price each"
                type="number"
                min={0}
                step="0.01"
                value={l.price}
                onChange={(e) => set(i, { price: Number(e.target.value) })}
                className="w-28"
              />
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setLines([...lines, blank])}>
            Add line
          </Button>
          <Input
            aria-label="Note to customer"
            placeholder="Note to customer (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button size="sm" disabled={busy || !lines.some((l) => l.name.trim())} onClick={send}>
            {busy ? "Saving…" : `Save quote v${lead.quotes.length + 1}`}
          </Button>
        </div>
      )}
    </div>
  );
}

const PROGRESS_LABELS: Record<string, string> = {
  city: "City",
  date: "Event date",
  time: "Start time",
  pkgId: "Package",
  addons: "Add-ons",
  upgrades: "Upgrades",
  address: "Delivery address",
  notes: "Delivery notes",
  travelFee: "Travel fee",
  paymentPlan: "Payment plan",
  coupon: "Coupon",
  orgType: "Group type",
  org: "Organization",
  guests: "Participants",
  duration: "Event length (hours)",
  message: "Message",
};
const fmtVal = (v: unknown): string => {
  if (v == null || v === "") return "—";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "none";
  if (typeof v === "number") return String(v);
  return String(v);
};

function LeadProgress({ lead }: { lead: Lead }) {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(lead.data) as Record<string, unknown>;
  } catch {
    // fall through to raw text below
  }
  const keys = Object.keys(parsed);
  if (keys.length === 0) {
    return <p className="text-sm text-muted-foreground">No progress details saved.</p>;
  }
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {keys.map((k) => (
        <div key={k} className="flex justify-between gap-3 border-b border-border/60 py-1 sm:block">
          <dt className="text-muted-foreground">{PROGRESS_LABELS[k] ?? k}</dt>
          <dd className="font-medium">{fmtVal(parsed[k])}</dd>
        </div>
      ))}
    </dl>
  );
}

// ---- Coupons

const SCOPES = [
  { id: "all", label: "Everything", categoryIds: [] as string[] },
  { id: "packages", label: "Trailer packages only", categoryIds: ["truck-packages"] },
  { id: "addons", label: "Add-ons only", categoryIds: ["truck-addons"] },
];
const scopeOf = (c: { categoryIds: string[] }) =>
  SCOPES.find((s) => s.categoryIds.join() === c.categoryIds.join())?.id ?? "all";

function CouponsPanel({
  coupons,
  listingId,
  onDone,
}: {
  coupons: Coupon[];
  /** Set inside the product editor: new coupons apply to this product only. */
  listingId?: string;
  onDone: () => void;
}) {
  const [editing, setEditing] = useState<Coupon | "new" | null>(null);
  const { busy, run } = useSave(onDone);
  return (
    <Panel
      icon={TicketPercent}
      title="Coupons"
      tip="Customers type the code at checkout. Uses count held, waiting and confirmed bookings, so the last use can't be taken twice."
    >
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">Code</th>
              <th className="p-3">Discount</th>
              <th className="p-3">Rules</th>
              <th className="p-3">Uses</th>
              <th className="p-3">Given</th>
              <th className="p-3">Status</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {coupons.map((c) => (
              <tr key={c.code} className="border-t border-border">
                <td className="p-3 font-mono font-semibold">{c.code}</td>
                <td className="p-3">{c.kind === "fixed" ? money(c.amount) : `${c.amount}%`} off</td>
                <td className="p-3 text-muted-foreground">
                  {[
                    c.listingIds.length
                      ? `${c.listingIds.length} product${c.listingIds.length > 1 ? "s" : ""}`
                      : SCOPES.find((s) => s.id === scopeOf(c))!.label,
                    c.fullPaymentOnly && "full payment only",
                    c.weekdays.length && `events on ${c.weekdays.map((d) => DAYS[d]).join("/")}`,
                    c.excludedDates.length && `${c.excludedDates.length} excluded dates`,
                    c.customerEmail && `only ${c.customerEmail}`,
                    c.stacksWithEarly && "stacks with early saving",
                    c.minSubtotal > 0 && `min ${money(c.minSubtotal)}`,
                    c.perCustomerLimit && `${c.perCustomerLimit} per customer`,
                    c.endsAt &&
                      `ends ${new Date(c.endsAt).toLocaleDateString("en-CA", { timeZone: TZ })}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </td>
                <td className="p-3">
                  {c.uses}
                  {c.usageLimit ? ` / ${c.usageLimit}` : ""}
                </td>
                <td className="p-3">{money(c.discountGiven)}</td>
                <td className="p-3">
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => saveTruckCoupon({ data: { ...couponData(c), active: !c.active } }),
                        c.active ? `${c.code} turned off` : `${c.code} turned on`,
                      )
                    }
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}
                    title={c.active ? "Turn off" : "Turn on"}
                  >
                    {c.active ? "Active" : "Off"}
                  </button>
                </td>
                <td className="p-3 text-right">
                  <Button variant="outline" size="sm" onClick={() => setEditing(c)}>
                    Edit
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing ? (
        <CouponForm
          coupon={editing === "new" ? null : editing}
          listingId={listingId}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            onDone();
          }}
        />
      ) : (
        <Button variant="outline" className="gap-2" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" /> New coupon
        </Button>
      )}
    </Panel>
  );
}

const couponData = (c: Coupon) => ({
  code: c.code,
  kind: c.kind as "fixed" | "percent",
  amount: c.amount,
  startsAt: c.startsAt,
  endsAt: c.endsAt,
  minSubtotal: c.minSubtotal,
  fullPaymentOnly: c.fullPaymentOnly,
  usageLimit: c.usageLimit,
  perCustomerLimit: c.perCustomerLimit,
  listingIds: c.listingIds,
  categoryIds: c.categoryIds,
  active: c.active,
  weekdays: c.weekdays,
  excludedDates: c.excludedDates,
  stacksWithEarly: c.stacksWithEarly,
  customerEmail: c.customerEmail,
});

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function CouponForm({
  coupon: c,
  listingId,
  onClose,
  onDone,
}: {
  coupon: Coupon | null;
  listingId?: string | undefined;
  onClose: () => void;
  onDone: () => void;
}) {
  const { busy, error, run } = useSave(onDone);
  const day = (iso: string | null) => (iso ? torontoParts(new Date(iso)).date : "");
  return (
    <form
      className="panel grid gap-4 p-5 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const s = (k: string) => String(f.get(k) ?? "").trim();
        const n = (k: string) => (s(k) ? Number(s(k)) : null);
        const scope = SCOPES.find((x) => x.id === (s("scope") || "all"))!;
        const listingIds = listingId
          ? [...new Set([...(c?.listingIds ?? []), listingId])]
          : (c?.listingIds ?? []);
        void run(
          () =>
            saveTruckCoupon({
              data: {
                code: s("code"),
                kind: s("kind") as "fixed" | "percent",
                amount: Number(s("amount")),
                startsAt: s("startsAt") ? torontoTime(s("startsAt"), "00:00").toISOString() : null,
                endsAt: s("endsAt") ? torontoTime(s("endsAt"), "23:59").toISOString() : null,
                minSubtotal: n("minSubtotal") ?? 0,
                fullPaymentOnly: f.get("fullPaymentOnly") === "on",
                usageLimit: n("usageLimit"),
                perCustomerLimit: n("perCustomerLimit"),
                listingIds,
                categoryIds: listingIds.length ? [] : scope.categoryIds,
                active: f.get("active") === "on",
                weekdays: f.getAll("weekday").map(Number),
                excludedDates: s("excludedDates")
                  .split(/[\s,]+/)
                  .filter(Boolean),
                stacksWithEarly: f.get("stacksWithEarly") === "on",
                customerEmail: s("customerEmail") || null,
              },
            }),
          `Coupon ${s("code").toUpperCase()} saved`,
        );
      }}
    >
      <h3 className="font-semibold sm:col-span-3">{c ? `Edit ${c.code}` : "New coupon"}</h3>
      <L label="Code">
        <Input name="code" required defaultValue={c?.code} readOnly={!!c} className="uppercase" />
      </L>
      <L label="Type">
        <select name="kind" defaultValue={c?.kind ?? "fixed"} className="field h-9 py-1">
          <option value="fixed">$ off</option>
          <option value="percent">% off</option>
        </select>
      </L>
      <L label="Amount">
        <Input
          name="amount"
          type="number"
          min={0.01}
          step="0.01"
          required
          defaultValue={c?.amount}
        />
      </L>
      {!listingId && !c?.listingIds.length && (
        <L label="Applies to">
          <select name="scope" defaultValue={c ? scopeOf(c) : "all"} className="field h-9 py-1">
            {SCOPES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </L>
      )}
      <L label="Starts (optional)">
        <Input name="startsAt" type="date" defaultValue={day(c?.startsAt ?? null)} />
      </L>
      <L label="Ends (optional, end of that day)">
        <Input name="endsAt" type="date" defaultValue={day(c?.endsAt ?? null)} />
      </L>
      <L label="Minimum order (before tax)">
        <Input
          name="minSubtotal"
          type="number"
          min={0}
          step="0.01"
          defaultValue={c?.minSubtotal ?? 0}
        />
      </L>
      <L label="Total uses (blank = no limit)">
        <Input
          name="usageLimit"
          type="number"
          min={1}
          step={1}
          defaultValue={c?.usageLimit ?? ""}
        />
      </L>
      <L label="Uses per customer email (blank = no limit)">
        <Input
          name="perCustomerLimit"
          type="number"
          min={1}
          step={1}
          defaultValue={c?.perCustomerLimit ?? ""}
        />
      </L>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="fullPaymentOnly"
          defaultChecked={c?.fullPaymentOnly ?? false}
        />
        Full payment only (not with the deposit)
      </label>
      <fieldset className="sm:col-span-3">
        <legend className="mb-1 text-sm font-medium">
          Event days it works on (none ticked = any day; Mon–Thu offer = tick Mon to Thu)
        </legend>
        <div className="flex flex-wrap gap-3">
          {DAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-1 text-sm">
              <input
                type="checkbox"
                name="weekday"
                value={i}
                defaultChecked={c?.weekdays.includes(i) ?? false}
              />
              {d}
            </label>
          ))}
        </div>
      </fieldset>
      <L label="Excluded event dates, e.g. holidays (YYYY-MM-DD, comma-separated)">
        <Input name="excludedDates" defaultValue={c?.excludedDates.join(", ") ?? ""} />
      </L>
      <L label="Only for this customer email (legacy quote; blank = anyone)">
        <Input name="customerEmail" type="email" defaultValue={c?.customerEmail ?? ""} />
      </L>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="stacksWithEarly"
          defaultChecked={c?.stacksWithEarly ?? false}
        />
        Can combine with the early full-payment saving (otherwise the bigger one applies)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Active
      </label>
      {error && <p className="text-sm text-destructive sm:col-span-3">{error}</p>}
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save coupon"}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// ---- Start times, popular slot, deposit, one-off extra slots

function SlotsPanel({
  settings,
  packages,
  onDone,
}: {
  settings: Data["settings"];
  packages: Data["packages"];
  onDone: () => void;
}) {
  const [slots, setSlots] = useState(settings.startSlots);
  // Comma-separated text per package; blank = the daily times.
  const [own, setOwn] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(settings.packageSlots ?? {}).map(([id, t]) => [id, t.join(", ")]),
    ),
  );
  const [extra, setExtra] = useState(settings.extraSlots);
  const [popular, setPopular] = useState(settings.popularSlot ?? "");
  // Stored as a 0–1 fraction of the final total; shown and edited here as a whole percent.
  const [deposit, setDeposit] = useState(String(Math.round(settings.deposit * 100)));
  const [capacity, setCapacity] = useState(String(settings.playerCapacity ?? 24));
  // Blank open/close = the fixed list; set both = every `step` min, length + buffer checked.
  const [open, setOpen] = useState(settings.hours?.open ?? "");
  const [close, setClose] = useState(settings.hours?.close ?? "");
  const [step, setStep] = useState(String(settings.hours?.step ?? 30));
  const hours = open && close ? { open, close, step: Number(step) } : null;
  const choices = hours ? gridTimes(hours, 0) : slots;
  const [add, setAdd] = useState("");
  const [xDate, setXDate] = useState("");
  const [xTime, setXTime] = useState("");
  const { busy, error, run } = useSave(onDone);
  const save = (next: { startSlots?: string[]; extraSlots?: Record<string, string[]> } = {}) =>
    run(
      () =>
        saveTruckSlots({
          data: {
            startSlots: next.startSlots ?? slots,
            extraSlots: next.extraSlots ?? extra,
            packageSlots: Object.fromEntries(
              Object.entries(own).map(([id, text]) => [
                id,
                text
                  .split(/[\s,]+/)
                  .filter(Boolean)
                  .map((t) => t.padStart(5, "0")),
              ]),
            ),
            popularSlot:
              popular && (hours ? choices : (next.startSlots ?? slots)).includes(popular)
                ? popular
                : null,
            deposit: Number(deposit) / 100,
            playerCapacity: Number(capacity) || 24,
            hours,
          },
        }),
      "Start times saved",
    );
  const extras = Object.entries(extra)
    .filter(([d]) => d >= today())
    .sort(([a], [b]) => a.localeCompare(b));

  return (
    <Panel
      icon={Clock}
      title="Start times & deposit"
      tip="The start times customers can pick every day. Each one is checked against both trailers, crew and the trailers' buffer (see Buffers below) before it shows as free."
    >
      <div className="panel space-y-4 p-5">
        <div className="space-y-2">
          <p className="font-semibold">Opening hours</p>
          <p className="text-sm text-muted-foreground">
            Set both to offer a start time every few minutes, fitted to each package: a 2 h party is
            only offered if it ends by closing time, and times too close to another booking (party
            length + buffer) are hidden. Leave blank to use the fixed list below.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <L label="First start">
              <Input type="time" value={open} onChange={(e) => setOpen(e.target.value)} />
            </L>
            <L label="Last finish (12 AM = midnight)">
              <Input type="time" value={close} onChange={(e) => setClose(e.target.value)} />
            </L>
            <L label="Every">
              <select
                value={step}
                onChange={(e) => setStep(e.target.value)}
                className="field h-9 py-1"
              >
                {[15, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
            </L>
            {hours && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setOpen("");
                  setClose("");
                }}
              >
                Use fixed list
              </Button>
            )}
          </div>
        </div>
        {!hours && (
          <>
            <div className="flex flex-wrap gap-2">
              {slots.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-sm"
                >
                  {slotLabel(t)}
                  <button
                    type="button"
                    aria-label={`Remove ${slotLabel(t)}`}
                    onClick={() => setSlots(slots.filter((x) => x !== t))}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <L label="Add a start time">
                <Input type="time" value={add} onChange={(e) => setAdd(e.target.value)} />
              </L>
              <Button
                type="button"
                variant="outline"
                disabled={!add}
                onClick={() => {
                  setSlots([...new Set([...slots, add])].sort());
                  setAdd("");
                }}
              >
                Add
              </Button>
            </div>
          </>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <L label="Marked “Most popular”">
            <select
              value={popular}
              onChange={(e) => setPopular(e.target.value)}
              className="field h-9 py-1"
            >
              <option value="">None</option>
              {choices.map((t) => (
                <option key={t} value={t}>
                  {slotLabel(t)}
                </option>
              ))}
            </select>
          </L>
          <L label="Deposit (% of the final total)">
            <Input
              type="number"
              min={1}
              max={100}
              step="1"
              value={deposit}
              onChange={(e) => setDeposit(e.target.value)}
            />
          </L>
          <L label='Player capacity (shown on the site as "up to N players")'>
            <Input
              type="number"
              min={1}
              max={100}
              step="1"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </L>
          <Button disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <div className="panel space-y-3 p-5">
        <p className="font-semibold">Start times for one package</p>
        <p className="text-sm text-muted-foreground">
          24-hour times, comma-separated, e.g. 10:00, 14:00, 18:30. Leave blank to use the daily
          times above. Extra one-date times still apply to every package.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {packages.map((p) => (
            <L key={p.id} label={p.name}>
              <Input
                value={own[p.id] ?? ""}
                placeholder="Daily times"
                onChange={(e) => setOwn({ ...own, [p.id]: e.target.value })}
              />
            </L>
          ))}
        </div>
        <Button disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save package times"}
        </Button>
      </div>

      <div className="panel space-y-3 p-5">
        <p className="font-semibold">Open an extra start time on one date</p>
        <p className="text-sm text-muted-foreground">
          For example 2:30 PM on a busy Saturday to fill a gap. It shows only on that date.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <L label="Date">
            <Input
              type="date"
              min={today()}
              value={xDate}
              onChange={(e) => setXDate(e.target.value)}
            />
          </L>
          <L label="Start time">
            <Input type="time" value={xTime} onChange={(e) => setXTime(e.target.value)} />
          </L>
          <Button
            variant="outline"
            disabled={!xDate || !xTime || busy}
            onClick={() => {
              const next = {
                ...extra,
                [xDate]: [...new Set([...(extra[xDate] ?? []), xTime])].sort(),
              };
              setExtra(next);
              void save({ extraSlots: next }).then((ok) => ok && setXTime(""));
            }}
          >
            Open slot
          </Button>
        </div>
        {extras.length > 0 && (
          <ul className="divide-y divide-border text-sm">
            {extras.flatMap(([d, times]) =>
              times.map((t) => (
                <li key={d + t} className="flex items-center justify-between py-2">
                  <span>
                    {new Date(`${d}T12:00:00`).toLocaleDateString("en-CA", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}{" "}
                    · {slotLabel(t)}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      const next = { ...extra, [d]: times.filter((x) => x !== t) };
                      setExtra(next);
                      void save({ extraSlots: next });
                    }}
                  >
                    Remove
                  </Button>
                </li>
              )),
            )}
          </ul>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Panel>
  );
}

// ---- Buffer after each booking, per trailer / pool

function BuffersPanel({ resources, onDone }: { resources: Data["resources"]; onDone: () => void }) {
  const { busy, error, run } = useSave(onDone);
  const [mins, setMins] = useState<Record<string, string>>(() =>
    Object.fromEntries(resources.map((r) => [r.id, String(r.bufferMinutes)])),
  );
  return (
    <Panel
      icon={Timer}
      title="Buffers"
      tip="Free time kept after every booking on that trailer or item, for cleanup and travel. Packages use the “Gaming trailers” pool. Upcoming bookings move with the new value; a change that would make them overlap is refused."
    >
      <div className="panel divide-y divide-border">
        {resources.map((r) => (
          <form
            key={r.id}
            className="flex flex-wrap items-end justify-between gap-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                () => saveTruckBuffer({ data: { resourceId: r.id, minutes: Number(mins[r.id]) } }),
                `${r.name}: buffer saved`,
              );
            }}
          >
            <span className="text-sm font-medium">
              {r.name}
              {r.quantity > 1 && (
                <span className="text-muted-foreground"> · {r.quantity} units</span>
              )}
            </span>
            <div className="flex items-end gap-2">
              <L label="Minutes">
                <Input
                  type="number"
                  min={0}
                  max={720}
                  step={5}
                  required
                  className="w-24"
                  value={mins[r.id] ?? ""}
                  onChange={(e) => setMins({ ...mins, [r.id]: e.target.value })}
                />
              </L>
              <Button variant="outline" disabled={busy || mins[r.id] === String(r.bufferMinutes)}>
                Save
              </Button>
            </div>
          </form>
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Panel>
  );
}

// ---- Blocks

function BlocksPanel({
  blocks,
  resources,
  onDone,
}: {
  blocks: Data["blocks"];
  resources: Data["resources"];
  onDone: () => void;
}) {
  const { busy, error, run } = useSave(onDone);
  const [resourceId, setResourceId] = useState(
    resources.find((r) => r.id === "trailers")?.id ?? resources[0]?.id ?? "",
  );
  const res = resources.find((r) => r.id === resourceId);
  return (
    <Panel
      icon={Ban}
      title="Block time"
      tip="Take a trailer (or any item) off the calendar: maintenance, a private event, a day off. The usual buffer is added after the end time. A block over existing bookings is refused."
    >
      <form
        className="panel grid gap-4 p-5 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const s = (k: string) => String(f.get(k) ?? "");
          void run(
            () =>
              blockTruckTime({
                data: {
                  resourceId,
                  qty: Number(s("qty")),
                  start: torontoTime(s("date"), s("from")).toISOString(),
                  end: torontoTime(s("date"), s("to")).toISOString(),
                  reason: s("reason"),
                },
              }),
            "Time blocked",
          ).then((ok) => ok && form.reset());
        }}
      >
        <L label="What">
          <select
            value={resourceId}
            onChange={(e) => setResourceId(e.target.value)}
            className="field h-9 py-1"
          >
            {resources.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} {r.quantity > 1 ? `(${r.quantity})` : ""}
              </option>
            ))}
          </select>
        </L>
        <L label="How many">
          <Input
            name="qty"
            type="number"
            min={1}
            max={res?.quantity ?? 1}
            defaultValue={res?.quantity ?? 1}
            key={resourceId}
            required
          />
        </L>
        <L label="Date">
          <Input name="date" type="date" min={today()} required />
        </L>
        <L label="From">
          <Input name="from" type="time" required />
        </L>
        <L label="To">
          <Input name="to" type="time" required />
        </L>
        <L label="Reason">
          <Input name="reason" required placeholder="Maintenance" />
        </L>
        {error && <p className="text-sm text-destructive sm:col-span-3">{error}</p>}
        <div className="sm:col-span-3">
          <Button type="submit" disabled={busy}>
            {busy ? "Blocking…" : "Block this time"}
          </Button>
        </div>
      </form>
      {blocks.length > 0 && (
        <ul className="panel divide-y divide-border text-sm">
          {blocks.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span>
                <strong>{b.resource}</strong>
                {b.qty > 1 && ` ×${b.qty}`} · {when(b.from)} to{" "}
                {new Date(b.to).toLocaleTimeString("en-CA", {
                  timeZone: TZ,
                  hour: "numeric",
                  minute: "2-digit",
                })}
                {b.note && <span className="text-muted-foreground"> · {b.note}</span>}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(() => unblockTruckTime({ data: { id: b.id } }), "Block removed")
                }
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ---- Checkout options: contact, booking window, closed days, holds, tax, deposit, notices

type Checkout = Data["checkout"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Tick({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="h-4 w-4 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

function CheckoutPanel({ checkout, onDone }: { checkout: Checkout; onDone: () => void }) {
  const [c, setC] = useState(checkout);
  const [taxPct, setTaxPct] = useState(String(Math.round(checkout.taxRate * 10_000) / 100));
  const [closedDate, setClosedDate] = useState("");
  const { busy, error, run } = useSave(onDone);
  const set = <K extends keyof Checkout>(k: K, v: Checkout[K]) => setC({ ...c, [k]: v });
  const num = (k: "maxDaysAhead" | "holdMinutes" | "requestHoldHours") => ({
    type: "number",
    min: 0,
    value: String(c[k]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value)),
  });
  const area = (k: "paymentNotice" | "partnerIntro" | "priceHiddenNote") => ({
    rows: 3,
    className: "field",
    value: c[k],
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => set(k, e.target.value),
  });
  const save = () =>
    run(
      () => saveTruckCheckout({ data: { ...c, taxRate: Number(taxPct) / 100 } }),
      "Checkout options saved",
    );

  return (
    <Panel
      icon={Settings2}
      title="Checkout options"
      tip="Everything else the customer checkout uses. The server enforces these too, so a closed day or a turned-off deposit can't be booked by changing the page. Staff phone bookings ignore closed days and the booking window."
    >
      <div className="panel grid gap-4 p-5 sm:grid-cols-3">
        <p className="font-semibold sm:col-span-3">Contact & booking window</p>
        <L label="Phone shown to customers">
          <Input value={c.phone} onChange={(e) => set("phone", e.target.value)} />
        </L>
        <L label="Book at most this many days ahead (0 = no limit)">
          <Input {...num("maxDaysAhead")} />
        </L>
        <L label="Rental terms link">
          <Input value={c.termsUrl} onChange={(e) => set("termsUrl", e.target.value)} />
        </L>
        <div className="grid gap-1 text-sm sm:col-span-3">
          <span className="font-medium">Closed every week</span>
          <div className="flex flex-wrap gap-4">
            {WEEKDAYS.map((d, i) => (
              <Tick
                key={d}
                label={d}
                checked={c.closedWeekdays.includes(i)}
                onChange={(on) =>
                  set(
                    "closedWeekdays",
                    on ? [...c.closedWeekdays, i] : c.closedWeekdays.filter((x) => x !== i),
                  )
                }
              />
            ))}
          </div>
        </div>
        <div className="grid gap-2 text-sm sm:col-span-3">
          <span className="font-medium">Closed dates (holidays, days off)</span>
          <div className="flex flex-wrap items-center gap-2">
            {c.closedDates.map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1"
              >
                {d}
                <button
                  type="button"
                  aria-label={`Open ${d} again`}
                  onClick={() =>
                    set(
                      "closedDates",
                      c.closedDates.filter((x) => x !== d),
                    )
                  }
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
            <Input
              type="date"
              min={today()}
              value={closedDate}
              onChange={(e) => setClosedDate(e.target.value)}
              className="w-auto"
              aria-label="Closed date"
            />
            <Button
              type="button"
              variant="outline"
              disabled={!closedDate}
              onClick={() => {
                set("closedDates", [...new Set([...c.closedDates, closedDate])].sort());
                setClosedDate("");
              }}
            >
              Add
            </Button>
          </div>
        </div>
      </div>

      <div className="panel grid gap-4 p-5 sm:grid-cols-3">
        <p className="font-semibold sm:col-span-3">Holds, tax & payment</p>
        <L label="Review hold (minutes)">
          <Input {...num("holdMinutes")} min={2} />
        </L>
        <L label="Hold after Book now (hours)">
          <Input {...num("requestHoldHours")} min={1} />
        </L>
        <div />
        <L label="Tax name">
          <Input value={c.taxLabel} onChange={(e) => set("taxLabel", e.target.value)} />
        </L>
        <L label="Tax rate (%)">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={taxPct}
            onChange={(e) => setTaxPct(e.target.value)}
          />
        </L>
        <div className="grid content-end gap-2">
          <Tick
            label="Offer the deposit option"
            checked={c.depositEnabled}
            onChange={(v) => set("depositEnabled", v)}
          />
          <Tick
            label="Show the partner rentals step"
            checked={c.partnerStep}
            onChange={(v) => set("partnerStep", v)}
          />
        </div>
        <p className="text-xs text-muted-foreground sm:col-span-3">
          A new tax rate applies to new bookings. Bookings already made keep the tax they were
          priced with, unless staff later approve or reschedule them.
        </p>
      </div>

      <div className="panel grid gap-4 p-5">
        <p className="font-semibold">School & corporate starting rates</p>
        <p className="text-xs text-muted-foreground">
          Shown on the Schools, Corporate & Groups page, before travel and tax. These are starting
          prices for a quote — nothing is charged from them automatically.
        </p>
        {c.corporateRates.map((r, i) => {
          const put = (p: Partial<typeof r>) =>
            set(
              "corporateRates",
              c.corporateRates.map((x, j) => (j === i ? { ...x, ...p } : x)),
            );
          return (
            <div key={i} className="flex flex-wrap items-end gap-3">
              <L label="Hours">
                <Input
                  type="number"
                  min={0.5}
                  step="0.5"
                  value={String(r.hours)}
                  onChange={(e) => put({ hours: Number(e.target.value) })}
                  className="w-24"
                />
              </L>
              <L label="Starting price ($)">
                <Input
                  type="number"
                  min={0}
                  value={String(r.price)}
                  onChange={(e) => put({ price: Number(e.target.value) })}
                  className="w-32"
                />
              </L>
              <Button
                type="button"
                variant="outline"
                aria-label={`Remove the ${r.hours}-hour rate`}
                onClick={() =>
                  set(
                    "corporateRates",
                    c.corporateRates.filter((_, j) => j !== i),
                  )
                }
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          );
        })}
        <div className="flex flex-wrap items-end gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => set("corporateRates", [...c.corporateRates, { hours: 0, price: 0 }])}
          >
            Add a rate
          </Button>
          <L label="Each additional hour ($)">
            <Input
              type="number"
              min={0}
              value={String(c.corporateExtraHour)}
              onChange={(e) => set("corporateExtraHour", Number(e.target.value))}
              className="w-32"
            />
          </L>
        </div>
      </div>

      <div className="panel grid gap-4 p-5 sm:grid-cols-2">
        <p className="font-semibold sm:col-span-2">Early full-payment saving</p>
        <p className="text-sm text-muted-foreground sm:col-span-2">
          Taken off the final total (HST included) for gaming bookings paid in full at least this
          many days before the event, Toronto dates. Set $0 to turn it off.
        </p>
        <L label="Saving ($, off the total)">
          <Input
            type="number"
            min={0}
            value={String(c.earlyPayment.amount)}
            onChange={(e) =>
              set("earlyPayment", { ...c.earlyPayment, amount: Number(e.target.value) })
            }
          />
        </L>
        <L label="Days before the event">
          <Input
            type="number"
            min={0}
            step={1}
            value={String(c.earlyPayment.days)}
            onChange={(e) =>
              set("earlyPayment", { ...c.earlyPayment, days: Number(e.target.value) })
            }
          />
        </L>
      </div>

      <div className="panel grid gap-4 p-5">
        <p className="font-semibold">Notices (leave blank to hide)</p>
        <L label="Payment notice on the Review step">
          <textarea {...area("paymentNotice")} />
        </L>
        <L label="Partner rentals step intro">
          <textarea {...area("partnerIntro")} />
        </L>
        <L label="Price-after-address note (package step and sidebar)">
          <textarea {...area("priceHiddenNote")} rows={2} />
        </L>
      </div>
      <Button disabled={busy} onClick={() => void save()}>
        {busy ? "Saving…" : "Save checkout options"}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Panel>
  );
}

// ---- Add-on rules: party upgrades, "needs" links, bundles

type Rules = Data["settings"]["addons"];
type TruckListing = Data["listings"][number];
const priceList = (t: string) =>
  t
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);

function AddonRulesPanel({
  rules,
  listings,
  onDone,
}: {
  rules: Rules;
  listings: TruckListing[];
  onDone: () => void;
}) {
  const addons = listings.filter((l) => l.kind === "addon");
  const name = (id: string) => addons.find((a) => a.id === id)?.name ?? id;
  const [r, setR] = useState(rules);
  const [prices, setPrices] = useState(rules.upgradePrices.join(", "));
  const { busy, error, run } = useSave(onDone);
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  const setBundle = (i: number, b: Rules["bundles"][number]) =>
    setR({ ...r, bundles: r.bundles.map((x, j) => (j === i ? b : x)) });
  // Edited as flat rows, saved back as add-on -> tiers.
  const [tiers, setTiers] = useState(
    Object.entries(rules.lengthPrices ?? {}).flatMap(([id, ts]) => ts.map((t) => ({ id, ...t }))),
  );
  const setTier = (i: number, t: (typeof tiers)[number]) =>
    setTiers(tiers.map((x, j) => (j === i ? t : x)));
  const lengthPrices = () =>
    tiers.reduce<NonNullable<Rules["lengthPrices"]>>(
      (m, { id, hours, price }) => ({ ...m, [id]: [...(m[id] ?? []), { hours, price }] }),
      {},
    );

  return (
    <Panel
      icon={Gift}
      title="Add-on rules"
      tip="How add-ons are priced in the trailer checkout. Add-on list prices are edited in Products; these rules sit on top of them."
    >
      <div className="panel grid gap-4 p-5 sm:grid-cols-2">
        <p className="font-semibold sm:col-span-2">Party upgrades</p>
        <L label="Package length that gets party upgrades (hours, 0 = none)">
          <Input
            type="number"
            min={0}
            step="0.5"
            value={String(r.upgradeHours)}
            onChange={(e) => setR({ ...r, upgradeHours: Number(e.target.value) })}
          />
        </L>
        <L label="Price of the 1st, 2nd, 3rd… upgrade ($, 0 = free)">
          <Input value={prices} placeholder="0, 49" onChange={(e) => setPrices(e.target.value)} />
        </L>
        <div className="grid gap-1 text-sm sm:col-span-2">
          <span className="font-medium">Add-ons that count as party upgrades</span>
          <div className="flex flex-wrap gap-4">
            {addons.map((a) => (
              <Tick
                key={a.id}
                label={a.name}
                checked={r.upgradeKeys.includes(a.id)}
                onChange={() => setR({ ...r, upgradeKeys: toggle(r.upgradeKeys, a.id) })}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="panel grid gap-3 p-5 sm:grid-cols-2">
        <p className="font-semibold sm:col-span-2">Add-ons that need another one first</p>
        {addons.map((a) => (
          <L key={a.id} label={a.name}>
            <select
              className="field h-9 py-1"
              value={r.requires[a.id] ?? ""}
              onChange={(e) => {
                const rest = Object.fromEntries(
                  Object.entries(r.requires).filter(([k]) => k !== a.id),
                );
                setR({
                  ...r,
                  requires: e.target.value ? { ...rest, [a.id]: e.target.value } : rest,
                });
              }}
            >
              <option value="">Needs nothing</option>
              {addons
                .filter((b) => b.id !== a.id)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    Needs {b.name}
                  </option>
                ))}
            </select>
          </L>
        ))}
      </div>

      <div className="panel space-y-4 p-5">
        <p className="font-semibold">Bundles (other packages: the best matching bundle applies)</p>
        {r.bundles.map((b, i) => (
          <div
            key={i}
            className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-[1fr_120px_auto]"
          >
            <L label="Bundle name">
              <Input
                value={b.label}
                onChange={(e) => setBundle(i, { ...b, label: e.target.value })}
              />
            </L>
            <L label="Bundle price ($)">
              <Input
                type="number"
                min={0}
                value={String(b.price)}
                onChange={(e) => setBundle(i, { ...b, price: Number(e.target.value) })}
              />
            </L>
            <Button
              variant="ghost"
              className="self-end"
              aria-label={`Remove ${b.label || "bundle"}`}
              onClick={() => setR({ ...r, bundles: r.bundles.filter((_, j) => j !== i) })}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
            <div className="flex flex-wrap gap-4 sm:col-span-3">
              {addons.map((a) => (
                <Tick
                  key={a.id}
                  label={a.name}
                  checked={b.items.includes(a.id)}
                  onChange={() => setBundle(i, { ...b, items: toggle(b.items, a.id) })}
                />
              ))}
            </div>
            {b.items.length > 0 && (
              <p className="text-xs text-muted-foreground sm:col-span-3">
                {b.items.map(name).join(" + ")}
              </p>
            )}
          </div>
        ))}
        <Button
          variant="outline"
          onClick={() =>
            setR({ ...r, bundles: [...r.bundles, { label: "", items: [], price: 0 }] })
          }
        >
          <Plus className="h-4 w-4" /> Add bundle
        </Button>
      </div>

      <div className="panel space-y-4 p-5">
        <p className="font-semibold">
          Price by package length (e.g. VR $200 from 3 hours; shorter packages pay the list price)
        </p>
        {tiers.map((t, i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-[1fr_120px_120px_auto]">
            <L label="Add-on">
              <select
                className="field h-9 py-1"
                value={t.id}
                onChange={(e) => setTier(i, { ...t, id: e.target.value })}
              >
                {addons.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </L>
            <L label="From (hours)">
              <Input
                type="number"
                min={0.5}
                step="0.5"
                value={String(t.hours)}
                onChange={(e) => setTier(i, { ...t, hours: Number(e.target.value) })}
              />
            </L>
            <L label="Price ($)">
              <Input
                type="number"
                min={0}
                value={String(t.price)}
                onChange={(e) => setTier(i, { ...t, price: Number(e.target.value) })}
              />
            </L>
            <Button
              variant="ghost"
              className="self-end"
              aria-label={`Remove ${name(t.id)} length price`}
              onClick={() => setTiers(tiers.filter((_, j) => j !== i))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          disabled={!addons.length}
          onClick={() => setTiers([...tiers, { id: addons[0]!.id, hours: 3, price: 0 }])}
        >
          <Plus className="h-4 w-4" /> Add length price
        </Button>
      </div>
      <Button
        disabled={busy}
        onClick={() =>
          void run(
            () =>
              saveTruckAddonRules({
                data: { ...r, upgradePrices: priceList(prices), lengthPrices: lengthPrices() },
              }),
            "Add-on rules saved",
          )
        }
      >
        {busy ? "Saving…" : "Save add-on rules"}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Panel>
  );
}

// ---- Package badge / blurb / perks / phone-only, add-on extra minutes

function DetailsPanel({ listings, onDone }: { listings: TruckListing[]; onDone: () => void }) {
  return (
    <Panel
      icon={Package}
      title="Packages & add-ons"
      tip="What each package card shows in the checkout. Name, price, minimum notice and on/off are edited in Products."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {listings.map((l) => (
          <DetailsForm key={l.id} listing={l} onDone={onDone} />
        ))}
      </div>
    </Panel>
  );
}

function DetailsForm({ listing: l, onDone }: { listing: TruckListing; onDone: () => void }) {
  const [v, setV] = useState({ ...l, perksText: l.perks.join("\n") });
  const { busy, error, run } = useSave(onDone);
  const save = () =>
    run(
      () =>
        saveTruckListingDetails({
          data: {
            id: l.id,
            label: v.label,
            blurb: v.blurb,
            perks: v.perksText
              .split("\n")
              .map((p) => p.trim())
              .filter(Boolean),
            adminOnly: v.adminOnly,
            extraMinutes: v.extraMinutes,
          },
        }),
      `${l.name} saved`,
    );
  return (
    <div className="panel grid gap-3 p-5">
      <p className="font-semibold">
        {l.name}{" "}
        <span className="text-xs font-normal text-muted-foreground">
          {l.kind === "package" ? "Package" : "Add-on"} · {l.status}
        </span>
      </p>
      {l.kind === "package" ? (
        <>
          <L label="Badge (e.g. Most popular; blank = none)">
            <Input value={v.label} onChange={(e) => setV({ ...v, label: e.target.value })} />
          </L>
          <L label="Short description">
            <textarea
              rows={2}
              className="field"
              value={v.blurb}
              onChange={(e) => setV({ ...v, blurb: e.target.value })}
            />
          </L>
          <L label="Perks (one per line)">
            <textarea
              rows={4}
              className="field"
              value={v.perksText}
              onChange={(e) => setV({ ...v, perksText: e.target.value })}
            />
          </L>
          <Tick
            label="Phone / staff bookings only (hidden from customers)"
            checked={v.adminOnly}
            onChange={(adminOnly) => setV({ ...v, adminOnly })}
          />
        </>
      ) : (
        <L label="Extra minutes this add-on adds to the party">
          <Input
            type="number"
            min={0}
            value={String(v.extraMinutes)}
            onChange={(e) => setV({ ...v, extraMinutes: Number(e.target.value) })}
          />
        </L>
      )}
      <Button disabled={busy} onClick={() => void save()} className="justify-self-start">
        {busy ? "Saving…" : "Save"}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
