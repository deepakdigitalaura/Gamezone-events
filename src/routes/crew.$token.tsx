import { useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { CheckCircle2, LogIn, LogOut, Wrench } from "lucide-react";
import { getCrewBrief, saveCheckin, saveCrewTask, sendProblemReport } from "@/lib/links.functions";
import { EVENT_TASKS, TASK_NAMES, type TaskTicks } from "@/lib/event-tasks";
import { LinkProblem } from "@/components/site/LinkProblem";

export const Route = createFileRoute("/crew/$token")({
  loader: ({ params }) => getCrewBrief({ data: params.token }),
  head: () => ({
    meta: [
      { title: "Event brief | Game Zone Events" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: CrewBrief,
});

const time = (d: Date | string) =>
  new Date(d).toLocaleString("en-CA", {
    timeZone: "America/Toronto",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const clock = (d: string) =>
  new Date(d).toLocaleTimeString("en-CA", {
    timeZone: "America/Toronto",
    hour: "numeric",
    minute: "2-digit",
  });

function CrewBrief() {
  const res = Route.useLoaderData();
  const { token } = Route.useParams();
  const router = useRouter();
  const [ticks, setTicks] = useState(res.state === "ok" ? res.view.checkin.checklist : {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (res.state !== "ok") return <LinkProblem state={res.state} />;
  const b = res.view;
  const items = [...b.equipment, ...b.deliveries];
  const loaded = items.filter((e) => ticks[e.name]).length;

  const tick = async (name: string, on: boolean) => {
    const before = ticks;
    setTicks({ ...ticks, [name]: on });
    setError("");
    const r = await saveCheckin({ data: { token, checklist: { [name]: on } } });
    if (!r.ok) {
      setTicks(before);
      setError(r.error ?? "Couldn't save.");
    }
  };
  const stamp = async (which: "arrived" | "departed") => {
    setBusy(true);
    setError("");
    const r = await saveCheckin({
      data: which === "arrived" ? { token, arrived: true } : { token, departed: true },
    });
    if (r.ok) await router.invalidate();
    else setError(r.error ?? "Couldn't save.");
    setBusy(false);
  };
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}`;

  return (
    <div className="mx-auto grid max-w-xl gap-4 px-4 py-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Event brief</h1>
        <button type="button" className="btn btn-ghost noprint" onClick={() => window.print()}>
          Print job sheet
        </button>
      </div>
      <section className="panel grid gap-1 p-5">
        <p className="font-semibold">
          {time(b.eventStart)} – {time(b.eventEnd)}
        </p>
        <a className="text-primary underline" href={maps} target="_blank" rel="noreferrer">
          {b.address}
        </a>
        <p className="text-sm">Access: {b.accessNotes ?? "No notes from the customer"}</p>
      </section>
      <section className="panel grid gap-1 p-5">
        <h2 className="font-semibold">Contact</h2>
        <p>{b.contact.name}</p>
        {b.contact.phone ? (
          <a className="text-primary underline" href={`tel:${b.contact.phone}`}>
            {b.contact.phone}
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">No phone given; call the office.</p>
        )}
      </section>
      <section className="grid grid-cols-2 gap-3" aria-label="On site">
        <StampButton
          label="Arrived"
          icon={<LogIn className="h-6 w-6" />}
          at={b.checkin.arrivedAt}
          disabled={busy}
          onClick={() => stamp("arrived")}
        />
        <StampButton
          label="Left site"
          icon={<LogOut className="h-6 w-6" />}
          at={b.checkin.departedAt}
          disabled={busy || !b.checkin.arrivedAt}
          onClick={() => stamp("departed")}
        />
      </section>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <section className="panel p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Load checklist</h2>
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {loaded} of {items.length} loaded
          </span>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Items loaded"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={loaded}
        >
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${items.length ? (loaded / items.length) * 100 : 0}%` }}
          />
        </div>
        <ul className="mt-3 grid gap-2">
          {items.map((e, n) => (
            <li key={n}>
              <label
                className={`flex min-h-12 items-center gap-3 rounded-lg border px-3 ${ticks[e.name] ? "border-primary bg-primary/5" : ""}`}
              >
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={!!ticks[e.name]}
                  onChange={(ev) => tick(e.name, ev.target.checked)}
                />
                {e.qty} × {e.name}
              </label>
            </li>
          ))}
        </ul>
        {b.deliveries.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Includes store products to hand over at the event.
          </p>
        )}
      </section>
      <EventTasks token={token} initial={b.checkin.tasks} />
      {b.units.length > 0 && <ProblemReport token={token} units={b.units} />}
    </div>
  );
}

const NAME_KEY = "gz-crew-name";
const savedName = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

/** Event-day checklist: each tick records who and when. */
function EventTasks({ token, initial }: { token: string; initial: TaskTicks }) {
  const [tasks, setTasks] = useState(initial);
  const [name, setName] = useState(savedName);
  const [error, setError] = useState("");
  const done = TASK_NAMES.filter((t) => tasks[t]).length;

  const tick = async (task: string, on: boolean) => {
    const by = name.trim();
    if (on && !by) return setError("Add your name first");
    try {
      localStorage.setItem(NAME_KEY, by);
    } catch {
      /* private window: just ask again next time */
    }
    const before = tasks;
    const next = { ...tasks };
    if (on) next[task] = { by, at: new Date().toISOString() };
    else delete next[task];
    setTasks(next);
    setError("");
    const r = await saveCrewTask({ data: { token, task, by: on ? by : null } });
    if (!r.ok) {
      setTasks(before);
      setError(r.error ?? "Couldn't save.");
    }
  };

  return (
    <section className="panel p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Event checklist</h2>
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {done} of {TASK_NAMES.length} done
        </span>
      </div>
      <label className="mt-3 block text-sm font-medium">
        Your name
        <input
          className="mt-1 block min-h-11 w-full rounded-lg border px-3"
          value={name}
          maxLength={80}
          autoComplete="name"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {EVENT_TASKS.map(([group, list]) => (
        <div key={group} className="mt-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {group}
          </h3>
          <ul className="mt-2 grid gap-2">
            {list.map((t) => (
              <li key={t}>
                <label
                  className={`flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2 ${tasks[t] ? "border-primary bg-primary/5" : ""}`}
                >
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0"
                    checked={!!tasks[t]}
                    onChange={(ev) => tick(t, ev.target.checked)}
                  />
                  <span>
                    {t}
                    {tasks[t] && (
                      <span className="block text-xs text-muted-foreground">
                        {tasks[t].by} · {clock(tasks[t].at)}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function StampButton(p: {
  label: string;
  icon: React.ReactNode;
  at: string | null;
  disabled: boolean;
  onClick: () => void;
}) {
  if (p.at)
    return (
      <div className="panel flex flex-col items-center gap-1 border-primary bg-primary/5 p-4 text-center">
        <CheckCircle2 className="h-6 w-6 text-primary" aria-hidden />
        <span className="font-semibold">{p.label}</span>
        <span className="text-sm text-muted-foreground">at {clock(p.at)}</span>
      </div>
    );
  return (
    <button
      type="button"
      onClick={p.onClick}
      disabled={p.disabled}
      className="panel flex flex-col items-center gap-1 p-4 font-semibold hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
    >
      {p.icon}
      {p.label}
    </button>
  );
}

const SEVERITIES = [
  { id: "note", label: "Just a note", tone: "border-slate-400 bg-slate-50" },
  { id: "needs_service", label: "Needs service", tone: "border-amber-500 bg-amber-50" },
  { id: "damaged", label: "Damaged", tone: "border-red-600 bg-red-50" },
] as const;

function ProblemReport(p: { token: string; units: { id: string; name: string }[] }) {
  const [resourceId, setResourceId] = useState(p.units[0]!.id);
  const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]["id"]>("note");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await sendProblemReport({
      data: { token: p.token, resourceId, severity, description },
    });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error ?? "Couldn't send." });
    setDescription("");
    setMsg({
      ok: true,
      text:
        severity === "note"
          ? "Sent to the office."
          : "Sent. It's off the booking calendar until the office clears it.",
    });
  };

  const chip =
    "flex min-h-11 cursor-pointer items-center rounded-lg border-2 px-3 text-sm font-medium has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary";
  return (
    <form onSubmit={send} className="panel grid gap-4 p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <Wrench className="h-5 w-5" aria-hidden /> Report a problem
      </h2>
      {p.units.length > 1 && (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Which item?</legend>
          {p.units.map((u) => (
            <label
              key={u.id}
              className={`${chip} ${resourceId === u.id ? "border-primary bg-primary/5" : "border-border"}`}
            >
              <input
                type="radio"
                name="unit"
                className="sr-only"
                checked={resourceId === u.id}
                onChange={() => setResourceId(u.id)}
              />
              {u.name}
            </label>
          ))}
        </fieldset>
      )}
      {p.units.length === 1 && <p className="text-sm">{p.units[0]!.name}</p>}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">How serious?</legend>
        <div className="grid grid-cols-3 gap-2">
          {SEVERITIES.map((s) => (
            <label
              key={s.id}
              className={`${chip} justify-center text-center ${severity === s.id ? s.tone : "border-border"}`}
            >
              <input
                type="radio"
                name="severity"
                className="sr-only"
                checked={severity === s.id}
                onChange={() => setSeverity(s.id)}
              />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1 text-sm font-medium">
        What's wrong?
        <textarea
          required
          maxLength={2000}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-lg border px-3 py-2 font-normal"
        />
      </label>
      <button
        type="submit"
        disabled={busy || !description.trim()}
        className="min-h-11 rounded-lg bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy ? "Sending…" : "Send to office"}
      </button>
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`text-sm font-medium ${msg.ok ? "text-emerald-700" : "text-destructive"}`}
        >
          {msg.text}
        </p>
      )}
    </form>
  );
}
