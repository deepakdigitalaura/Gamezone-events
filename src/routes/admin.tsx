import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createAuthClient } from "better-auth/react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Bell,
  CalendarDays,
  ChevronLeft,
  Circle,
  List,
  ListChecks,
  BarChart3,
  Navigation,
  Rocket,
  CalendarCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  ExternalLink,
  History,
  ImageOff,
  Inbox,
  LayoutDashboard,
  Lightbulb,
  Loader2,
  LogOut,
  Mail,
  MailWarning,
  MapPin,
  Menu,
  FilePen,
  Package,
  PartyPopper,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Tags,
  Settings2,
  Gift,
  Timer,
  TicketPercent,
  Trash2,
  Truck,
  Upload,
  Users,
  Wallet,
  Link as LinkIcon,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import logo from "@/assets/game-zone-logo.webp";
import { meta } from "@/components/site/PageHero";
import { ProductExtras, TruckPanels, type TruckSection } from "@/components/admin/TruckPanels";
import { SignIn } from "@/components/admin/SignIn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  cancelBookingFn,
  refundBookingFn,
  createListingFn,
  markPaidFn,
  approveBookingFn,
  paymentLinkFn,
  decidePartnerItem,
  decideDraftFn,
  reportMaintenanceFn,
  resolveMaintenanceFn,
  addTaskFn,
  taskDoneFn,
  deleteTaskFn,
  getApprovalQueue,
  rescheduleBookingFn,
  extraGapFn,
  eventTasksFn,
  tickTaskFn,
  retryMessageFn,
  saveCategoryFn,
  savePartnerFn,
  updateDispatchBaseFn,
  createDispatchBaseFn,
  deleteDispatchBaseFn,
  setResourceBaseFn,
  updateListingFn,
  uploadPhotoFn,
} from "@/lib/admin.functions";
import { EVENT_TASKS, TASK_NAMES, type TaskTicks } from "@/lib/event-tasks";
import { downloadCsv } from "@/lib/csv";
import { LEAD_STAGES } from "@/lib/truck-pricing";
import { money } from "@/lib/pricing";
import { slotLabel } from "@/lib/truck-slots";
import { useCatalog } from "@/lib/use-catalog";
import { cn, torontoTime } from "@/lib/utils";

const authClient = createAuthClient();

