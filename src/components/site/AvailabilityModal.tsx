import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  CalendarCheck,
  MapPin,
  ArrowRight,
  ArrowLeft,
  Check,
  Tent,
  Camera,
  IceCreamCone,
  Armchair,
  Dices,
  PartyPopper,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { DateField } from "@/components/site/DateField";
import { eventTypes, categories as bundledCategories } from "@/data/catalog";
import { useCatalog } from "@/lib/use-catalog";
import { saveAvailabilityQuote } from "@/lib/truck.functions";
import hero from "@/assets/gz/trailer-a-stations.jpg";
import { useCart } from "@/lib/cart";
import { cn } from "@/lib/utils";

const stepMeta = [
  { label: "Date", icon: CalendarCheck },
  { label: "Occasion", icon: PartyPopper },
  { label: "Details", icon: MapPin },
  { label: "Contact", icon: Check },
] as const;

const categoryIcons: Record<string, typeof Tent> = {
  "gaming-trucks": PartyPopper,
  inflatables: PartyPopper,
  concessions: IceCreamCone,
  "photo-booths": Camera,
  tents: Tent,
  "tables-chairs": Armchair,
  "yard-games": Dices,
};

export function AvailabilityModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { event, setEvent } = useCart();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<"next" | "back">("next");
  const { categories: liveCategories } = useCatalog();
  // Prod has no gaming-trucks category row (trucks book via their own wizard), so
  // pin it first from the bundled list — trucks lead every surface.
  const categories = [
    bundledCategories.find((c) => c.id === "gaming-trucks")!,
    ...liveCategories.filter((c) => c.id !== "gaming-trucks"),
  ];
  const [interests, setInterests] = useState<string[]>([]);
  const [hoveredType, setHoveredType] = useState<string | null>(null);
  const [contact, setContact] = useState({ name: "", email: "", phone: "", hp: "" });
  const [submitting, setSubmitting] = useState(false);
  const [contactErr, setContactErr] = useState("");

  const canNext =
    step === 0
      ? !!event.date
      : step === 1
        ? !!event.eventType
        : step === 2
          ? !!event.address
          : true;

  function go(next: number) {
    setDir(next > step ? "next" : "back");
    setStep(next);
  }

  function reset() {
    setStep(0);
    setInterests([]);
    setHoveredType(null);
    setContact({ name: "", email: "", phone: "", hp: "" });
    setContactErr("");
  }

  async function submit() {
    setContactErr("");
    if (!contact.name.trim() || !contact.email.trim() || !contact.phone.trim()) {
      setContactErr("Please fill in your name, email and phone.");
      return;
    }
    setSubmitting(true);
    const r = await saveAvailabilityQuote({
      data: {
        name: contact.name,
        email: contact.email,
        phone: contact.phone,
        hp: contact.hp,
        date: event.date,
        eventType: event.eventType,
        address: event.address,
        interests,
      },
    }).catch(() => ({ ok: false as const, error: "Network problem. Please try again." }));
    setSubmitting(false);
    if (!r.ok) {
      setContactErr(r.error);
      return;
    }
    onOpenChange(false);
    reset();
    // Trucks are GameZone's own fleet and come first — route there unless the
    // customer picked only other rental categories to check instead.
    if (interests.length && !interests.includes("gaming-trucks")) {
      navigate({ to: "/rentals", search: { category: interests[0] } });
    } else {
      // Carry the date and location forward so the customer doesn't type them twice.
      navigate({
        to: "/booking-gaming-trailer",
        search: {
          ...(event.date && { date: event.date }),
          ...(event.address.trim() && { city: event.address.trim() }),
        },
      });
    }
  }

  const activeEventImage =
    eventTypes.find((t) => t.slug === (hoveredType ?? event.eventType))?.image ?? hero;
  const activeCategoryImage = categories.find((c) => c.id === interests.at(-1))?.image ?? hero;
  const panelImage =
    step === 0 ? hero : step === 1 ? activeEventImage : step === 2 ? activeCategoryImage : hero;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent className="light grid max-w-[95vw] gap-0 overflow-hidden p-0 sm:max-w-3xl md:grid-cols-[0.9fr_1.1fr]">
        <div key={panelImage} className="relative hidden min-h-[420px] md:block">
          <img
            src={panelImage}
            alt=""
            className="absolute inset-0 h-full w-full animate-in fade-in zoom-in-105 object-cover duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/30" />
          <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
            <p className="text-xs font-semibold uppercase tracking-widest text-neon">
              Step {step + 1} of {stepMeta.length}
            </p>
            <p className="mt-1 text-2xl font-bold leading-tight">
              {step === 0 && "Pick your date"}
              {step === 1 && "Set the vibe"}
              {step === 2 && "Lock it in"}
              {step === 3 && "Almost there"}
            </p>
          </div>
        </div>

        <div className="flex flex-col p-6">
          <div className="mb-5 flex items-center gap-2">
            {stepMeta.map(({ label, icon: Icon }, i) => (
              <div key={label} className="flex flex-1 items-center gap-2">
                <div
                  className={cn(
                    "grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 transition-all",
                    i < step && "border-primary bg-primary text-primary-foreground",
                    i === step && "border-primary text-primary scale-110",
                    i > step && "border-border text-muted-foreground",
                  )}
                >
                  {i < step ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </div>
                {i < stepMeta.length - 1 && (
                  <div
                    className={cn(
                      "h-0.5 flex-1 rounded-full transition-colors",
                      i < step ? "bg-primary" : "bg-border",
                    )}
                  />
                )}
              </div>
            ))}
          </div>

          <DialogHeader className="mb-1">
            <DialogTitle>
              {step === 0 && "When's the party?"}
              {step === 1 && "What's the occasion?"}
              {step === 2 && "Where's the party?"}
              {step === 3 && "How do we reach you?"}
            </DialogTitle>
            <DialogDescription>
              {step === 0 && "Pick a date and we'll show you what's free."}
              {step === 1 && "Hover a card to preview it — helps us recommend add-ons."}
              {step === 2 && "Tell us where to roll up, and what else you're after."}
              {step === 3 && "We'll save your details and follow up, even if you don't book today."}
            </DialogDescription>
          </DialogHeader>

          <div
            key={step}
            className={cn(
              "flex-1 py-2 duration-300",
              dir === "next"
                ? "animate-in slide-in-from-right-8 fade-in"
                : "animate-in slide-in-from-left-8 fade-in",
            )}
          >
            {step === 0 && (
              <div className="flex h-full items-center justify-center py-6">
                <DateField
                  value={event.date}
                  onChange={(date) => setEvent({ date })}
                  placeholder="Choose your event date"
                  className="w-full justify-center py-4 text-base"
                  aria-label="Event date"
                />
              </div>
            )}

            {step === 1 && (
              <div className="grid grid-cols-2 gap-2.5">
                {eventTypes.map((t) => {
                  const selected = event.eventType === t.slug;
                  return (
                    <button
                      key={t.slug}
                      type="button"
                      onMouseEnter={() => setHoveredType(t.slug)}
                      onMouseLeave={() => setHoveredType(null)}
                      onClick={() => setEvent({ eventType: t.slug })}
                      className={cn(
                        "group relative isolate flex aspect-[4/3] items-end overflow-hidden rounded-xl text-left transition",
                        selected ? "ring-2 ring-primary ring-offset-2" : "hover:-translate-y-0.5",
                      )}
                    >
                      <img
                        src={t.image}
                        alt=""
                        className="absolute inset-0 -z-10 h-full w-full object-cover transition duration-500 group-hover:scale-110"
                      />
                      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                      {selected && (
                        <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                      <span className="p-2 text-xs font-semibold text-white">{t.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <label className="field flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" />
                  <input
                    required
                    autoFocus
                    placeholder="Event address or city"
                    value={event.address}
                    onChange={(e) => setEvent({ address: e.target.value })}
                    className="w-full bg-transparent outline-none"
                    aria-label="Address"
                  />
                </label>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    What do you want to check? (pick any)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {categories.map((c) => {
                      const selected = interests.includes(c.id);
                      const Icon = categoryIcons[c.id] ?? PartyPopper;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setInterests((cur) =>
                              selected ? cur.filter((i) => i !== c.id) : [...cur, c.id],
                            )
                          }
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition",
                            selected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border hover:border-primary/40",
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={contact.hp}
                  onChange={(e) => setContact((c) => ({ ...c, hp: e.target.value }))}
                  className="hidden"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                />
                <label className="field flex items-center gap-2">
                  <input
                    required
                    autoFocus
                    placeholder="Your name"
                    value={contact.name}
                    onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
                    className="w-full bg-transparent outline-none"
                    aria-label="Your name"
                  />
                </label>
                <label className="field flex items-center gap-2">
                  <input
                    required
                    type="email"
                    placeholder="Email address"
                    value={contact.email}
                    onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
                    className="w-full bg-transparent outline-none"
                    aria-label="Email address"
                  />
                </label>
                <label className="field flex items-center gap-2">
                  <input
                    required
                    type="tel"
                    placeholder="Phone number"
                    value={contact.phone}
                    onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                    className="w-full bg-transparent outline-none"
                    aria-label="Phone number"
                  />
                </label>
                {contactErr && <p className="text-sm text-destructive">{contactErr}</p>}
                <p className="text-xs text-muted-foreground">
                  We'll save your date, occasion and address with this so our team can follow up —
                  even if you don't finish booking today.
                </p>
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between">
            {step > 0 ? (
              <button type="button" onClick={() => go(step - 1)} className="btn btn-ghost gap-1">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            ) : (
              <span />
            )}
            {step < stepMeta.length - 1 ? (
              <button
                type="button"
                disabled={!canNext}
                onClick={() => go(step + 1)}
                className="btn btn-primary gap-1 disabled:opacity-50"
              >
                Next <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={submit}
                className="btn btn-primary gap-1 disabled:opacity-50"
              >
                <CalendarCheck className="h-4 w-4" />
                {submitting ? "Checking..." : "Check availability"}
              </button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