export const Route = createFileRoute("/admin")({
  loader: () => getApprovalQueue(),
  head: () => ({
    meta: [
      ...meta("Admin", "Game Zone Events staff area.").meta,
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Admin,
});

const TZ = "America/Toronto";
const when = (d: string | null) =>
  d
    ? new Date(d).toLocaleString("en-CA", {
        timeZone: TZ,
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
const clock = (d: string) =>
  new Date(d).toLocaleTimeString("en-CA", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const shortDate = (d: string) =>
  new Date(d).toLocaleDateString("en-CA", {
    timeZone: TZ,
    weekday: "short",
    month: "short",
    day: "numeric",
  });

type View =
  | "dashboard"
  | "bookings"
  | "payments"
  | "messages"
  | "products"
  | "partners"
  | "suggestions"
  | "maintenance"
  | "tasks"
  | "reports"
  | "t-leads"
  | "t-coupons"
  | "t-checkout"
  | "t-addons"
  | "t-packages"
  | "delivery"
  | "history";

/**
 * Which admin list a booking came from. Bookings are confirmed at checkout; "review" is only
 * left for a delivery past a base's long-drive limit.
 */
type Stage = "review" | "payment" | "confirmed";
const STAGE: Record<Stage, { label: string; tone: string; bar: string }> = {
  review: { label: "Long drive", tone: "bg-amber-100 text-amber-800", bar: "bg-amber-400" },
  payment: {
    label: "Balance due",
    tone: "bg-violet-100 text-violet-800",
    bar: "bg-violet-500",
  },
  confirmed: { label: "Paid", tone: "bg-emerald-100 text-emerald-800", bar: "bg-emerald-500" },
};
type Row = Booking & { stage: Stage };

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const balance = (b: Booking) => Math.max(0, b.total - b.amountPaid);

type Creating = "product" | "category" | "partner";
type Go = (v: View, stage?: Stage | "all") => void;
type Attention = {
  icon: LucideIcon;
  tone: string;
  text: string;
  action: string;
  onClick: () => void;
};

/** Everything that needs a person, worst first. Shared by the dashboard and the bell. */
function attentionItems(res: Loaded, go: Go): Attention[] {
  const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;
  const drafts = res.listings.filter((l) => l.status === "draft").length;
  const outOfService = new Set(
    res.maintenance.filter((m) => m.severity !== "note").map((m) => m.resourceId),
  ).size;
  return [
    ...(outOfService
      ? [
          {
            icon: Wrench,
            tone: "bg-rose-100 text-rose-700",
            text: `${plural(outOfService, "item")} out of service — can't be booked`,
            action: "Review",
            onClick: () => go("maintenance"),
          },
        ]
      : []),
    ...(res.queue.length
      ? [
          {
            icon: Inbox,
            tone: "bg-amber-100 text-amber-700",
            text: `${plural(res.queue.length, "request")} waiting for your OK`,
            action: "Review",
            onClick: () => go("bookings", "review"),
          },
        ]
      : []),
    ...(res.awaitingPayment.length
      ? [
          {
            icon: CreditCard,
            tone: "bg-violet-100 text-violet-700",
            text: `${plural(res.awaitingPayment.length, "customer")} need a payment link`,
            action: "Open",
            onClick: () => go("bookings", "payment"),
          },
        ]
      : []),
    ...(res.drafts.length
      ? [
          {
            icon: FilePen,
            tone: "bg-amber-100 text-amber-700",
            text: `${plural(res.drafts.length, "listing edit")} suggested by partners`,
            action: "Review",
            onClick: () => go("suggestions"),
          },
        ]
      : []),
    ...(res.failed.length
      ? [
          {
            icon: MailWarning,
            tone: "bg-rose-100 text-rose-700",
            text: `${plural(res.failed.length, "message")} failed to send`,
            action: "Fix",
            onClick: () => go("messages"),
          },
        ]
      : []),
    ...res.bases
      .filter((b) => /tbd/i.test(b.baseAddress))
      .map((b) => ({
        icon: MapPin,
        tone: "bg-sky-100 text-sky-700",
        text: `${b.name} has no real address — trailers can't be booked online`,
        action: "Add",
        onClick: () => go("delivery"),
      })),
    ...(drafts
      ? [
          {
            icon: Package,
            tone: "bg-slate-100 text-slate-700",
            text: `${plural(drafts, "draft product")} not on the website yet`,
            action: "View",
            onClick: () => go("products"),
          },
        ]
      : []),
  ];
}

function Admin() {
  const res = Route.useLoaderData();
  const router = useRouter();
  const [view, setView] = useState<View>("dashboard");
  const [stageFilter, setStageFilter] = useState<Stage | "all">("all");
  const [openId, setOpenId] = useState<string>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [bell, setBell] = useState(false);
  const [creating, setCreating] = useState<Creating>();
  const [productQuery, setProductQuery] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPalette((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (res.state === "not_connected")
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="text-3xl font-bold">Admin</h1>
        <p className="mt-2 text-muted-foreground">The database isn&apos;t connected yet.</p>
      </div>
    );
  if (res.state === "signed_out")
    return (
      <SignIn
        title="Staff sign in"
        note="Game Zone Events staff only."
        onDone={() => router.invalidate()}
      />
    );

  const refresh = () => router.invalidate();
  const rows: Row[] = [
    ...res.queue.map((b) => ({ ...b, stage: "review" as const })),
    ...res.awaitingPayment.map((b) => ({ ...b, stage: "payment" as const })),
    ...res.confirmed.map((b) => ({ ...b, stage: "confirmed" as const })),
  ].sort((a, b) => a.eventStart.localeCompare(b.eventStart));
  const open = rows.find((r) => r.id === openId);
  const todo = res.queue.length + res.awaitingPayment.length;

  const go: Go = (v, stage = "all") => {
    setView(v);
    setStageFilter(stage);
    setMenuOpen(false);
    setBell(false);
    if (v !== "products") setProductQuery("");
  };
  const create = (c: Creating) => {
    setCreating(c);
    setMenuOpen(false);
  };
  const attention = attentionItems(res, go);

  const nav: {
    group: string;
    items: { id: View; label: string; icon: LucideIcon; count?: number; alert?: boolean }[];
  }[] = [
    { group: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }] },
    {
      group: "Bookings",
      items: [
        {
          id: "bookings",
          label: "Bookings",
          icon: CalendarCheck,
          count: todo || rows.length,
          alert: todo > 0,
        },
        { id: "payments", label: "Payments", icon: Wallet, count: res.payments.length },
        {
          id: "messages",
          label: "Failed messages",
          icon: MailWarning,
          count: res.failed.length,
          alert: res.failed.length > 0,
        },
      ],
    },
    {
      group: "Catalogue",
      items: [
        { id: "products", label: "Products", icon: Package, count: res.listings.length },
        { id: "partners", label: "Categories & partners", icon: Tags },
        {
          id: "suggestions",
          label: "Partner suggestions",
          icon: FilePen,
          count: res.drafts.length,
          alert: res.drafts.length > 0,
        },
        {
          id: "maintenance",
          label: "Maintenance",
          icon: Wrench,
          count: res.maintenance.length,
          alert: res.maintenance.some((m) => m.severity !== "note"),
        },
      ],
    },
    {
      group: "Team",
      items: [
        {
          id: "tasks",
          label: "Tasks",
          icon: ListChecks,
          count: res.tasks.filter((t) => !t.doneAt).length,
          alert: res.tasks.some((t) => !t.doneAt && t.dueOn && t.dueOn < today()),
        },
        { id: "reports", label: "Reports", icon: BarChart3 },
      ],
    },
    {
      group: "Trailer checkout",
      items: [
        { id: "t-leads", label: "Leads", icon: Inbox },
        { id: "t-coupons", label: "Coupons", icon: TicketPercent },
        { id: "t-checkout", label: "Checkout options", icon: Settings2 },
        { id: "t-addons", label: "Add-on rules", icon: Gift },
        { id: "t-packages", label: "Packages & add-ons", icon: Package },
      ],
    },
    {
      group: "Settings",
      items: [
        { id: "delivery", label: "Delivery", icon: Truck },
        { id: "history", label: "Change history", icon: History },
      ],
    },
  ];
  const current = nav.flatMap((g) => g.items).find((i) => i.id === view)!;
  const createItems: { id: Creating; label: string; hint: string; icon: LucideIcon }[] = [
    { id: "product", label: "Product", hint: "A rental item", icon: Package },
    { id: "category", label: "Category", hint: "A group of products", icon: Tags },
    { id: "partner", label: "Partner", hint: "A rental company", icon: Users },
  ];

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-300">
      <div className="flex items-center gap-3 px-6 py-6">
        <img src={logo} alt="Game Zone Events" className="h-10 w-auto" />
        <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-200">
          Admin
        </span>
      </div>
      <div className="px-3 pb-4">
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setPalette(true);
          }}
          className="flex w-full items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-400 transition hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Search className="h-4 w-4" />
          <span className="flex-1 text-left">Find anything…</span>
          <kbd className="rounded bg-white/10 px-1.5 text-[10px] font-semibold">Ctrl K</kbd>
        </button>
      </div>
      <nav
        aria-label="Admin"
        className="flex-1 space-y-6 overflow-y-auto px-3 pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {nav.map((g) => (
          <div key={g.group}>
            <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {g.group}
            </p>
            <ul className="space-y-1">
              {g.items.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => go(i.id)}
                    aria-current={view === i.id ? "page" : undefined}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                      view === i.id
                        ? "bg-gradient-brand text-white shadow-lg shadow-cyan-900/30"
                        : "hover:bg-white/5 hover:text-white",
                    )}
                  >
                    <i.icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="flex-1 text-left">{i.label}</span>
                    {!!i.count && (
                      <span
                        className={cn(
                          "min-w-6 rounded-full px-1.5 text-center text-xs font-bold leading-5",
                          i.alert ? "bg-rose-500 text-white" : "bg-white/10 text-slate-200",
                        )}
                      >
                        {i.count}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <QuickTip />
      <div className="space-y-1 border-t border-white/10 p-3">
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-white/5 hover:text-white"
        >
          <ExternalLink className="h-[18px] w-[18px]" /> View website
        </a>
        <button
          type="button"
          onClick={async () => {
            await authClient.signOut();
            await refresh();
          }}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-white/5 hover:text-white"
        >
          <LogOut className="h-[18px] w-[18px]" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100/70">
      <Toaster richColors position="top-center" />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur sm:gap-3 sm:px-8">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="lg:hidden" aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 border-0 p-0 [&>button]:text-white">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              {sidebar}
            </SheetContent>
          </Sheet>
          <nav
            aria-label="Breadcrumb"
            className="hidden items-center gap-1.5 text-sm text-slate-500 md:flex"
          >
            <span>Game Zone</span>
            <ChevronRight className="h-4 w-4" />
            <span className="font-semibold text-slate-900">{current.label}</span>
          </nav>
          <button
            type="button"
            onClick={() => setPalette(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500 transition hover:border-slate-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:ml-6 md:max-w-sm"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="truncate">Search customers, products…</span>
            <kbd className="ml-auto hidden rounded border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-500 sm:inline">
              Ctrl K
            </kbd>
          </button>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="gap-1.5" aria-label="Create new">
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">New</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>Add something new</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {createItems.map((c) => (
                  <DropdownMenuItem key={c.id} onSelect={() => create(c.id)} className="gap-3 py-2">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
                      <c.icon className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block font-medium">{c.label}</span>
                      <span className="block text-xs text-muted-foreground">{c.hint}</span>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Popover open={bell} onOpenChange={setBell}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="relative"
                  aria-label={`Notifications: ${attention.length}`}
                >
                  <Bell className="h-5 w-5" />
                  {attention.length > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-card">
                      {attention.length}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <p className="border-b border-slate-100 px-4 py-3 font-semibold">Things to do</p>
                {attention.length === 0 ? (
                  <p className="flex items-center gap-2 px-4 py-6 text-sm text-slate-500">
                    <PartyPopper className="h-5 w-5 text-emerald-600" /> All caught up!
                  </p>
                ) : (
                  <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                    {attention.map((a) => (
                      <li key={a.text}>
                        <button
                          type="button"
                          onClick={a.onClick}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50"
                        >
                          <span
                            className={cn(
                              "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                              a.tone,
                            )}
                          >
                            <a.icon className="h-4 w-4" />
                          </span>
                          <span className="flex-1 text-slate-700">{a.text}</span>
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </PopoverContent>
            </Popover>
            <UserChip />
          </div>
        </header>

        <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-8">
          {view === "dashboard" && (
            <Dashboard
              res={res}
              rows={rows}
              attention={attention}
              onOpen={setOpenId}
              go={go}
              create={create}
            />
          )}

          {view === "bookings" && (
            <BookingsTable
              rows={rows}
              filter={stageFilter}
              setFilter={setStageFilter}
              onOpen={setOpenId}
            />
          )}

          {view === "products" && (
            <Products
              key={productQuery}
              initialQuery={productQuery}
              listings={res.listings}
              bases={res.bases}
              photos={res.photos}
              onAdd={() => create("product")}
              onDone={refresh}
            />
          )}

          {view === "partners" && (
            <div className="grid gap-8 lg:grid-cols-2">
              <Section
                icon={Tags}
                title="Categories"
                count={res.choices.categories.length}
                tip="A category shows on the website once it has at least one published product."
                action={
                  <Button variant="outline" className="gap-2" onClick={() => create("category")}>
                    <Plus className="h-4 w-4" /> Add category
                  </Button>
                }
              >
                <div className="grid gap-2">
                  {res.choices.categories.map((c) => (
                    <CategoryForm key={c.id} category={c} photos={res.photos} onDone={refresh} />
                  ))}
                </div>
              </Section>
              <Section
                icon={Users}
                title="Partners"
                count={res.choices.vendors.length}
                tip="A new commission applies to new bookings only. Old bookings keep the rate they were sold at."
                action={
                  <Button variant="outline" className="gap-2" onClick={() => create("partner")}>
                    <Plus className="h-4 w-4" /> Add partner
                  </Button>
                }
              >
                <div className="grid gap-2">
                  {res.choices.vendors.map((v) => (
                    <PartnerForm key={v.id} partner={v} onDone={refresh} />
                  ))}
                </div>
              </Section>
            </div>
          )}

          {view.startsWith("t-") && (
            <TruckPanels key={view} section={view.slice(2) as TruckSection} />
          )}

          {view === "delivery" && (
            <Section
              icon={Truck}
              title="Delivery bases"
              count={res.bases.length}
              tip="Each vendor can have its own yard or warehouse. Delivery fees are worked out from the base an item leaves from: trailers use the base picked below, partner items use their partner's base. Changes apply to new quotes only."
              action={<NewBase vendors={res.allVendors} onDone={refresh} />}
            >
              {res.bases.map((p) => (
                <BaseForm
                  key={p.id}
                  base={p}
                  users={res.basedResources.filter((r) => r.baseId === p.id)}
                  onDone={refresh}
                />
              ))}
              <TrailerBases bases={res.bases} trailers={res.basedResources} onDone={refresh} />
            </Section>
          )}

          {view === "payments" && <PaymentsLedger payments={res.payments} onOpen={setOpenId} />}

          {view === "messages" && (
            <Section
              icon={MailWarning}
              title="Failed messages"
              count={res.failed.length}
              tip="These emails/texts gave up after several tries. Fix the cause and tap “Try again”, or contact the person yourself."
            >
              {res.failed.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="Every message went out"
                  text="Nothing failed. Good news!"
                />
              ) : (
                <ul className="panel divide-y divide-border shadow-card">
                  {res.failed.map((m) => (
                    <FailedRow key={m.id} message={m} onDone={refresh} />
                  ))}
                </ul>
              )}
            </Section>
          )}

          {view === "suggestions" && (
            <Section
              icon={FilePen}
              title="Partner suggestions"
              count={res.drafts.length}
              tip="Partners can suggest a new description or photos for their own listings. Nothing changes on the site until you approve. Prices are never part of a suggestion."
            >
              {res.drafts.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="Nothing to review"
                  text="New suggestions from partners show up here."
                />
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {res.drafts.map((d) => (
                    <DraftCard key={d.id} draft={d} onDone={refresh} />
                  ))}
                </div>
              )}
            </Section>
          )}

          {view === "maintenance" && (
            <Section
              icon={Wrench}
              title="Maintenance"
              count={res.maintenance.length}
              tip="Problems reported here or by crew from their event link. Needs service or Damaged takes that item off the booking calendar until you resolve every such report on it. Notes never block bookings."
            >
              <ReportProblem items={res.maintenanceItems} onDone={refresh} />
              {res.maintenance.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="Nothing reported"
                  text="Problems you or the crew report show up here."
                />
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {res.maintenance.map((m) => (
                    <MaintenanceCard key={m.id} log={m} onDone={refresh} />
                  ))}
                </div>
              )}
              {res.releases.length > 0 && (
                <div className="panel space-y-2 p-5">
                  <p className="font-semibold">Recently released to service</p>
                  <ul className="space-y-2 text-sm">
                    {res.releases.map((r) => (
                      <li key={r.id}>
                        <span className="font-medium">{r.resourceName}</span> · {r.description}
                        <br />
                        <span className="text-muted-foreground">
                          Inspected by {r.by ?? "staff"} · {when(r.resolvedAt)} ·{" "}
                          {r.releaseNote ?? "no note"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>
          )}

          {view === "tasks" && (
            <Section
              icon={ListChecks}
              title="Tasks"
              count={res.tasks.filter((t) => !t.doneAt).length}
              tip="Team to-dos with an owner and a due day. Ticking one records who and when."
            >
              <AddTask onDone={refresh} />
              {res.tasks.length === 0 ? (
                <EmptyState icon={CheckCircle2} title="No tasks" text="Add one above." />
              ) : (
                <ul className="panel divide-y divide-border/60 shadow-card">
                  {res.tasks.map((t) => (
                    <TaskRow key={t.id} task={t} onDone={refresh} />
                  ))}
                </ul>
              )}
            </Section>
          )}

          {view === "reports" && (
            <Section
              icon={BarChart3}
              title="Reports"
              tip="Leads by the form they came from and where each sits in the pipeline; money taken per month."
            >
              <Card
                title="Money taken per month"
                sub="Payments recorded minus refunds, by Toronto calendar month. Last 12 months."
              >
                <RevenueChart rows={res.revenue} />
              </Card>
              <Card
                title="Leads by source and stage"
                sub="Source = the form used (old website = imported from WordPress). Visit links (utm) are tracked on bookings, not leads."
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-slate-500">
                        <th className="py-2 pr-4 font-medium">Source</th>
                        {LEAD_STAGES.map((st) => (
                          <th key={st} className="py-2 pr-4 font-medium capitalize">
                            {st}
                          </th>
                        ))}
                        <th className="py-2 pr-4 font-medium">Total</th>
                        <th className="py-2 font-medium">Won rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {res.pipeline.map((r) => (
                        <tr key={r.source} className="border-b last:border-0">
                          <td className="py-2 pr-4 font-medium capitalize text-slate-900">
                            {r.source}
                          </td>
                          {LEAD_STAGES.map((st) => (
                            <td key={st} className="py-2 pr-4">
                              {r.stages[st] ?? 0}
                            </td>
                          ))}
                          <td className="py-2 pr-4 font-semibold">{r.total}</td>
                          <td className="py-2">
                            {Math.round(((r.stages["won"] ?? 0) / r.total) * 100)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </Section>
          )}

          {view === "history" && (
            <Section
              icon={History}
              title="Change history"
              tip="The last 30 staff edits, newest first."
            >
              {res.edits.length === 0 ? (
                <EmptyState
                  icon={History}
                  title="No edits yet"
                  text="Changes you save show up here."
                />
              ) : (
                <ol className="panel p-5 shadow-card">
                  {res.edits.map((e) => (
                    <li
                      key={e.id}
                      className="relative border-l-2 border-border pb-5 pl-5 last:pb-0"
                    >
                      <span className="absolute -left-[7px] top-1 h-3 w-3 rounded-full bg-primary ring-4 ring-card" />
                      <p className="text-sm">
                        <strong>{e.by}</strong> changed a <strong>{e.entity}</strong>
                        <span className="text-muted-foreground"> · {when(e.at)}</span>
                      </p>
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">See what changed</summary>
                        <p className="mt-1 break-all rounded-lg bg-muted p-2 text-muted-foreground">
                          <span className="text-destructive line-through">{e.before}</span>
                          <br />→ <span className="text-foreground">{e.after}</span>
                        </p>
                      </details>
                    </li>
                  ))}
                </ol>
              )}
            </Section>
          )}
        </main>
      </div>

      {/* Booking detail panel, like an order drawer: opened from any booking row. */}
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(undefined)}>
        <SheetContent className="w-full overflow-y-auto p-0 sm:max-w-xl">
          {open && (
            <BookingDetail
              booking={open}
              stage={open.stage}
              onDone={refresh}
              payable={
                open.stage === "payment" ||
                (open.stage === "confirmed" && open.amountPaid < open.total)
              }
            />
          )}
        </SheetContent>
      </Sheet>

      <NewListingForm
        open={creating === "product"}
        onOpenChange={(o) => setCreating(o ? "product" : undefined)}
        choices={res.choices}
        photos={res.photos}
        onDone={refresh}
      />
      <CategoryForm
        open={creating === "category"}
        onOpenChange={(o) => setCreating(o ? "category" : undefined)}
        photos={res.photos}
        onDone={refresh}
      />
      <PartnerForm
        open={creating === "partner"}
        onOpenChange={(o) => setCreating(o ? "partner" : undefined)}
        onDone={refresh}
      />

      <CommandDialog open={palette} onOpenChange={setPalette}>
        <DialogTitle className="sr-only">Find anything</DialogTitle>
        <DialogDescription className="sr-only">
          Search bookings, products and pages
        </DialogDescription>
        <CommandInput placeholder="Type a customer, product or page…" />
        <CommandList className="max-h-[60vh]">
          <CommandEmpty>Nothing found. Try another word.</CommandEmpty>
          <CommandGroup heading="Go to">
            {nav
              .flatMap((g) => g.items)
              .map((i) => (
                <CommandItem
                  key={i.id}
                  value={`page ${i.label}`}
                  onSelect={() => {
                    go(i.id);
                    setPalette(false);
                  }}
                >
                  <i.icon className="mr-2" /> {i.label}
                  {!!i.count && <CommandShortcut>{i.count}</CommandShortcut>}
                </CommandItem>
              ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Add new">
            {createItems.map((c) => (
              <CommandItem
                key={c.id}
                value={`add new ${c.label}`}
                onSelect={() => {
                  setPalette(false);
                  create(c.id);
                }}
              >
                <Plus className="mr-2" /> Add a {c.label.toLowerCase()}
              </CommandItem>
            ))}
          </CommandGroup>
          {rows.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Bookings">
                {rows.map((r) => (
                  <CommandItem
                    key={r.id}
                    value={`booking ${r.customer.name} ${r.customer.email} ${r.items.map((i) => i.name).join(" ")} ${r.id}`}
                    onSelect={() => {
                      setPalette(false);
                      setOpenId(r.id);
                    }}
                  >
                    <CalendarCheck className="mr-2" />
                    <span className="min-w-0 flex-1 truncate">
                      {r.customer.name}{" "}
                      <span className="text-muted-foreground">· {shortDate(r.eventStart)}</span>
                    </span>
                    <Pill tone={STAGE[r.stage].tone}>{STAGE[r.stage].label}</Pill>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
          <CommandSeparator />
          <CommandGroup heading="Products">
            {res.listings.map((l) => (
              <CommandItem
                key={l.id}
                value={`product ${l.name} ${l.id}`}
                onSelect={() => {
                  setPalette(false);
                  go("products");
                  setProductQuery(l.name);
                }}
              >
                <Package className="mr-2" />
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <CommandShortcut>{money(l.price)}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}

const TIP_KEY = "gze-admin-tip-closed";

function QuickTip() {
  // Starts hidden so a closed tip never flashes in before localStorage is read.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      setOpen(localStorage.getItem(TIP_KEY) !== "1");
    } catch {
      setOpen(true);
    }
  }, []);
  if (!open) return null;
  return (
    <div className="relative mx-3 mb-3 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-600/20 p-4 pr-9 text-sm ring-1 ring-white/10">
      <button
        type="button"
        aria-label="Close tip"
        onClick={() => {
          setOpen(false);
          try {
            localStorage.setItem(TIP_KEY, "1");
          } catch {
            /* ignore */
          }
        }}
        className="absolute right-2 top-2 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        <X className="h-4 w-4" />
      </button>
      <p className="flex items-center gap-2 font-semibold text-white">
        <Lightbulb className="h-4 w-4 text-amber-300" /> Quick tip
      </p>
      <p className="mt-1 text-slate-300">
        Press <kbd className="rounded bg-white/10 px-1 text-xs">Ctrl K</kbd> to find a customer, a
        product or a page in a second.
      </p>
    </div>
  );
}

function UserChip() {
  const { data } = authClient.useSession();
  const user = data?.user;
  const name = user?.name || user?.email || "Staff";
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <div className="flex items-center gap-3">
      <span className="hidden text-right sm:block">
        <span className="block text-sm font-semibold leading-tight text-slate-900">{name}</span>
        {user?.email && user.name && (
          <span className="block text-xs text-slate-500">{user.email}</span>
        )}
      </span>
      <span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-brand text-sm font-bold text-white">
        {initials}
      </span>
    </div>
  );
}

/* ---------- dashboard ---------- */

type DashboardProps = {
  res: Loaded;
  rows: Row[];
  attention: Attention[];
  onOpen: (id: string) => void;
  go: Go;
  create: (c: Creating) => void;
};

function Dashboard({ res, rows, attention, onOpen, go, create }: DashboardProps) {
  const today = torontoParts(new Date().toISOString()).date;
  const todayRows = rows.filter((r) => torontoParts(r.eventStart).date === today);
  const { data } = authClient.useSession();
  const catalog = useCatalog();
  const first = data?.user.name?.split(" ")[0];
  const hour = Number(
    new Date().toLocaleString("en-CA", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }),
  );
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const owed = rows.filter((r) => r.stage !== "review");
  const nextConfirmed = res.confirmed[0];
  const published = res.listings.filter((l) => l.status === "published");
  const noPhoto = published.filter((l) => !l.images[0] && !catalog.getListing(l.id)?.images[0]);
  // Only partners that still sell a published product need a rate.
  const noCommission = res.choices.vendors.filter(
    (v) => v.commissionPct === null && published.some((l) => l.vendorId === v.id),
  );

  /** Real checks against the data, so the list ticks itself off. */
  const setup: { done: boolean; title: string; text: string; onClick: () => void }[] = [
    {
      done: res.bases.every((b) => !/tbd/i.test(b.baseAddress)),
      title: "Add the yard address",
      text: "Needed to work out delivery fees. Trailers can't be booked online without it.",
      onClick: () => go("delivery"),
    },
    {
      done: published.length > 0,
      title: "Publish your products",
      text: "Only published products show on the website.",
      onClick: () => go("products"),
    },
    {
      done: noPhoto.length === 0,
      title: "Give every product a photo",
      text: noPhoto.length
        ? `${noPhoto.length} published product${noPhoto.length > 1 ? "s have" : " has"} no photo.`
        : "Every published product has a photo.",
      onClick: () => go("products"),
    },
    {
      done: noCommission.length === 0,
      title: "Set partner commissions",
      text: noCommission.length
        ? `${noCommission.map((v) => v.name).join(", ")} ${noCommission.length > 1 ? "have" : "has"} no commission.`
        : "Every partner has a commission.",
      onClick: () => go("partners"),
    },
  ];
  const setupDone = setup.filter((x) => x.done).length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">
            {new Date().toLocaleDateString("en-CA", {
              timeZone: TZ,
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
            {greeting}
            {first ? `, ${first}` : ""}
          </h1>
        </div>
        <Button onClick={() => go("bookings")} className="gap-2">
          All bookings <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={CalendarDays}
          tone="bg-amber-100 text-amber-700"
          label="Today's bookings"
          value={String(todayRows.length)}
          sub={todayRows[0] ? `First at ${clock(todayRows[0].eventStart)}` : "Nothing today"}
          onClick={() => go("bookings")}
        />
        <KpiCard
          icon={CreditCard}
          tone="bg-violet-100 text-violet-700"
          label="Payments received"
          value={money(sum(res.payments.map((p) => p.amount)))}
          sub={`${res.payments.length} payment${res.payments.length === 1 ? "" : "s"}`}
          onClick={() => go("payments")}
        />
        <KpiCard
          icon={CalendarCheck}
          tone="bg-emerald-100 text-emerald-700"
          label="Upcoming confirmed"
          value={String(res.confirmed.length)}
          sub={nextConfirmed ? `Next: ${shortDate(nextConfirmed.eventStart)}` : "None booked yet"}
          onClick={() => go("bookings", "confirmed")}
        />
        <KpiCard
          icon={Wallet}
          tone="bg-sky-100 text-sky-700"
          label="Balance to collect"
          value={money(sum(owed.map(balance)))}
          sub={`From ${owed.filter((r) => balance(r) > 0).length} booking${owed.length === 1 ? "" : "s"}`}
          onClick={() => go("bookings")}
        />
      </div>

      <BookingCalendar rows={rows} onOpen={onOpen} initial="week" />

      <div className="grid gap-6 lg:grid-cols-3">
        {setupDone < setup.length && (
          <Card
            className="lg:col-span-2"
            title="Get your website ready"
            sub={`${setupDone} of ${setup.length} done — tap a step to do it`}
            action={<Rocket className="h-5 w-5 text-primary" />}
          >
            <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-brand transition-all"
                style={{ width: `${(setupDone / setup.length) * 100}%` }}
              />
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {setup.map((x) => (
                <li key={x.title}>
                  <button
                    type="button"
                    onClick={x.onClick}
                    className={cn(
                      "flex h-full w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition",
                      x.done
                        ? "border-emerald-200 bg-emerald-50/60"
                        : "border-slate-200 hover:border-primary hover:bg-slate-50",
                    )}
                  >
                    {x.done ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />
                    )}
                    <span>
                      <span
                        className={cn(
                          "block font-semibold",
                          x.done
                            ? "text-emerald-900 line-through decoration-emerald-400"
                            : "text-slate-900",
                        )}
                      >
                        {x.title}
                      </span>
                      <span className="block text-slate-500">{x.text}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card
          title="Quick actions"
          sub="The things you do most"
          className={setupDone < setup.length ? "" : "lg:col-span-3"}
        >
          <div
            className={cn("grid grid-cols-2 gap-2", setupDone === setup.length && "sm:grid-cols-4")}
          >
            {(
              [
                [CreditCard, "Payments", () => go("payments")],
                [CalendarDays, "Booking calendar", () => go("bookings")],
                [Plus, "Add product", () => create("product")],
                [Truck, "Delivery fees", () => go("delivery")],
              ] as const
            ).map(([Icon, label, onClick]) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 p-4 text-center text-sm font-medium text-slate-700 transition hover:-translate-y-0.5 hover:border-primary hover:text-primary hover:shadow-sm"
              >
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                {label}
              </button>
            ))}
          </div>
        </Card>
        <Card
          className="lg:col-span-3"
          title="Connections"
          sub="Which outside services are set up on the live site"
        >
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(res.connections).map(([name, on]) => (
              <li
                key={name}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm"
              >
                <span className="font-medium text-slate-700">{name}</span>
                <Pill tone={on ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}>
                  {on ? "Connected" : "Not set up"}
                </Pill>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-3"
          title="Bookings in the next 14 days"
          sub="Every booking not yet cancelled, by event day"
        >
          <UpcomingChart rows={rows} />
        </Card>
      </div>

      {res.sources.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card
            className="lg:col-span-3"
            title="Where bookings and orders come from"
            sub="By utm_source/utm_campaign link, or “direct” when none was used. Only tracks visits since Nov 2, 2026."
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-slate-500">
                    <th className="py-2 pr-4 font-medium">Source</th>
                    <th className="py-2 pr-4 font-medium">Campaign</th>
                    <th className="py-2 pr-4 font-medium">Orders</th>
                    <th className="py-2 pr-4 font-medium">Revenue</th>
                    <th className="py-2 font-medium">Avg order value</th>
                  </tr>
                </thead>
                <tbody>
                  {res.sources.map((s, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="py-2 pr-4 font-medium text-slate-900">{s.source}</td>
                      <td className="py-2 pr-4 text-slate-600">{s.campaign ?? "—"}</td>
                      <td className="py-2 pr-4">{s.count}</td>
                      <td className="py-2 pr-4">{money(s.revenue)}</td>
                      <td className="py-2">{money(s.aov)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          title="Coming up"
          sub="The next bookings, soonest first"
          action={
            <Button variant="ghost" size="sm" className="gap-1" onClick={() => go("bookings")}>
              See all <ChevronRight className="h-4 w-4" />
            </Button>
          }
          flush
        >
          {rows.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-slate-500">No bookings yet.</p>
          ) : (
            <BookingRows rows={rows.slice(0, 6)} onOpen={onOpen} compact />
          )}
        </Card>
        <Card title="Needs attention" sub="Tap a row to jump there">
          {attention.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-600">
                <PartyPopper className="h-7 w-7" />
              </span>
              <p className="font-semibold">All caught up!</p>
              <p className="text-sm text-slate-500">Nothing needs you right now.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {attention.map((a) => (
                <li key={a.text}>
                  <button
                    type="button"
                    onClick={a.onClick}
                    className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left text-sm transition hover:border-primary hover:bg-slate-50"
                  >
                    <span
                      className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", a.tone)}
                    >
                      <a.icon className="h-4 w-4" />
                    </span>
                    <span className="flex-1 text-slate-700">{a.text}</span>
                    <span className="font-semibold text-primary">{a.action}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {res.edits.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card
            className="lg:col-span-3"
            title="Recent activity"
            sub="The latest staff changes"
            action={
              <Button variant="ghost" size="sm" onClick={() => go("history")}>
                See all
              </Button>
            }
          >
            <ul className="space-y-2 text-sm">
              {res.edits.slice(0, 5).map((e) => (
                <li key={e.id} className="flex items-center gap-2">
                  <History className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="flex-1 text-slate-700">
                    <strong>{e.by}</strong> changed a <strong>{e.entity}</strong>
                  </span>
                  <span className="text-slate-500">{when(e.at)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}

function Card({
  title,
  sub,
  action,
  className,
  flush,
  children,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  className?: string;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cn("rounded-2xl border border-slate-200 bg-white shadow-sm", className)}>
      <div className="flex items-start justify-between gap-3 p-6 pb-4">
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {sub && <p className="text-sm text-slate-500">{sub}</p>}
        </div>
        {action}
      </div>
      <div className={flush ? "" : "px-6 pb-6"}>{children}</div>
    </section>
  );
}

function KpiCard({
  icon: Icon,
  tone,
  label,
  value,
  sub,
  urgent,
  onClick,
}: {
  icon: LucideIcon;
  tone: string;
  label: string;
  value: string;
  sub: string;
  urgent?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex items-start justify-between">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        <span className={cn("grid h-10 w-10 place-items-center rounded-xl", tone)}>
          <Icon className="h-5 w-5" />
        </span>
      </span>
      <span className="mt-2 block text-3xl font-bold tracking-tight text-slate-900">{value}</span>
      <span className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
        {urgent && <span className="h-2 w-2 rounded-full bg-rose-500" aria-label="Needs action" />}
        {sub}
      </span>
      <ArrowRight className="absolute bottom-5 right-5 h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-primary" />
    </button>
  );
}

/** Bookings per event day for the next 14 days (Toronto dates). Single series, so no legend. */
function UpcomingChart({ rows }: { rows: Row[] }) {
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() + i * 86_400_000);
    const key = d.toLocaleDateString("sv-SE", { timeZone: TZ });
    const these = rows.filter((r) => torontoParts(r.eventStart).date === key);
    return {
      label:
        i === 0
          ? "Today"
          : d.toLocaleDateString("en-CA", { timeZone: TZ, month: "short", day: "numeric" }),
      bookings: these.length,
      value: sum(these.map((r) => r.total)),
    };
  });
  const total = sum(days.map((d) => d.bookings));
  return (
    <div>
      <p className="mb-4 text-sm text-slate-500">
        <strong className="text-2xl font-bold text-slate-900">{total}</strong> booking
        {total === 1 ? "" : "s"} · {money(sum(days.map((d) => d.value)))} booked
      </p>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} margin={{ top: 4, right: 0, bottom: 0, left: -24 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              interval="preserveStartEnd"
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <Tooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof days)[number] | undefined;
                if (!active || !p) return null;
                return (
                  <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
                    <p className="font-semibold text-slate-900">{p.label}</p>
                    <p className="text-slate-600">
                      {p.bookings} booking{p.bookings === 1 ? "" : "s"} · {money(p.value)}
                    </p>
                  </div>
                );
              }}
            />
            <Bar
              dataKey="bookings"
              isAnimationActive={false}
              fill="var(--primary)"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function RevenueChart({ rows }: { rows: Loaded["revenue"] }) {
  const data = [...rows].reverse().map((r) => ({
    ...r,
    label: new Date(`${r.month}-15T12:00:00Z`).toLocaleDateString("en-CA", {
      month: "short",
      year: "2-digit",
    }),
  }));
  return (
    <div>
      <p className="mb-4 text-sm text-slate-500">
        <strong className="text-2xl font-bold text-slate-900">
          {money(sum(rows.map((r) => r.net)))}
        </strong>{" "}
        net in 12 months · {money(rows[0]?.net ?? 0)} this month
      </p>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <Tooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!active || !p) return null;
                return (
                  <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
                    <p className="font-semibold text-slate-900">{p.label}</p>
                    <p className="text-slate-600">
                      {money(p.paid)} taken · {money(p.refunded)} refunded
                    </p>
                    <p className="font-semibold text-slate-900">{money(p.net)} net</p>
                  </div>
                );
              }}
            />
            <Bar
              dataKey="net"
              isAnimationActive={false}
              fill="var(--primary)"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ---------- bookings table ---------- */

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

function BookingsTable({
  rows,
  filter,
  setFilter,
  onOpen,
}: {
  rows: Row[];
  filter: Stage | "all";
  setFilter: (s: Stage | "all") => void;
  onOpen: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [layout, setLayout] = useState<"list" | "calendar">("list");
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (filter === "all" || r.stage === filter) &&
      (r.customer.name.toLowerCase().includes(needle) ||
        r.customer.email.toLowerCase().includes(needle) ||
        r.items.some((i) => i.name.toLowerCase().includes(needle))),
  );
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Bookings</h1>
          <p className="text-sm text-slate-500">
            Tap a booking to see details, confirm, take payment or move it.
          </p>
        </div>
        <div
          className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          role="group"
          aria-label="Layout"
        >
          {(
            [
              ["list", List, "List"],
              ["calendar", CalendarDays, "Calendar"],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={layout === id}
              onClick={() => setLayout(id)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                layout === id ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={!shown.length}
          onClick={() =>
            downloadCsv(`bookings-${torontoParts(new Date().toISOString()).date}.csv`, [
              [
                "Booking",
                "Event date",
                "Start",
                "End",
                "Customer",
                "Email",
                "Items",
                "Status",
                "Total",
                "Paid",
                "Balance",
              ],
              ...shown.map((r) => [
                r.id,
                torontoParts(r.eventStart).date,
                torontoParts(r.eventStart).time,
                torontoParts(r.eventEnd).time,
                r.customer.name,
                r.customer.email,
                r.items.map((i) => i.name).join("; "),
                STAGE[r.stage].label,
                r.total.toFixed(2),
                r.amountPaid.toFixed(2),
                balance(r).toFixed(2),
              ]),
            ])
          }
        >
          Export CSV
        </Button>
        <div className="relative ml-auto min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            aria-label="Search bookings"
            placeholder="Search customer or item…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="bg-white pl-9"
          />
        </div>
      </div>
      {layout === "calendar" ? (
        <BookingCalendar rows={shown} onOpen={onOpen} />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-slate-100 text-slate-500">
                <CalendarCheck className="h-7 w-7" />
              </span>
              <p className="font-semibold">No bookings here</p>
              <p className="text-sm text-slate-500">
                {rows.length ? "Try another filter or search." : "New bookings show up here."}
              </p>
            </div>
          ) : (
            <BookingRows rows={shown} onOpen={onOpen} />
          )}
        </div>
      )}
    </section>
  );
}

/** Month grid (Sunday first) of bookings by Toronto event day. */
function BookingCalendar({
  rows,
  onOpen,
  initial = "month",
}: {
  rows: Row[];
  onOpen: (id: string) => void;
  initial?: "month" | "week";
}) {
  const today = torontoParts(new Date().toISOString()).date;
  const [anchor, setAnchor] = useState(today);
  const [mode, setMode] = useState(initial);
  const a = new Date(`${anchor}T00:00:00Z`);
  const y = a.getUTCFullYear();
  const m = a.getUTCMonth();
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const DAY = 86_400_000;
  const cells =
    mode === "month"
      ? (() => {
          const lead = new Date(Date.UTC(y, m, 1)).getUTCDay();
          const daysIn = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
          return Array.from({ length: Math.ceil((lead + daysIn) / 7) * 7 }, (_, i) => {
            const d = new Date(Date.UTC(y, m, i - lead + 1));
            return { key: day(d.getTime()), day: d.getUTCDate(), inMonth: d.getUTCMonth() === m };
          });
        })()
      : Array.from({ length: 7 }, (_, i) => {
          const d = new Date(a.getTime() + (i - a.getUTCDay()) * DAY);
          return { key: day(d.getTime()), day: d.getUTCDate(), inMonth: true };
        });
  const byDay = new Map<string, Row[]>();
  for (const r of [...rows].sort((p, q) => p.eventStart.localeCompare(q.eventStart))) {
    const k = torontoParts(r.eventStart).date;
    byDay.set(k, [...(byDay.get(k) ?? []), r]);
  }
  const shift = (n: number) =>
    setAnchor(mode === "month" ? day(Date.UTC(y, m + n, 1)) : day(a.getTime() + n * 7 * DAY));
  const fmt = (key: string, o: Intl.DateTimeFormatOptions) =>
    new Date(`${key}T00:00:00Z`).toLocaleDateString("en-CA", { ...o, timeZone: "UTC" });
  const title =
    mode === "month"
      ? fmt(anchor, { month: "long", year: "numeric" })
      : `${fmt(cells[0]!.key, { month: "short", day: "numeric" })} – ${fmt(cells[6]!.key, { month: "short", day: "numeric", year: "numeric" })}`;
  const todays = byDay.get(today) ?? [];
  const max = mode === "month" ? 3 : Infinity;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4">
        <h2 className="mr-auto text-lg font-semibold text-slate-900">{title}</h2>
        <div
          className="inline-flex rounded-lg border border-slate-200 p-0.5"
          role="group"
          aria-label="Calendar view"
        >
          {(["week", "month"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={mode === v}
              onClick={() => setMode(v)}
              className={cn(
                "rounded-md px-3 py-1 text-sm font-medium capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                mode === v ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              {v}
            </button>
          ))}
        </div>
        <Input
          type="date"
          aria-label="Go to date"
          value={anchor}
          onChange={(e) => e.target.value && setAnchor(e.target.value)}
          className="h-9 w-auto"
        />
        <Button variant="outline" size="sm" onClick={() => setAnchor(today)}>
          Today
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9"
          onClick={() => shift(-1)}
          aria-label={`Previous ${mode}`}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9"
          onClick={() => shift(1)}
          aria-label={`Next ${mode}`}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-3 text-sm">
        <span className="font-semibold text-slate-900">Today:</span>{" "}
        {todays.length ? (
          todays.map((r, i) => (
            <span key={r.id}>
              {i > 0 && " · "}
              <button
                type="button"
                onClick={() => onOpen(r.id)}
                className="text-primary underline-offset-2 hover:underline"
              >
                {clock(r.eventStart)} {r.customer.name}
              </button>
            </span>
          ))
        ) : (
          <span className="text-slate-500">no bookings</span>
        )}
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[44rem] grid-cols-7">
          {cells.slice(0, 7).map((c) => (
            <div
              key={`h-${c.key}`}
              className="border-b border-slate-100 bg-slate-50/80 px-2 py-2 text-center text-xs font-semibold uppercase tracking-wider text-slate-500"
            >
              {fmt(c.key, { weekday: "short" })}
            </div>
          ))}
          {cells.map((c) => {
            const these = byDay.get(c.key) ?? [];
            return (
              <div
                key={c.key}
                className={cn(
                  "border-b border-r border-slate-100 p-1.5 [&:nth-child(7n)]:border-r-0",
                  mode === "month" ? "min-h-28" : "min-h-72",
                  !c.inMonth && "bg-slate-50/60",
                  c.key === anchor && c.key !== today && "bg-primary/5",
                )}
              >
                <button
                  type="button"
                  onClick={() => setAnchor(c.key)}
                  aria-label={fmt(c.key, { weekday: "long", month: "long", day: "numeric" })}
                  className={cn(
                    "mb-1 grid h-7 w-7 place-items-center rounded-full text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    c.key === today
                      ? "bg-gradient-brand text-white"
                      : c.inMonth
                        ? "text-slate-700 hover:bg-slate-100"
                        : "text-slate-400",
                  )}
                >
                  {c.day}
                </button>
                <ul className="space-y-1">
                  {these.slice(0, max).map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => onOpen(r.id)}
                        className={cn(
                          "w-full rounded-md px-1.5 py-1 text-left text-[11px] font-medium transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          mode === "month" && "truncate",
                          STAGE[r.stage].tone,
                        )}
                        title={`${r.customer.name} · ${clock(r.eventStart)} · ${STAGE[r.stage].label}`}
                      >
                        {clock(r.eventStart)} {r.customer.name}
                        {mode === "week" && (
                          <span className="block font-normal opacity-80">
                            to {clock(r.eventEnd)} · {r.items.map((i) => i.name).join(", ")}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                  {these.length > max && (
                    <li>
                      <button
                        type="button"
                        onClick={() => {
                          setAnchor(c.key);
                          setMode("week");
                        }}
                        className="px-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                      >
                        +{these.length - max} more
                      </button>
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type Payment = Loaded["payments"][number];

/** Every payment, linked to its booking, customer, rental items and partners. */
function PaymentsLedger({
  payments,
  onOpen,
}: {
  payments: Payment[];
  onOpen: (bookingId: string) => void;
}) {
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [method, setMethod] = useState("");
  const [vendor, setVendor] = useState("");
  const [status, setStatus] = useState("");
  const needle = q.trim().toLowerCase();
  const vendors = [
    ...new Map(payments.flatMap((p) => p.items.map((i) => [i.vendorId, i.vendorName]))),
  ];
  const day = (iso: string) => torontoParts(iso).date;
  const shown = payments.filter(
    (p) =>
      (!from || day(p.at) >= from) &&
      (!to || day(p.at) <= to) &&
      (!method || p.method === method) &&
      (!status || p.booking.status === status) &&
      (!vendor || p.items.some((i) => i.vendorId === vendor)) &&
      (!needle ||
        [p.customer.name, p.customer.email, p.customer.phone ?? "", p.reference, p.booking.id]
          .concat(p.items.map((i) => i.name))
          .some((x) => x.toLowerCase().includes(needle))),
  );
  const total = sum(shown.map((p) => p.amount));
  const filtered = !!(q || from || to || method || vendor || status);
  return (
    <Section
      icon={Wallet}
      title="Payments"
      count={payments.length}
      tip="Every payment recorded against a booking. Tap a customer or partner to filter by them, a booking to open it, an item to see its page."
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search payments"
            placeholder="Customer, email, item, reference…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="bg-card pl-9"
          />
        </div>
        <Input
          aria-label="From date"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="bg-card"
        />
        <Input
          aria-label="To date"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="bg-card"
        />
        <select
          aria-label="Partner"
          value={vendor}
          onChange={(e) => setVendor(e.target.value)}
          className={SELECT}
        >
          <option value="">All partners</option>
          {vendors.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-3 lg:col-span-2">
          <select
            aria-label="Method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className={SELECT}
          >
            <option value="">Any method</option>
            {[...new Set(payments.map((p) => p.method))].map((m) => (
              <option key={m} value={m} className="capitalize">
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Booking status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className={SELECT}
          >
            <option value="">Any status</option>
            {[...new Set(payments.map((p) => p.booking.status))].map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>
          <strong>{shown.length}</strong> payment{shown.length === 1 ? "" : "s"} ·{" "}
          <strong>{money(total)}</strong> received
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={!shown.length}
          onClick={() =>
            downloadCsv(`payments-${day(new Date().toISOString())}.csv`, [
              [
                "Date",
                "Time",
                "Booking",
                "Customer",
                "Email",
                "Phone",
                "Items",
                "Method",
                "Reference",
                "Booking status",
                "Amount",
              ],
              ...shown.map((p) => [
                day(p.at),
                torontoParts(p.at).time,
                p.booking.id,
                p.customer.name,
                p.customer.email,
                p.customer.phone ?? "",
                p.items.map((i) => i.name).join("; "),
                p.method,
                p.reference,
                p.booking.status,
                p.amount.toFixed(2),
              ]),
            ])
          }
        >
          Export CSV
        </Button>
        {filtered && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setQ("");
              setFrom("");
              setTo("");
              setMethod("");
              setVendor("");
              setStatus("");
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <Muted>{payments.length ? "No payments match." : "No payments recorded yet."}</Muted>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[64rem] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="p-3">Paid on</th>
                <th className="p-3">Booking</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Rental items</th>
                <th className="p-3">Partner</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3">Method / reference</th>
                <th className="p-3 text-right">Booking total</th>
                <th className="p-3 text-right">Balance</th>
                <th className="p-3">Recorded by</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 align-top">
                  <td className="whitespace-nowrap p-3">{shortDate(p.at)}</td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => onOpen(p.booking.id)}
                      className="font-mono text-xs font-semibold text-primary hover:underline"
                    >
                      {p.booking.id.slice(0, 8).toUpperCase()}
                    </button>
                    <span className="block text-xs text-slate-500">
                      Event {shortDate(p.booking.eventStart)} ·{" "}
                      {p.booking.status.replace(/_/g, " ")}
                      {p.booking.paymentPlan === "deposit" && " · deposit plan"}
                      {p.booking.couponCode && ` · ${p.booking.couponCode}`}
                    </span>
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => setQ(p.customer.email)}
                      className="font-medium hover:text-primary hover:underline"
                      title="Show this customer's payments"
                    >
                      {p.customer.name}
                    </button>
                    <span className="block text-xs text-slate-500">{p.customer.email}</span>
                    {p.customer.phone && (
                      <span className="block text-xs text-slate-500">{p.customer.phone}</span>
                    )}
                  </td>
                  <td className="p-3">
                    <ul className="space-y-0.5">
                      {p.items.map((i) => (
                        <li key={i.listingId}>
                          <a
                            href={`/rentals/${i.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:text-primary hover:underline"
                          >
                            {i.name}
                          </a>{" "}
                          <span className="text-xs text-slate-500">{money(i.lineTotal)}</span>
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="p-3">
                    {[...new Map(p.items.map((i) => [i.vendorId, i])).values()].map((i) => (
                      <button
                        key={i.vendorId}
                        type="button"
                        onClick={() => setVendor(i.vendorId)}
                        className="block text-left hover:text-primary hover:underline"
                        title="Show this partner's payments"
                      >
                        {i.vendorName}
                        {i.commissionAmount > 0 && (
                          <span className="text-xs text-slate-500">
                            {" "}
                            · commission{" "}
                            {money(
                              sum(
                                p.items
                                  .filter((x) => x.vendorId === i.vendorId)
                                  .map((x) => x.commissionAmount),
                              ),
                            )}
                          </span>
                        )}
                      </button>
                    ))}
                  </td>
                  <td className="p-3 text-right font-semibold">{money(p.amount)}</td>
                  <td className="p-3">
                    <span className="capitalize">{p.method}</span>
                    <span className="block font-mono text-xs text-slate-500">{p.reference}</span>
                  </td>
                  <td className="p-3 text-right">{money(p.booking.total)}</td>
                  <td className="p-3 text-right">
                    {money(Math.max(0, p.booking.total - p.booking.amountPaid))}
                  </td>
                  <td className="p-3 text-xs text-slate-500">{p.recordedBy ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function BookingRows({
  rows,
  onOpen,
  compact,
}: {
  rows: Row[];
  onOpen: (id: string) => void;
  compact?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-y border-slate-100 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-6 py-3 font-semibold">Event</th>
            <th className="px-4 py-3 font-semibold">Customer</th>
            {!compact && <th className="hidden px-4 py-3 font-semibold md:table-cell">Items</th>}
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 text-right font-semibold">Total</th>
            {!compact && (
              <th className="hidden px-6 py-3 text-right font-semibold sm:table-cell">Paid</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr
              key={r.id}
              tabIndex={0}
              onClick={() => onOpen(r.id)}
              onKeyDown={(e) =>
                (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(r.id))
              }
              className="cursor-pointer transition hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
              aria-label={`Open booking for ${r.customer.name}`}
            >
              <td className="whitespace-nowrap px-6 py-4">
                <p className="font-semibold text-slate-900">{shortDate(r.eventStart)}</p>
                <p className="text-xs text-slate-500">
                  {clock(r.eventStart)} – {clock(r.eventEnd)}
                </p>
              </td>
              <td className="px-4 py-4">
                <span className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                    {initials(r.customer.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-900">
                      {r.customer.name}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {r.customer.email}
                    </span>
                  </span>
                </span>
              </td>
              {!compact && (
                <td className="hidden max-w-56 px-4 py-4 md:table-cell">
                  <span className="block truncate text-slate-700">{r.items[0]?.name}</span>
                  {r.items.length > 1 && (
                    <span className="text-xs text-slate-500">+{r.items.length - 1} more</span>
                  )}
                </td>
              )}
              <td className="whitespace-nowrap px-4 py-4">
                <Pill tone={STAGE[r.stage].tone}>{STAGE[r.stage].label}</Pill>
              </td>
              <td className="whitespace-nowrap px-4 py-4 text-right font-semibold text-slate-900">
                {money(r.total)}
              </td>
              {!compact && (
                <td className="hidden whitespace-nowrap px-6 py-4 text-right text-slate-500 sm:table-cell">
                  {r.amountPaid >= r.total ? (
                    <span className="font-medium text-emerald-700">Paid</span>
                  ) : (
                    money(r.amountPaid)
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Loaded = Extract<Awaited<ReturnType<typeof getApprovalQueue>>, { state: "ok" }>;
type Booking = Loaded["queue"][number];
type Failed = Loaded["failed"][number];
type Draft = Loaded["drafts"][number];
type Base = Loaded["bases"][number];
type ListingRow = Loaded["listings"][number];
type Choices = Loaded["choices"];
type CategoryRow = Choices["categories"][number];
type PartnerRow = Choices["vendors"][number];
type Result = { ok: boolean; error?: string };

/* ---------- small building blocks ---------- */

function Section({
  icon: Icon,
  title,
  count,
  tip,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  count?: number;
  tip?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </span>
          {title}
          {count !== undefined && (
            <span className="rounded-full bg-muted px-2 text-sm font-medium text-muted-foreground">
              {count}
            </span>
          )}
        </h2>
        {action}
      </div>
      {tip && (
        <p className="flex gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
          {tip}
        </p>
      )}
      {children}
    </section>
  );
}

function EmptyState({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  return (
    <div className="panel flex flex-col items-center gap-2 px-6 py-12 text-center shadow-card">
      <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
        <Icon className="h-8 w-8" />
      </span>
      <p className="text-lg font-semibold">{title}</p>
      {text && <p className="max-w-sm text-sm text-muted-foreground">{text}</p>}
    </div>
  );
}

const Muted = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

const Pill = ({ tone, children }: { tone: string; children: ReactNode }) => (
  <span
    className={cn(
      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
      tone,
    )}
  >
    {children}
  </span>
);

const ErrorText = ({ error }: { error?: string | undefined }) =>
  error ? (
    <p role="alert" className="flex w-full items-center gap-2 text-sm text-destructive">
      <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
    </p>
  ) : null;

/** Submit button with a spinner while busy. */
const SaveButton = ({
  busy,
  children,
  className,
}: {
  busy: boolean;
  children: ReactNode;
  className?: string;
}) => (
  <Button type="submit" disabled={busy} className={cn("gap-2", className)}>
    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
    {children}
  </Button>
);

/** busy/error state around one server action; refreshes the page data on success. */
function useAction(onDone: () => void, success?: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function run(call: () => Promise<Result>, message = success) {
    setBusy(true);
    setError(undefined);
    const r = await call();
    setBusy(false);
    if (r.ok) {
      if (message) toast.success(message);
      onDone();
    } else setError(r.error);
  }
  return { busy, error, run };
}

/** Slide-in editing panel, so long forms don't clutter the page. */
function EditSheet({
  trigger,
  title,
  description,
  open,
  onOpenChange,
  full,
  children,
}: {
  trigger?: ReactNode;
  title: string;
  description?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Full-screen editor (products). */
  full?: boolean;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger && <SheetTrigger asChild>{trigger}</SheetTrigger>}
      <SheetContent
        className={cn("w-full overflow-y-auto", full ? "sm:max-w-none" : "sm:max-w-lg")}
      >
        <SheetHeader className="mb-6">
          <SheetTitle className="text-xl">{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

const Field = ({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) => (
  <div className={cn("space-y-1.5", className)}>
    <Label htmlFor={htmlFor} className="font-semibold">
      {label}
    </Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>
);

const SELECT = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

/* ---------- bookings ---------- */

type CardProps = { booking: Booking; onDone: () => void; payable?: boolean | undefined };

function DateChip({ iso }: { iso: string }) {
  const d = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleString("en-CA", { timeZone: TZ, ...o });
  return (
    <div className="w-16 shrink-0 overflow-hidden rounded-2xl border border-border bg-card text-center shadow-sm">
      <div className="bg-gradient-brand py-1 text-xs font-bold uppercase text-white">
        {part({ month: "short" })}
      </div>
      <div className="py-1 text-2xl font-bold leading-tight">{part({ day: "numeric" })}</div>
      <div className="pb-1 text-xs text-muted-foreground">{part({ weekday: "short" })}</div>
    </div>
  );
}

function BookingDetail({ booking: b, stage, onDone, payable }: CardProps & { stage: Stage }) {
  const sameDay = torontoParts(b.eventStart).date === torontoParts(b.eventEnd).date;
  const paidPct = b.total > 0 ? Math.min(100, (b.amountPaid / b.total) * 100) : 0;
  const contact =
    "grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-primary hover:text-white";
  return (
    <div className="flex min-h-full flex-col">
      <div className="border-b border-slate-100 p-6 pr-14">
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-gradient-brand text-lg font-bold text-white">
            {initials(b.customer.name)}
          </span>
          <div className="min-w-0">
            <SheetTitle className="truncate text-xl">{b.customer.name}</SheetTitle>
            <SheetDescription className="mt-1 flex flex-wrap items-center gap-2">
              <Pill tone={STAGE[stage].tone}>{STAGE[stage].label}</Pill>
              <span className="text-xs text-slate-500">Booking {b.id.slice(0, 8)}</span>
            </SheetDescription>
          </div>
        </div>
        <div className="mt-5 flex gap-3">
          <a
            href={`mailto:${b.customer.email}`}
            className={contact}
            aria-label={`Email ${b.customer.email}`}
            title={b.customer.email}
          >
            <Mail className="h-5 w-5" />
          </a>
          {b.customer.phone && (
            <a
              href={`tel:${b.customer.phone}`}
              className={contact}
              aria-label={`Call ${b.customer.phone}`}
              title={b.customer.phone}
            >
              <Phone className="h-5 w-5" />
            </a>
          )}
          <span className="flex min-w-0 flex-col justify-center text-sm">
            <span className="truncate text-slate-700">{b.customer.email}</span>
            {b.customer.phone && <span className="text-slate-500">{b.customer.phone}</span>}
          </span>
        </div>
      </div>

      {b.holdExpiresAt && (
        <p className="flex items-center gap-2 bg-amber-50 px-6 py-2.5 text-sm text-amber-900">
          <Timer className="h-4 w-4 shrink-0" /> Hold expires{" "}
          <strong>{when(b.holdExpiresAt)}</strong>
        </p>
      )}

      <div className="flex-1 space-y-6 p-6">
        <div className="flex gap-4">
          <DateChip iso={b.eventStart} />
          <div className="space-y-1.5 text-sm">
            <p className="flex items-center gap-2 font-medium text-slate-900">
              <Clock className="h-4 w-4 shrink-0 text-slate-400" />
              {sameDay
                ? `${clock(b.eventStart)} – ${clock(b.eventEnd)}`
                : `${when(b.eventStart)} – ${when(b.eventEnd)}`}
            </p>
            <p className="flex items-start gap-2 text-slate-600">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              {b.address}
            </p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
            >
              <Navigation className="h-4 w-4" /> Open in Google Maps
            </a>
          </div>
        </div>

        <div>
          <h3 className="mb-1 text-sm font-semibold uppercase tracking-wider text-slate-500">
            Items
          </h3>
          <ul className="divide-y divide-slate-100">
            {b.items.map((i) => (
              <ItemRow key={i.id} item={i} onDone={onDone} />
            ))}
          </ul>
        </div>

        <EventChecklist bookingId={b.id} />

        <div className="space-y-2 rounded-2xl bg-slate-50 p-4 text-sm">
          <p className="flex justify-between text-slate-600">
            Paid so far <span className="font-medium text-slate-900">{money(b.amountPaid)}</span>
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${paidPct}%` }} />
          </div>
          <p className="flex justify-between text-slate-600">
            Still owed <span className="font-medium text-slate-900">{money(balance(b))}</span>
          </p>
          <p className="flex items-baseline justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
            Total <span className="text-2xl">{money(b.total)}</span>
          </p>
        </div>
      </div>

      <div className="sticky bottom-0 border-t border-slate-100 bg-white">
        <BookingActions booking={b} onDone={onDone} payable={payable} />
      </div>
    </div>
  );
}

/** Event-day checklist with who/when; crew tick the same list from their link. */
function EventChecklist({ bookingId }: { bookingId: string }) {
  const [tasks, setTasks] = useState<TaskTicks | null>(null);
  const [error, setError] = useState("");
  const load = () =>
    eventTasksFn({ data: { id: bookingId } }).then((r) => {
      if (r.tasks) setTasks(r.tasks);
      else setError(r.error ?? "Couldn't load the checklist.");
    });
  const tick = async (task: string, done: boolean) => {
    setError("");
    const r = await tickTaskFn({ data: { id: bookingId, task, done } });
    if (!r.ok) setError(r.error ?? "Couldn't save.");
    await load();
  };
  const done = tasks ? TASK_NAMES.filter((t) => tasks[t]).length : 0;
  return (
    <details
      className="rounded-2xl border border-slate-100 p-4"
      onToggle={(e) => e.currentTarget.open && !tasks && load()}
    >
      <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wider text-slate-500">
        Event checklist {tasks && `· ${done}/${TASK_NAMES.length}`}
      </summary>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      {!tasks && !error && <p className="mt-2 text-sm text-slate-500">Loading…</p>}
      {tasks &&
        EVENT_TASKS.map(([group, list]) => (
          <div key={group} className="mt-3">
            <p className="text-xs font-semibold text-slate-500">{group}</p>
            <ul className="mt-1 space-y-1">
              {list.map((t) => (
                <li key={t}>
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4"
                      checked={!!tasks[t]}
                      onChange={(e) => tick(t, e.target.checked)}
                    />
                    <span>
                      {t}
                      {tasks[t] && (
                        <span className="block text-xs text-slate-500">
                          {tasks[t].by} · {when(tasks[t].at)}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </details>
  );
}

/** "YYYY-MM-DD" and "HH:MM" of an instant on Ontario wall-clock time. */
const torontoParts = (iso: string) => {
  const [date, time] = new Date(iso).toLocaleString("sv-SE", { timeZone: TZ }).split(" ");
  return { date: date!, time: time!.slice(0, 5) };
};
/** Makes a fresh customer link (where they can pay online) and copies it to the clipboard. */
function PaymentLink({ bookingId }: { bookingId: string }) {
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string>();
  if (url)
    return (
      <Input
        readOnly
        value={url}
        className="w-full font-mono text-xs"
        onFocus={(e) => e.currentTarget.select()}
      />
    );
  return (
    <Button
      variant="outline"
      className="gap-2"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const r = await paymentLinkFn({ data: { id: bookingId } });
        setBusy(false);
        if (!r.ok || !r.url) {
          toast.error(r.error ?? "Couldn't make that link.");
          return;
        }
        setUrl(r.url);
        await navigator.clipboard?.writeText(r.url).catch(() => {});
        toast.success("Payment link copied — send it to the customer");
      }}
    >
      <LinkIcon className="h-4 w-4" /> {busy ? "Making link…" : "Customer payment link"}
    </Button>
  );
}

function BookingActions({ booking: b, onDone, payable }: CardProps) {
  const [mode, setMode] = useState<"idle" | "cancel" | "reschedule" | "pay" | "gap">("idle");
  const [amount, setAmount] = useState(String(Math.round((b.total - b.amountPaid) * 100) / 100));
  const [reference, setReference] = useState("");
  const [refund, setRefund] = useState(String(b.amountPaid));
  const [reason, setReason] = useState("");
  const success = {
    idle: undefined,
    cancel: "Booking cancelled",
    reschedule: "Booking moved",
    pay: "Payment saved",
    gap: "Gap saved",
  }[mode];
  const [gap, setGap] = useState("30");
  const { busy, error, run } = useAction(() => {
    setMode("idle");
    onDone();
  }, success);
  const start = torontoParts(b.eventStart);
  const [date, setDate] = useState(start.date);
  const [from, setFrom] = useState(start.time);
  const [to, setTo] = useState(torontoParts(b.eventEnd).time);

  return (
    <div className="space-y-3 border-t border-border p-5 text-sm">
      {mode === "idle" && (
        <div className="flex flex-wrap gap-2">
          {b.status === "pending_approval" && b.amountPaid > 0 && (
            <Button
              disabled={busy}
              className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={() =>
                void run(() => approveBookingFn({ data: { id: b.id } }), "Booking confirmed")
              }
            >
              <Check className="h-4 w-4" /> Approve &amp; confirm
            </Button>
          )}
          {payable && (
            <Button className="gap-2" onClick={() => setMode("pay")}>
              <Wallet className="h-4 w-4" /> Record payment
            </Button>
          )}
          {payable && <PaymentLink bookingId={b.id} />}
          <Button variant="outline" className="gap-2" onClick={() => setMode("reschedule")}>
            <CalendarClock className="h-4 w-4" /> Reschedule
          </Button>
          <Button variant="outline" className="gap-2" onClick={() => setMode("gap")}>
            <Clock className="h-4 w-4" /> Extra gap after
          </Button>
          <Button
            variant="outline"
            className="gap-2 text-destructive hover:text-destructive"
            onClick={() => setMode("cancel")}
          >
            <Ban className="h-4 w-4" /> Cancel booking
          </Button>
        </div>
      )}
      {mode === "pay" && (
        <form
          className="grid gap-3 rounded-xl bg-emerald-50 p-4 sm:grid-cols-[auto_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() =>
              markPaidFn({ data: { bookingId: b.id, amount: Number(amount), reference } }),
            );
          }}
        >
          <p className="text-emerald-900 sm:col-span-3">
            Only for money you have <strong>actually received</strong> (e-transfer, card terminal).
            A deposit confirms the booking.
          </p>
          <Field label="Amount received ($)" htmlFor={`amount-${b.id}`}>
            <Input
              id={`amount-${b.id}`}
              type="number"
              min={0.01}
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-36 bg-white"
            />
          </Field>
          <Field label="Reference (e-transfer #, receipt)" htmlFor={`ref-${b.id}`}>
            <Input
              id={`ref-${b.id}`}
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="bg-white"
            />
          </Field>
          <div className="flex items-end gap-2">
            <SaveButton busy={busy}>Save payment</SaveButton>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setMode("idle")}>
              Back
            </Button>
          </div>
        </form>
      )}
      {mode === "cancel" && b.amountPaid > 0 && (
        <form
          className="grid gap-3 rounded-xl bg-red-50 p-4 sm:grid-cols-[auto_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () => refundBookingFn({ data: { bookingId: b.id, amount: Number(refund), reason } }),
              "Refunded and cancelled",
            );
          }}
        >
          <p className="text-red-900 sm:col-span-3">
            <AlertTriangle className="mr-1 inline h-4 w-4 text-destructive" />
            {money(b.amountPaid)} was paid. Card payments are refunded through Stripe; e-transfer or
            cash you pay back by hand (it is only recorded here). Then the booking is cancelled, its
            time is freed and the customer is told. 0 keeps the payment.
          </p>
          <Field label="Refund amount" htmlFor={`refund-${b.id}`}>
            <Input
              id={`refund-${b.id}`}
              type="number"
              min={0}
              max={b.amountPaid}
              step="0.01"
              required
              value={refund}
              onChange={(e) => setRefund(e.target.value)}
              className="w-36 bg-white"
            />
          </Field>
          <Field label="Reason" htmlFor={`reason-${b.id}`}>
            <Input
              id={`reason-${b.id}`}
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="bg-white"
            />
          </Field>
          <div className="flex items-end gap-2">
            <Button type="submit" variant="destructive" disabled={busy} className="gap-2">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}{" "}
              Refund &amp; cancel
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setMode("idle")}>
              Back
            </Button>
          </div>
        </form>
      )}
      {mode === "cancel" && b.amountPaid === 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-4">
          <AlertTriangle className="h-5 w-5 text-destructive" />
          <span className="flex-1 text-red-900">
            Cancel this booking and release its time? The customer is told.
          </span>
          <Button
            variant="destructive"
            disabled={busy}
            className="gap-2"
            onClick={() => run(() => cancelBookingFn({ data: { id: b.id } }))}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />} Yes,
            cancel
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setMode("idle")}>
            No, keep it
          </Button>
        </div>
      )}
      {mode === "gap" && (
        <form
          className="grid gap-3 rounded-xl bg-amber-50 p-4 sm:grid-cols-[1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => extraGapFn({ data: { bookingId: b.id, minutes: Number(gap) } }));
          }}
        >
          <p className="text-amber-900 sm:col-span-2">
            Keeps the trailer free for longer after this event, on top of the normal buffer (big
            setup, long drive). The customer&apos;s time and price don&apos;t change. 0 removes it.
          </p>
          <Field label="Extra minutes" htmlFor={`gap-${b.id}`}>
            <Input
              id={`gap-${b.id}`}
              type="number"
              min={0}
              max={720}
              step={15}
              required
              value={gap}
              onChange={(e) => setGap(e.target.value)}
              className="w-36 bg-white"
            />
          </Field>
          <div className="flex items-end gap-2">
            <SaveButton busy={busy}>Save gap</SaveButton>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setMode("idle")}>
              Back
            </Button>
          </div>
        </form>
      )}
      {mode === "reschedule" && (
        <form
          className="grid gap-3 rounded-xl bg-sky-50 p-4 sm:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() =>
              rescheduleBookingFn({
                data: {
                  bookingId: b.id,
                  start: torontoTime(date, from),
                  end: torontoTime(date, to),
                },
              }),
            );
          }}
        >
          <Field label="New date" htmlFor={`date-${b.id}`}>
            <Input
              id={`date-${b.id}`}
              type="date"
              required
              min={torontoParts(new Date().toISOString()).date}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="bg-white"
            />
          </Field>
          <Field label="Start" htmlFor={`from-${b.id}`}>
            <Input
              id={`from-${b.id}`}
              type="time"
              required
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="bg-white"
            />
          </Field>
          <Field label="End" htmlFor={`to-${b.id}`}>
            <Input
              id={`to-${b.id}`}
              type="time"
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="bg-white"
            />
          </Field>
          <div className="flex items-end gap-2">
            <SaveButton busy={busy}>Move</SaveButton>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setMode("idle")}>
              Back
            </Button>
          </div>
        </form>
      )}
      <ErrorText error={error} />
    </div>
  );
}

type Item = {
  id: string;
  name: string;
  vendor: string;
  qty: number;
  lineTotal: number;
  approval: string;
  route: boolean;
};

const APPROVAL: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting", tone: "bg-amber-100 text-amber-800" },
  confirmed: { label: "Confirmed", tone: "bg-emerald-100 text-emerald-800" },
  declined: { label: "Declined", tone: "bg-red-100 text-red-800" },
};

function ItemRow({ item, onDone }: { item: Item; onDone: () => void }) {
  const [fee, setFee] = useState("");
  const { busy, error, run } = useAction(onDone);
  const feeId = `fee-${item.id}`;
  const status = APPROVAL[item.approval] ?? { label: item.approval, tone: "bg-muted" };

  const decide = (approve: boolean) =>
    run(
      () =>
        decidePartnerItem({
          data: { itemId: item.id, approve, deliveryFee: approve && fee ? Number(fee) : undefined },
        }),
      approve ? "Confirmed" : "Marked not available",
    );

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      <div className="space-y-0.5">
        <p className="font-medium">
          {item.qty} × {item.name}
        </p>
        <p className="text-muted-foreground">
          {item.vendor} · {money(item.lineTotal)}
        </p>
        {item.route && item.approval === "pending" && (
          <p className="flex items-center gap-1.5 text-amber-800">
            <Truck className="h-4 w-4" /> Long delivery — check the route before payment.
          </p>
        )}
      </div>
      {item.approval === "pending" ? (
        <div className="flex flex-wrap items-end gap-2">
          <div hidden={item.route} className="space-y-1">
            <Label htmlFor={feeId} className="text-xs">
              Partner delivery ($, optional)
            </Label>
            <Input
              id={feeId}
              type="number"
              min={0}
              step="0.01"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              className="h-9 w-32 bg-white"
            />
          </div>
          <Button
            disabled={busy}
            className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
            onClick={() => decide(true)}
          >
            <Check className="h-4 w-4" /> {item.route ? "Route OK" : "Yes, confirm"}
          </Button>
          <Button
            disabled={busy}
            variant="outline"
            className="gap-1.5 text-destructive hover:text-destructive"
            onClick={() => decide(false)}
          >
            <X className="h-4 w-4" /> {item.route ? "Can't deliver" : "Not available"}
          </Button>
        </div>
      ) : (
        <Pill tone={status.tone}>{status.label}</Pill>
      )}
      <ErrorText error={error} />
    </li>
  );
}

function FailedRow({ message: m, onDone }: { message: Failed; onDone: () => void }) {
  const { busy, error, run } = useAction(onDone, "Sending again");
  return (
    <li className="flex flex-wrap items-center gap-4 p-4 text-sm">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-100 text-red-700">
        <MailWarning className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium capitalize">
          {m.kind.replaceAll("_", " ")} → <span className="normal-case">{m.to}</span>
        </p>
        <p className="text-muted-foreground">
          {m.bookingId
            ? `Booking ${m.bookingId.slice(0, 8)}`
            : `Order ${m.storeOrderId?.slice(0, 8)}`}
          {` · ${m.attempts} tries`}
        </p>
        {m.lastError && <p className="mt-1 break-all text-xs text-red-700">{m.lastError}</p>}
      </div>
      <Button
        variant="outline"
        className="gap-2"
        disabled={busy}
        onClick={() => run(() => retryMessageFn({ data: { id: m.id } }))}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}{" "}
        Try again
      </Button>
      <ErrorText error={error} />
    </li>
  );
}

const SEVERITY = {
  note: { label: "Note", chip: "bg-slate-100 text-slate-700", edge: "border-l-slate-400" },
  needs_service: {
    label: "Needs service",
    chip: "bg-amber-100 text-amber-800",
    edge: "border-l-amber-500",
  },
  damaged: { label: "Damaged", chip: "bg-red-100 text-red-800", edge: "border-l-red-600" },
} as const;

function ReportProblem({
  items,
  onDone,
}: {
  items: Loaded["maintenanceItems"];
  onDone: () => void;
}) {
  const [resourceId, setResourceId] = useState("");
  const [severity, setSeverity] = useState<keyof typeof SEVERITY>("needs_service");
  const [description, setDescription] = useState("");
  const { busy, error, run } = useAction(() => {
    setDescription("");
    onDone();
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(
      () => reportMaintenanceFn({ data: { resourceId, severity, description } }),
      severity === "note" ? "Note saved" : "Taken off the booking calendar",
    );
  };
  return (
    <form onSubmit={submit} className="panel mb-6 grid gap-4 p-5 shadow-card">
      <p className="flex items-center gap-2 font-semibold">
        <Wrench className="h-4 w-4" aria-hidden /> Report a problem
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="mx-item">Item</Label>
        <select
          id="mx-item"
          required
          value={resourceId}
          onChange={(e) => setResourceId(e.target.value)}
          className="h-10 rounded-md border bg-background px-3 text-sm"
        >
          <option value="">Choose an item…</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
              {i.active ? "" : " (out of service)"}
            </option>
          ))}
        </select>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">How serious?</legend>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(SEVERITY) as (keyof typeof SEVERITY)[]).map((k) => (
            <label
              key={k}
              className={`flex min-h-10 cursor-pointer items-center justify-center rounded-lg border-2 px-2 text-center text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${severity === k ? `${SEVERITY[k].chip} border-current` : "border-border"}`}
            >
              <input
                type="radio"
                name="mx-severity"
                className="sr-only"
                checked={severity === k}
                onChange={() => setSeverity(k)}
              />
              {SEVERITY[k].label}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {severity === "note"
            ? "Just recorded — the item stays bookable."
            : "The item can't be booked until you mark this resolved."}
        </p>
      </fieldset>
      <div className="grid gap-1.5">
        <Label htmlFor="mx-what">What's wrong?</Label>
        <Textarea
          id="mx-what"
          required
          maxLength={2000}
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <Button
        type="submit"
        className="w-fit gap-2"
        disabled={busy || !resourceId || !description.trim()}
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save report
      </Button>
      <ErrorText error={error} />
    </form>
  );
}

/** Today in Toronto as YYYY-MM-DD, to compare with a task's due day. */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });

function AddTask({ onDone }: { onDone: () => void }) {
  const [v, setV] = useState({ title: "", owner: "", dueOn: "" });
  const { busy, error, run } = useAction(() => {
    setV({ title: "", owner: "", dueOn: "" });
    onDone();
  });
  return (
    <form
      className="panel grid gap-3 p-5 shadow-card sm:grid-cols-[1fr_10rem_10rem_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => addTaskFn({ data: { title: v.title, owner: v.owner, dueOn: v.dueOn || null } }),
          "Task added",
        );
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="task-title">Task</Label>
        <Input
          id="task-title"
          value={v.title}
          onChange={(e) => setV({ ...v, title: e.target.value })}
          placeholder="Call supplier about the bouncer"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="task-owner">Owner</Label>
        <Input
          id="task-owner"
          value={v.owner}
          onChange={(e) => setV({ ...v, owner: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="task-due">Due</Label>
        <Input
          id="task-due"
          type="date"
          value={v.dueOn}
          onChange={(e) => setV({ ...v, dueOn: e.target.value })}
        />
      </div>
      <Button type="submit" disabled={busy || !v.title.trim()} className="gap-2">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        Add
      </Button>
      <ErrorText error={error} />
    </form>
  );
}

function TaskRow({ task: t, onDone }: { task: Loaded["tasks"][number]; onDone: () => void }) {
  const { busy, error, run } = useAction(onDone);
  const late = !t.doneAt && t.dueOn && t.dueOn < today();
  return (
    <li className="flex flex-wrap items-center gap-3 p-4">
      <input
        type="checkbox"
        aria-label={`Done: ${t.title}`}
        className="h-5 w-5 accent-primary"
        checked={!!t.doneAt}
        disabled={busy}
        onChange={(e) => void run(() => taskDoneFn({ data: { id: t.id, done: e.target.checked } }))}
      />
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium", t.doneAt && "text-muted-foreground line-through")}>
          {t.title}
        </p>
        <p className="text-xs text-muted-foreground">
          {t.owner || "No owner"}
          {t.dueOn && (
            <span className={cn(late && "font-semibold text-destructive")}>
              {" "}
              · due {t.dueOn}
              {late && " (late)"}
            </span>
          )}
          {t.doneAt && ` · done by ${t.by ?? "staff"} · ${when(t.doneAt)}`}
        </p>
        <ErrorText error={error} />
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Delete ${t.title}`}
        disabled={busy}
        onClick={() => void run(() => deleteTaskFn({ data: { id: t.id } }), "Task deleted")}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  );
}

function MaintenanceCard({
  log: m,
  onDone,
}: {
  log: Loaded["maintenance"][number];
  onDone: () => void;
}) {
  const { busy, error, run } = useAction(onDone);
  const [note, setNote] = useState("");
  const s = SEVERITY[m.severity];
  const blocking = m.severity !== "note";
  return (
    <article className={`panel space-y-3 border-l-4 p-5 shadow-card ${s.edge}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{m.resourceName}</p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.chip}`}>
          {s.label}
        </span>
      </header>
      <p className="whitespace-pre-wrap text-sm">{m.description}</p>
      <p className="text-xs text-muted-foreground">
        From {m.reportedVia === "crew" ? "crew" : "staff"} · {when(m.reportedAt)}
        {m.severity !== "note" && " · not bookable until resolved"}
      </p>
      {blocking && (
        <div className="space-y-1">
          <Label htmlFor={`release-${m.id}`}>Inspected — what did you check?</Label>
          <Textarea
            id={`release-${m.id}`}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="New TV fitted, all consoles tested 30 min"
          />
        </div>
      )}
      <Button
        variant="outline"
        className="gap-2"
        disabled={busy || (blocking && !note.trim())}
        onClick={() =>
          run(
            () => resolveMaintenanceFn({ data: { id: m.id, note: note.trim() || undefined } }),
            blocking ? "Inspected and released" : "Marked resolved",
          )
        }
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
        {blocking ? "Inspected — release to service" : "Resolved"}
      </Button>
      <ErrorText error={error} />
    </article>
  );
}

function DraftCard({ draft: d, onDone }: { draft: Draft; onDone: () => void }) {
  const { busy, error, run } = useAction(onDone);
  const [note, setNote] = useState("");
  const { description, images } = d.proposedFields;
  const decide = (approve: boolean) =>
    run(
      () => decideDraftFn({ data: { id: d.id, approve, note: note.trim() || undefined } }),
      approve ? "Listing updated" : "Suggestion declined",
    );
  return (
    <article className="panel space-y-4 p-5 shadow-card">
      <header>
        <p className="font-semibold">{d.listingName ?? "New listing"}</p>
        <p className="text-sm text-muted-foreground">
          {d.vendorName} · {when(d.createdAt)}
        </p>
      </header>
      {description !== undefined && (
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="rounded-lg bg-muted p-3">
            <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Now</p>
            <p className="whitespace-pre-wrap">{d.currentDescription || "—"}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
            <p className="mb-1 text-xs font-semibold uppercase text-emerald-700">Suggested</p>
            <p className="whitespace-pre-wrap">{description || "—"}</p>
          </div>
        </div>
      )}
      {images !== undefined && JSON.stringify(images) !== JSON.stringify(d.currentImages) && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
            Suggested photos
          </p>
          {images.length === 0 && (
            <p className="text-sm text-destructive">Removes every photo from this listing.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {images.map((src) => (
              <img
                key={src}
                src={src}
                alt={`Suggested photo for ${d.listingName ?? "listing"}`}
                className="h-20 w-20 rounded-lg object-cover"
              />
            ))}
          </div>
        </div>
      )}
      <Input
        aria-label="Note to partner (optional)"
        placeholder="Note to partner (optional, e.g. why you declined)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
      />
      <div className="flex flex-wrap gap-2">
        <Button className="gap-2" disabled={busy} onClick={() => decide(true)}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          Approve
        </Button>
        <Button variant="outline" className="gap-2" disabled={busy} onClick={() => decide(false)}>
          <X className="h-4 w-4" /> Decline
        </Button>
      </div>
      <ErrorText error={error} />
    </article>
  );
}

/* ---------- delivery ---------- */

const BASE_FIELDS = [
  ["includedKm", "Free distance (km)", "0.1", "No delivery fee inside this distance."],
  ["perKm", "Per extra km ($)", "0.01", "Charged for each km past the free distance."],
  ["minimumFee", "Minimum fee ($)", "0.01", "Smallest delivery fee ever charged."],
  ["contingencyPct", "Drive-time cushion (%)", "1", "Extra time added for traffic."],
  ["setupMinutes", "Setup (min)", "1", "Time to set up on site."],
  ["teardownMinutes", "Teardown (min)", "1", "Time to pack up on site."],
] as const;

type BasedResource = Loaded["basedResources"][number];

/** Address + pricing values shared by the edit and add forms. */
const baseFields = (f: FormData) => {
  const num = (k: string) => Number(f.get(k));
  return {
    baseAddress: String(f.get("baseAddress")),
    includedKm: num("includedKm"),
    perKm: num("perKm"),
    minimumFee: num("minimumFee"),
    contingencyPct: num("contingencyPct"),
    setupMinutes: num("setupMinutes"),
    teardownMinutes: num("teardownMinutes"),
    reviewOverKm: f.get("reviewOverKm") ? num("reviewOverKm") : null,
    maxKm: f.get("maxKm") ? num("maxKm") : null,
    longTripFee: f.get("longTripFee") ? num("longTripFee") : null,
    longTripMinHours: f.get("longTripMinHours") ? num("longTripMinHours") : null,
  };
};

/** Address + pricing inputs; empty when adding a new base. */
function BaseInputs({ id, base, wide }: { id: string; base?: Base; wide?: boolean }) {
  return (
    <>
      <Field
        label="Street address, city"
        htmlFor={`addr-${id}`}
        className={wide ? "sm:col-span-3" : ""}
      >
        <div className="relative">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={`addr-${id}`}
            name="baseAddress"
            required
            defaultValue={base?.baseAddress}
            className="pl-9"
          />
        </div>
      </Field>
      {BASE_FIELDS.map(([k, label, step, hint]) => (
        <Field key={k} label={label} htmlFor={`${k}-${id}`} hint={hint}>
          <Input
            id={`${k}-${id}`}
            name={k}
            type="number"
            min={0}
            step={step}
            required
            defaultValue={base?.[k]}
          />
        </Field>
      ))}
      <Field
        label="Check routes over (km)"
        htmlFor={`review-${id}`}
        hint="Farther bookings wait for you to confirm before payment. Blank = never."
      >
        <Input
          id={`review-${id}`}
          name="reviewOverKm"
          type="number"
          min={0}
          step="0.1"
          placeholder="Never"
          defaultValue={base?.reviewOverKm ?? ""}
        />
      </Field>
      <Field
        label="Service radius (km)"
        htmlFor={`max-${id}`}
        hint="Farther addresses get no online price; we quote them by phone. Blank = no limit. City fees still apply."
      >
        <Input
          id={`max-${id}`}
          name="maxKm"
          type="number"
          min={0}
          step="0.1"
          placeholder="No limit"
          defaultValue={base?.maxKm ?? ""}
        />
      </Field>
      <Field
        label="Long-trip travel fee ($)"
        htmlFor={`ltf-${id}`}
        hint="Bookings whose travel fee is this much or more need the minimum length below. Staff bookings can skip it. Blank = off."
      >
        <Input
          id={`ltf-${id}`}
          name="longTripFee"
          type="number"
          min={0}
          step="0.01"
          placeholder="Off"
          defaultValue={base?.longTripFee ?? ""}
        />
      </Field>
      <Field label="Long-trip minimum length (hours)" htmlFor={`lth-${id}`}>
        <Input
          id={`lth-${id}`}
          name="longTripMinHours"
          type="number"
          min={0}
          step="0.5"
          placeholder="Off"
          defaultValue={base?.longTripMinHours ?? ""}
        />
      </Field>
    </>
  );
}

function BaseForm({
  base: p,
  users,
  onDone,
}: {
  base: Base;
  users: BasedResource[];
  onDone: () => void;
}) {
  const { busy, error, run } = useAction(onDone, `${p.name} saved`);
  const del = useAction(onDone, `${p.name} deleted`);
  const [sure, setSure] = useState(false);
  return (
    <form
      className="panel grid gap-4 p-6 shadow-card sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void run(() => updateDispatchBaseFn({ data: { id: p.id, ...baseFields(f) } }));
      }}
    >
      <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <Truck className="h-5 w-5 text-primary" /> {p.name}
        </h3>
        <Pill tone="bg-muted text-muted-foreground">{p.vendorName}</Pill>
        {users.map((u) => (
          <Pill key={u.id} tone="bg-primary/10 text-primary">
            {u.name}
          </Pill>
        ))}
      </div>
      <BaseInputs id={p.id} base={p} wide />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <SaveButton busy={busy}>Save changes</SaveButton>
        <Button
          type="button"
          variant="ghost"
          className="gap-2 text-destructive hover:text-destructive"
          disabled={busy || del.busy || users.length > 0}
          title={users.length ? "Move its trailers to another base first" : undefined}
          onClick={() => setSure(true)}
        >
          <Trash2 className="h-4 w-4" /> Delete base
        </Button>
        <ErrorText error={error ?? del.error} />
      </div>
      {sure && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-4 sm:col-span-3">
          <AlertTriangle className="h-5 w-5 text-destructive" />
          <span className="flex-1 text-red-900">
            Delete {p.name}? New quotes stop using it. Booked delivery fees don't change.
          </span>
          <Button
            type="button"
            variant="destructive"
            disabled={del.busy}
            className="gap-2"
            onClick={() =>
              void del.run(async () => {
                const r = await deleteDispatchBaseFn({ data: { id: p.id } });
                if (!r.ok) setSure(false);
                return r;
              })
            }
          >
            {del.busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}{" "}
            Yes, delete
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={del.busy}
            onClick={() => setSure(false)}
          >
            No, keep it
          </Button>
        </div>
      )}
    </form>
  );
}

function NewBase({ vendors, onDone }: { vendors: Loaded["allVendors"]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction(() => {
    setOpen(false);
    onDone();
  }, "Delivery base added");
  return (
    <EditSheet
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button className="gap-2">
          <Plus className="h-4 w-4" /> Add delivery base
        </Button>
      }
      title="Add a delivery base"
      description="A yard or warehouse that items leave from. A partner's items work out their delivery fee from that partner's base."
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(() =>
            createDispatchBaseFn({
              data: {
                vendorId: String(f.get("vendorId")),
                name: String(f.get("name")),
                ...baseFields(f),
              },
            }),
          );
        }}
      >
        <Field label="Vendor" htmlFor="new-base-vendor">
          <select id="new-base-vendor" name="vendorId" required className={SELECT}>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Base name" htmlFor="new-base-name">
          <Input
            id="new-base-name"
            name="name"
            required
            minLength={2}
            maxLength={80}
            placeholder="e.g. Kitchener warehouse"
          />
        </Field>
        <BaseInputs id="new" />
        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap items-center gap-3 border-t border-border bg-background px-6 py-4">
          <SaveButton busy={busy} className="flex-1">
            Add base
          </SaveButton>
          <ErrorText error={error} />
        </div>
      </form>
    </EditSheet>
  );
}

/** Which base each trailer leaves from (only its own vendor's bases). */
function TrailerBases({
  bases,
  trailers,
  onDone,
}: {
  bases: Base[];
  trailers: BasedResource[];
  onDone: () => void;
}) {
  const { busy, error, run } = useAction(onDone, "Trailer base saved");
  return (
    <div className="panel grid gap-4 p-6 shadow-card">
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <MapPin className="h-5 w-5 text-primary" /> Where each trailer leaves from
      </h3>
      <div className="grid gap-4 sm:grid-cols-3">
        {trailers.map((t) => (
          <Field key={t.id} label={t.name} htmlFor={`tb-${t.id}`}>
            <select
              id={`tb-${t.id}`}
              className={SELECT}
              disabled={busy}
              value={t.baseId ?? ""}
              onChange={(e) =>
                void run(() =>
                  setResourceBaseFn({ data: { resourceId: t.id, baseId: e.target.value } }),
                )
              }
            >
              {bases
                .filter((b) => b.vendorId === t.vendorId)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </Field>
        ))}
      </div>
      <ErrorText error={error} />
    </div>
  );
}

/* ---------- products ---------- */

const STATUS_LABEL = { draft: "Draft", published: "Published", unavailable: "Unavailable" };
const STATUS_TONE = {
  draft: "bg-slate-100 text-slate-700",
  published: "bg-emerald-100 text-emerald-800",
  unavailable: "bg-red-100 text-red-800",
};
const STOCKED = new Set(["retail"]);

function Products({
  listings,
  bases,
  initialQuery,
  photos,
  onAdd,
  onDone,
}: {
  listings: ListingRow[];
  bases: Base[];
  initialQuery: string;
  photos: boolean;
  onAdd: () => void;
  onDone: () => void;
}) {
  const catalog = useCatalog();
  const [q, setQ] = useState(initialQuery);
  const [status, setStatus] = useState<"all" | ListingRow["status"]>("all");
  const shown = listings.filter(
    (l) =>
      (status === "all" || l.status === status) &&
      l.name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const filters = ["all", "published", "draft", "unavailable"] as const;
  return (
    <Section
      icon={Package}
      title="Products"
      count={listings.length}
      tip="Tap a product to change its price, photos or status. Only “Published” products can be booked. New prices apply to new quotes only."
      action={
        <Button className="gap-2" onClick={onAdd}>
          <Plus className="h-4 w-4" /> Add product
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search products"
            placeholder="Search products…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="bg-card pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {filters.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                status === s
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card hover:border-primary",
              )}
            >
              {s === "all" ? "All" : STATUS_LABEL[s]}{" "}
              <span className="opacity-70">
                {s === "all" ? listings.length : listings.filter((l) => l.status === s).length}
              </span>
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <Muted>No products match.</Muted>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((l) => (
            <ListingForm
              key={l.id}
              listing={l}
              cover={l.images[0] ?? catalog.getListing(l.id)?.images[0]}
              bases={bases}
              photos={photos}
              onDone={onDone}
            />
          ))}
        </div>
      )}
    </Section>
  );
}

/** "1 hr 30 min" */
const lengthLabel = (min: number) =>
  [Math.floor(min / 60) && `${Math.floor(min / 60)} hr`, min % 60 && `${min % 60} min`]
    .filter(Boolean)
    .join(" ");
const minutesOf = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return h! * 60 + m!;
};
const BUFFERS = Array.from({ length: 17 }, (_, i) => i * 15); // 0 min … 4 hr

type BookingSettings = NonNullable<ListingRow["booking"]>;

/** Partner product: inventory, hours, length → price rows, buffer, deposit, base, confirmation. */
function BookingFields({
  b,
  bases,
  id,
}: {
  b: BookingSettings;
  bases: Base[];
  id: (k: string) => string;
}) {
  const [open, setOpen] = useState(b.openTime);
  const [close, setClose] = useState(b.closeTime);
  const [rows, setRows] = useState(b.durations);
  const window = open && close ? (minutesOf(close) || 24 * 60) - minutesOf(open) : 24 * 60;
  const lengths = Array.from(
    { length: Math.max(1, Math.floor(window / 30)) },
    (_, i) => (i + 1) * 30,
  );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Inventory (units)"
          htmlFor={id("inventory")}
          hint="How many can go out at the same time. A booking takes one; when all are out, that time shows as booked."
        >
          <Input
            id={id("inventory")}
            name="inventory"
            type="number"
            min={1}
            step={1}
            required
            defaultValue={b.inventory}
          />
        </Field>
        <Field
          label="Buffer between two bookings"
          htmlFor={id("buffer")}
          hint="Time after each booking before this item can go out again (pickup, cleaning)."
        >
          <select
            id={id("buffer")}
            name="bufferMinutes"
            defaultValue={b.bufferMinutes}
            className={SELECT}
          >
            {BUFFERS.map((m) => (
              <option key={m} value={m}>
                {m ? lengthLabel(m) : "No buffer"}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Available from" htmlFor={id("openTime")} hint="Blank = any time of day.">
          <Input
            id={id("openTime")}
            name="openTime"
            type="time"
            step={1800}
            value={open}
            onChange={(e) => setOpen(e.target.value)}
          />
        </Field>
        <Field
          label="Available until"
          htmlFor={id("closeTime")}
          hint="Bookings must end by this time. 00:00 = midnight."
        >
          <Input
            id={id("closeTime")}
            name="closeTime"
            type="time"
            step={1800}
            value={close}
            onChange={(e) => setClose(e.target.value)}
          />
        </Field>
      </div>

      <fieldset className="space-y-3 rounded-xl border border-border p-4">
        <legend className="px-1 text-sm font-semibold">Rental lengths and prices</legend>
        <p className="text-xs text-muted-foreground">
          Each row is a length the customer can pick, in 30-minute steps inside the hours above. A
          booking is charged the shortest length that covers it. Add at least one length; the lowest
          price shows as "from $" on the website.
        </p>
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3">
            <Field label="Length" htmlFor={id(`len-${i}`)} className="min-w-40 flex-1">
              <select
                id={id(`len-${i}`)}
                value={r.minutes}
                onChange={(e) =>
                  setRows(rows.map((x, j) => (j === i ? { ...x, minutes: +e.target.value } : x)))
                }
                className={SELECT}
              >
                {[...new Set([...lengths, r.minutes])]
                  .sort((a, z) => a - z)
                  .map((m) => (
                    <option key={m} value={m}>
                      {lengthLabel(m)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Price ($)" htmlFor={id(`price-${i}`)} className="min-w-32 flex-1">
              <Input
                id={id(`price-${i}`)}
                type="number"
                min={0}
                step="0.01"
                required
                value={r.price}
                onChange={(e) =>
                  setRows(rows.map((x, j) => (j === i ? { ...x, price: +e.target.value } : x)))
                }
              />
            </Field>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove ${lengthLabel(r.minutes)}`}
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={() =>
            setRows([
              ...rows,
              { minutes: lengths.find((m) => !rows.some((r) => r.minutes === m)) ?? 30, price: 0 },
            ])
          }
        >
          <Plus className="h-4 w-4" /> Add a length
        </Button>
        <input type="hidden" name="durations" value={JSON.stringify(rows)} />
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Minimum deposit ($)"
          htmlFor={id("deposit")}
          hint="Blank = customers pay in full. Tax is added on top."
        >
          <Input
            id={id("deposit")}
            name="deposit"
            type="number"
            min={0}
            step="0.01"
            defaultValue={b.deposit ?? ""}
          />
        </Field>
      </div>
      <fieldset className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Base location and travel fee</legend>
        <p className="text-xs text-muted-foreground sm:col-span-2">
          Where this product is kept. The travel fee to each party is worked out from here.
          {b.location && !b.location.own && (
            <>
              {" "}
              Now it ships from the shared base &ldquo;{b.location.name}&rdquo;. Fill this in to
              give it its own.
            </>
          )}
        </p>
        <Field label="Address" htmlFor={id("locAddress")} className="sm:col-span-2">
          <Input
            id={id("locAddress")}
            name="locAddress"
            placeholder="123 Main St, Cambridge, ON"
            defaultValue={b.location?.own ? b.location.address : ""}
          />
        </Field>
        <Field
          label="Latitude (optional)"
          htmlFor={id("lat")}
          hint="Exact spot, if the address isn't precise enough."
        >
          <Input
            id={id("lat")}
            name="lat"
            type="number"
            step="any"
            min={-90}
            max={90}
            placeholder="43.3616"
            defaultValue={b.location?.own ? (b.location.lat ?? "") : ""}
          />
        </Field>
        <Field label="Longitude (optional)" htmlFor={id("lng")}>
          <Input
            id={id("lng")}
            name="lng"
            type="number"
            step="any"
            min={-180}
            max={180}
            placeholder="-80.3144"
            defaultValue={b.location?.own ? (b.location.lng ?? "") : ""}
          />
        </Field>
        <p className="text-xs sm:col-span-2">
          Need the coordinates?{" "}
          <a
            href="https://www.latlong.net/"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-primary underline"
          >
            Find latitude and longitude
          </a>{" "}
          (opens latlong.net), search the address and copy both numbers here.
        </p>
        <Field label="Free distance (km)" htmlFor={id("includedKm")}>
          <Input
            id={id("includedKm")}
            name="includedKm"
            type="number"
            min={0}
            step="0.1"
            defaultValue={b.location?.includedKm ?? 0}
          />
        </Field>
        <Field label="Per extra km ($)" htmlFor={id("perKm")}>
          <Input
            id={id("perKm")}
            name="perKm"
            type="number"
            min={0}
            step="0.01"
            defaultValue={b.location?.perKm ?? 0}
          />
        </Field>
        <Field label="Minimum travel fee ($)" htmlFor={id("minimumFee")}>
          <Input
            id={id("minimumFee")}
            name="minimumFee"
            type="number"
            min={0}
            step="0.01"
            defaultValue={b.location?.minimumFee ?? 0}
          />
        </Field>
      </fieldset>
      <label className="flex items-start gap-3 rounded-xl border border-border p-4 text-sm">
        <input
          type="checkbox"
          name="autoConfirm"
          defaultChecked={b.autoConfirm || !b.hasCalendar}
          disabled={b.quoteOnly}
          className="mt-0.5 h-4 w-4"
        />
        <span>
          <span className="font-semibold">Confirm bookings automatically</span>
          <span className="block text-muted-foreground">
            {b.quoteOnly
              ? "This product is quote only."
              : "On: a booking goes straight through while inventory is free. Off: each booking waits in Bookings for you to confirm it with the partner."}
          </span>
        </span>
      </label>
    </>
  );
}

function ListingForm({
  listing: l,
  cover,
  bases,
  photos,
  onDone,
}: {
  listing: ListingRow;
  /** Saved photo, else the built-in catalogue photo the website shows. */
  cover: string | undefined;
  bases: Base[];
  photos: boolean;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction(() => {
    setOpen(false);
    onDone();
  }, `${l.name} saved`);
  const id = (k: string) => `${k}-${l.id}`;
  return (
    <EditSheet
      open={open}
      onOpenChange={setOpen}
      title={`Edit ${l.name}`}
      description={
        l.kind === "rental" && l.booking
          ? "rental · priced by length"
          : `${l.kind} · priced per ${l.unit}`
      }
      full
      trigger={
        <button
          type="button"
          className="panel group overflow-hidden text-left shadow-card transition hover:-translate-y-0.5 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="relative aspect-[4/3] bg-muted">
            {cover ? (
              <img src={cover} alt={l.name} loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full place-items-center bg-muted text-muted-foreground">
                <span className="flex flex-col items-center gap-1 text-xs">
                  <ImageOff className="h-7 w-7" aria-hidden /> No photo yet
                </span>
              </div>
            )}
            <span className="absolute left-3 top-3">
              <Pill tone={STATUS_TONE[l.status]}>{STATUS_LABEL[l.status]}</Pill>
            </span>
            <span className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-foreground opacity-0 shadow transition group-hover:opacity-100">
              <Pencil className="h-4 w-4" />
            </span>
          </div>
          <div className="space-y-1 p-4">
            <p className="font-semibold leading-snug">{l.name}</p>
            <p className="flex items-center justify-between text-sm">
              <span className="capitalize text-muted-foreground">{l.kind}</span>
              <span className="font-bold">
                {money(l.price)}
                <span className="font-normal text-muted-foreground">/{l.unit}</span>
              </span>
            </p>
          </div>
        </button>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const num = (k: string) => Number(f.get(k));
          const str = (k: string) => String(f.get(k) ?? "");
          void run(() =>
            updateListingFn({
              data: {
                id: l.id,
                name: str("name"),
                description: str("description"),
                price: num("price"),
                status: f.get("status") as ListingRow["status"],
                minNoticeHours: num("minNoticeHours"),
                stock: f.get("stock") ? num("stock") : null,
                leadDays: num("leadDays"),
                images: str("images").split(/\s+/).filter(Boolean),
                ...(l.booking && {
                  booking: {
                    inventory: num("inventory"),
                    bufferMinutes: num("bufferMinutes"),
                    openTime: str("openTime"),
                    closeTime: str("closeTime"),
                    durations: JSON.parse(str("durations")) as BookingSettings["durations"],
                    deposit: str("deposit") ? num("deposit") : null,
                    location: str("locAddress").trim()
                      ? {
                          address: str("locAddress").trim(),
                          lat: str("lat") ? num("lat") : null,
                          lng: str("lng") ? num("lng") : null,
                          includedKm: num("includedKm"),
                          perKm: num("perKm"),
                          minimumFee: num("minimumFee"),
                        }
                      : null,
                    autoConfirm: f.get("autoConfirm") === "on",
                  },
                }),
              },
            }),
          );
        }}
      >
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
          <section className="grid content-start gap-4">
            <h3 className="text-lg font-semibold">Basics</h3>
            <Field label="Name" htmlFor={id("name")}>
              <Input id={id("name")} name="name" required minLength={2} defaultValue={l.name} />
            </Field>
            <Field
              label="Status"
              htmlFor={id("status")}
              hint="Published = customers can book it. Draft and Unavailable are hidden."
            >
              <select id={id("status")} name="status" defaultValue={l.status} className={SELECT}>
                {Object.entries(STATUS_LABEL).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              {/* Rentals are priced by length (Rental lengths below); the server sets the price. */}
              {l.kind === "rental" && l.booking ? (
                <input type="hidden" name="price" value={l.price} />
              ) : (
                <Field label={`Price per ${l.unit} ($)`} htmlFor={id("price")}>
                  <Input
                    id={id("price")}
                    name="price"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    defaultValue={l.price}
                  />
                </Field>
              )}
              {STOCKED.has(l.kind) && (
                <Field label="In stock" htmlFor={id("stock")} hint="Blank = made to order.">
                  <Input
                    id={id("stock")}
                    name="stock"
                    type="number"
                    min={0}
                    step="1"
                    defaultValue={l.stock ?? ""}
                  />
                </Field>
              )}
              <Field label="Notice needed (hours)" htmlFor={id("minNoticeHours")}>
                <Input
                  id={id("minNoticeHours")}
                  name="minNoticeHours"
                  type="number"
                  min={0}
                  step="1"
                  required
                  defaultValue={l.minNoticeHours}
                />
              </Field>
              <Field label="Prep time (days)" htmlFor={id("leadDays")}>
                <Input
                  id={id("leadDays")}
                  name="leadDays"
                  type="number"
                  min={0}
                  step="1"
                  required
                  defaultValue={l.leadDays}
                />
              </Field>
            </div>
            <Field label="Description" htmlFor={id("description")}>
              <Textarea
                id={id("description")}
                name="description"
                rows={4}
                defaultValue={l.description}
              />
            </Field>
            <h3 className="pt-2 text-lg font-semibold">Photos</h3>
            <Field
              label="Photo links (up to 5)"
              htmlFor={id("images")}
              hint="One per line; the first is the main photo. Best size: 1200 × 900 px (4:3, landscape), JPG or WebP. Blank = the built-in photos."
            >
              <Textarea
                id={id("images")}
                name="images"
                rows={5}
                defaultValue={l.images.join("\n")}
              />
            </Field>
            <PhotoUpload target={id("images")} connected={photos} />
          </section>
          <section className="grid content-start gap-4">
            <h3 className="text-lg font-semibold">Booking and pricing</h3>
            {l.booking ? (
              <BookingFields b={l.booking} bases={bases} id={id} />
            ) : (
              <Muted>
                Gaming trailer start times, deposit, buffers and blocks are below. They apply to
                every trailer package.
              </Muted>
            )}
          </section>
        </div>
        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap items-center gap-3 border-t border-border bg-background px-6 py-4">
          <SaveButton busy={busy} className="flex-1">
            Save changes
          </SaveButton>
          <ErrorText error={error} />
        </div>
      </form>
      {!l.booking && (
        <div className="mt-10 space-y-10 border-t border-border pt-8">
          <TruckPanels section="times" />
          <TruckPanels section="buffers" />
        </div>
      )}
      {l.booking && (
        <div className="mt-10 border-t border-border pt-8">
          <ProductExtras
            listingId={l.id}
            resourceId={l.booking.hasCalendar ? `item-${l.id}` : null}
          />
        </div>
      )}
    </EditSheet>
  );
}

function NewListingForm({
  open,
  onOpenChange: setOpen,
  choices,
  photos,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  choices: Choices;
  photos: boolean;
  onDone: () => void;
}) {
  const { busy, error, run } = useAction(() => {
    setOpen(false);
    onDone();
  }, "Added as a draft — publish it when it's ready");
  return (
    <EditSheet
      open={open}
      onOpenChange={setOpen}
      title="Add a product"
      description="Saved as a draft. Then open it to set inventory, hours, lengths and prices, and its location, and publish it. Bookings confirm automatically."
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(() =>
            createListingFn({
              data: {
                name: String(f.get("name")),
                categoryId: String(f.get("categoryId")),
                vendorId: String(f.get("vendorId")),
                description: String(f.get("description")),
                imageUrl: String(f.get("imageUrl")),
              },
            }),
          );
        }}
      >
        <Field label="Name" htmlFor="new-name">
          <Input
            id="new-name"
            name="name"
            required
            minLength={2}
            maxLength={120}
            placeholder="e.g. Bouncy castle"
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Category" htmlFor="new-category">
            <select id="new-category" name="categoryId" required className={SELECT}>
              {choices.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Owner" htmlFor="new-vendor">
            <select id="new-vendor" name="vendorId" required className={SELECT}>
              {choices.owners.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="text-sm text-muted-foreground">
          Prices are set by rental length: after adding, open the product and add its lengths and
          prices.
        </p>
        <Field label="Description" htmlFor="new-description">
          <Textarea id="new-description" name="description" rows={4} maxLength={5000} />
        </Field>
        <Field
          label="Photo link (optional)"
          htmlFor="new-image"
          hint="Must start with https://. Without a photo, the category photo is shown."
        >
          <Input id="new-image" name="imageUrl" type="url" pattern="https://.*" />
        </Field>
        <PhotoUpload target="new-image" connected={photos} />
        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap items-center gap-3 border-t border-border bg-background px-6 py-4">
          <SaveButton busy={busy} className="flex-1">
            Add as draft
          </SaveButton>
          <ErrorText error={error} />
        </div>
      </form>
    </EditSheet>
  );
}

/* ---------- categories & partners ---------- */

/** A tappable row that opens an edit panel. */
const RowTrigger = ({
  title,
  sub,
  image,
}: {
  title: string;
  sub: ReactNode;
  image?: string | null;
}) => (
  <button
    type="button"
    className="panel flex w-full items-center gap-3 p-3 text-left shadow-card transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    {image !== undefined && (
      <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-muted">
        {image ? (
          <img src={image} alt="" className="h-full w-full object-cover" />
        ) : (
          <Tags className="m-3.5 h-5 w-5 text-muted-foreground" />
        )}
      </span>
    )}
    <span className="min-w-0 flex-1">
      <span className="block truncate font-semibold">{title}</span>
      <span className="block truncate text-sm text-muted-foreground">{sub}</span>
    </span>
    <Pencil className="h-4 w-4 shrink-0 text-muted-foreground" />
  </button>
);

/** Edits a category, or adds one when `category` is missing. */
function CategoryForm({
  category: c,
  photos,
  onDone,
  ...controlled
}: {
  category?: CategoryRow;
  photos: boolean;
  onDone: () => void;
  /** Given when the "add" panel is opened from elsewhere (New menu, palette). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled.open ?? own;
  const setOpen = controlled.onOpenChange ?? setOwn;
  const { busy, error, run } = useAction(
    () => {
      setOpen(false);
      onDone();
    },
    c ? `${c.name} saved` : "Category added",
  );
  const id = (k: string) => `cat-${k}-${c?.id ?? "new"}`;
  return (
    <EditSheet
      open={open}
      onOpenChange={setOpen}
      title={c ? `Edit ${c.name}` : "Add a category"}
      trigger={
        c && (
          <RowTrigger title={c.name} sub={c.blurb || "No short line yet"} image={c.image ?? null} />
        )
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(() =>
            saveCategoryFn({
              data: {
                ...(c && { id: c.id }),
                name: String(f.get("name")),
                blurb: String(f.get("blurb")),
                imageUrl: String(f.get("imageUrl")),
                sortOrder: Number(f.get("sortOrder")),
              },
            }),
          );
        }}
      >
        <Field label="Name" htmlFor={id("name")}>
          <Input
            id={id("name")}
            name="name"
            required
            minLength={2}
            maxLength={60}
            defaultValue={c?.name}
          />
        </Field>
        <Field label="Short line under the name" htmlFor={id("blurb")}>
          <Input id={id("blurb")} name="blurb" maxLength={160} defaultValue={c?.blurb} />
        </Field>
        <Field label="Position" htmlFor={id("sortOrder")} hint="Lower numbers show first.">
          <Input
            id={id("sortOrder")}
            name="sortOrder"
            type="number"
            min={0}
            step="1"
            required
            defaultValue={c?.sortOrder ?? 50}
          />
        </Field>
        <Field
          label="Photo link (optional)"
          htmlFor={id("imageUrl")}
          hint="Must start with https://. Blank = the launch photo, or a stock photo for new categories."
        >
          <Input
            id={id("imageUrl")}
            name="imageUrl"
            type="url"
            pattern="https://.*"
            defaultValue={c?.image ?? ""}
          />
        </Field>
        <PhotoUpload target={id("imageUrl")} connected={photos} />
        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap items-center gap-3 border-t border-border bg-background px-6 py-4">
          <SaveButton busy={busy} className="flex-1">
            {c ? "Save changes" : "Add category"}
          </SaveButton>
          <ErrorText error={error} />
        </div>
      </form>
    </EditSheet>
  );
}

/** Edits a partner and its commission, or adds one when `partner` is missing. */
function PartnerForm({
  partner: p,
  onDone,
  ...controlled
}: {
  partner?: PartnerRow;
  onDone: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled.open ?? own;
  const setOpen = controlled.onOpenChange ?? setOwn;
  const { busy, error, run } = useAction(
    () => {
      setOpen(false);
      onDone();
    },
    p ? `${p.name} saved` : "Partner added",
  );
  const id = (k: string) => `partner-${k}-${p?.id ?? "new"}`;
  return (
    <EditSheet
      open={open}
      onOpenChange={setOpen}
      title={p ? `Edit ${p.name}` : "Add a partner"}
      description="Commission is Game Zone's share of each sale of this partner's items."
      trigger={
        p && (
          <RowTrigger
            title={p.name}
            sub={
              <>
                {p.commissionPct === null ? "No commission set" : `${p.commissionPct}% commission`}
                {p.contactEmail && ` · ${p.contactEmail}`}
                {p.openTime && ` · ${slotLabel(p.openTime)}–${slotLabel(p.closeTime)}`}
              </>
            }
          />
        )
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(() =>
            savePartnerFn({
              data: {
                ...(p && { id: p.id }),
                name: String(f.get("name")),
                contactEmail: String(f.get("contactEmail")),
                commissionPct: Number(f.get("commissionPct")),
                openTime: String(f.get("openTime")),
                closeTime: String(f.get("closeTime")),
              },
            }),
          );
        }}
      >
        <Field label="Name" htmlFor={id("name")}>
          <Input
            id={id("name")}
            name="name"
            required
            minLength={2}
            maxLength={120}
            defaultValue={p?.name}
          />
        </Field>
        <Field
          label="Commission (%)"
          htmlFor={id("commissionPct")}
          hint="Applies to new bookings only."
        >
          <Input
            id={id("commissionPct")}
            name="commissionPct"
            type="number"
            min={0}
            max={100}
            step="0.01"
            required
            defaultValue={p?.commissionPct ?? ""}
          />
        </Field>
        <Field label="Contact email (optional)" htmlFor={id("contactEmail")}>
          <Input
            id={id("contactEmail")}
            name="contactEmail"
            type="email"
            defaultValue={p?.contactEmail}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Opens (optional)" htmlFor={id("openTime")}>
            <Input id={id("openTime")} name="openTime" type="time" defaultValue={p?.openTime} />
          </Field>
          <Field
            label="Closes (optional)"
            htmlFor={id("closeTime")}
            hint="Shown on their items; check it when approving."
          >
            <Input id={id("closeTime")} name="closeTime" type="time" defaultValue={p?.closeTime} />
          </Field>
        </div>
        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap items-center gap-3 border-t border-border bg-background px-6 py-4">
          <SaveButton busy={busy} className="flex-1">
            {p ? "Save changes" : "Add partner"}
          </SaveButton>
          <ErrorText error={error} />
        </div>
      </form>
    </EditSheet>
  );
}

/* ---------- sign in & photo upload ---------- */

/**
 * Uploads a photo (R2, or Cloudinary until R2 is set up) and puts its link in the field `target`: appended as a new line
 * in a textarea, replacing the value in an input. Shown disabled until either is set up.
 */
function PhotoUpload({ target, connected }: { target: string; connected: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <div className="space-y-1 text-sm">
      <input
        id={`${target}-file`}
        type="file"
        className="peer sr-only"
        accept="image/jpeg,image/png,image/webp"
        disabled={!connected || busy}
        onChange={(e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          const data = new FormData();
          data.append("file", file);
          setBusy(true);
          setError(undefined);
          uploadPhotoFn({ data })
            .then((r) => {
              if (!r.ok || !r.url) return setError(r.error ?? "Couldn't upload that photo.");
              const field = document.getElementById(target) as HTMLInputElement | null;
              if (!field) return;
              field.value =
                field instanceof HTMLTextAreaElement && field.value.trim()
                  ? `${field.value.trim()}\n${r.url}`
                  : r.url;
              field.dispatchEvent(new Event("input", { bubbles: true }));
              input.value = "";
              toast.success("Photo uploaded — remember to save");
            })
            .catch(() => setError("Couldn't upload that photo."))
            .finally(() => setBusy(false));
        }}
      />
      <label
        htmlFor={`${target}-file`}
        className={cn(
          "flex items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 transition peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
          connected
            ? "cursor-pointer border-primary/40 text-primary hover:bg-primary/5"
            : "cursor-not-allowed border-border text-muted-foreground",
        )}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {busy ? "Uploading…" : "Upload a photo (JPEG, PNG or WebP, up to 8 MB)"}
      </label>
      {!connected && (
        <p className="text-xs text-muted-foreground">
          Photo uploads aren&apos;t set up yet; paste a link instead.
        </p>
      )}
      <ErrorText error={error} />
    </div>
  );
}
