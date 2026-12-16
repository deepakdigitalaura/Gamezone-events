import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getVendor, inquiryOnly, isTrailer } from "@/data/catalog";
import { useCatalog } from "./use-catalog";
import { lineTotal, summarize } from "./pricing";
import { getDeliveryQuote } from "./booking.functions";
import { durationLabel } from "./durations";
import { torontoParts } from "./utils";

export interface CartItem {
  slug: string;
  qty: number;
  packageId?: string | undefined;
}
export interface EventDetails {
  date: string;
  startTime: string;
  hours: number;
  address: string;
  city: string;
  distanceKm: number;
  guests: number;
  eventType: string;
  /** Optional, used only to pick add-on suggestions. */
  age?: number | undefined;
  theme?: string | undefined;
  budget?: number | undefined;
}

const defaultEvent: EventDetails = {
  date: "",
  startTime: "14:00",
  hours: 2,
  address: "",
  city: "",
  distanceKm: 15,
  guests: 20,
  eventType: "birthdays",
};

interface CartCtx {
  items: CartItem[];
  event: EventDetails;
  add: (slug: string, qty?: number, packageId?: string) => void;
  setQty: (slug: string, qty: number) => void;
  remove: (slug: string) => void;
  clear: () => void;
  setEvent: (e: Partial<EventDetails>) => void;
  lines: {
    item: CartItem;
    name: string;
    total: number;
    own: boolean;
    /** A gaming trailer (trailer-only rules: no overnight). */
    trailer: boolean;
    unitLabel: string;
  }[];
  totals: ReturnType<typeof summarize>;
  /** True once the server has priced delivery for this address; before that it reads as pending. */
  deliveryQuoted: boolean;
  count: number;
}

const Ctx = createContext<CartCtx | null>(null);
const KEY = "gze-cart-v1";

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [event, setEventState] = useState<EventDetails>(defaultEvent);
  const [loaded, setLoaded] = useState(false);
  /** Server's delivery fee for this address; null until there's an address to quote from. */
  const [delivery, setDelivery] = useState<number | null>(null);
  const { getListing, packages } = useCatalog();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const p = JSON.parse(raw);
        setItems(p.items ?? []);
        const saved = { ...defaultEvent, ...p.event };
        // A cart kept from an earlier visit can hold a date that has since passed; don't
        // hand it back as if it were still bookable.
        if (saved.date && saved.date < torontoParts(new Date()).date) saved.date = "";
        setEventState(saved);
      }
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify({ items, event }));
  }, [items, event, loaded]);

  // Delivery is worked out from the address the customer typed, not a distance they guess.
  const ids = items.map((i) => i.packageId ?? i.slug).join(",");
  const { address, city } = event;
  useEffect(() => {
    if (!ids || address.trim().length < 3 || !city.trim()) return setDelivery(null);
    let live = true;
    const t = setTimeout(() => {
      void getDeliveryQuote({ data: { listingIds: ids.split(","), address, city } })
        .catch(() => null)
        .then((r) => live && setDelivery(r ? r.delivery : null));
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [ids, address, city]);

  const value = useMemo<CartCtx>(() => {
    const lines = items
      .flatMap((item) => {
        const l = getListing(item.slug);
        const pkg = packages.find((p) => p.id === item.packageId);
        // Inquiry-only items never belong in a cart; drop any left in saved storage.
        if (!l || inquiryOnly(l) || (item.packageId && !pkg)) return [];
        const own = getVendor(l.vendorId).own;
        return [
          {
            item,
            own,
            trailer: isTrailer(l),
            name: pkg ? `${l.name} · ${pkg.name}` : l.name,
            unitLabel: pkg
              ? `${pkg.hours} hr package`
              : l.unit === "hour" || l.ladder
                ? durationLabel(event.hours)
                : l.unit === "item"
                  ? `× ${item.qty}`
                  : "per event",
            total: lineTotal({
              unitPrice: l.price,
              qty: item.qty,
              unit: l.unit,
              hours: event.hours,
              packagePrice: pkg?.price,
              ladder: l.ladder,
            }),
          },
        ];
      })
      .sort((a, b) => Number(b.own) - Number(a.own));
    const subtotal = lines.reduce((s, l) => s + l.total, 0);
    const partner = lines.filter((l) => !l.own).reduce((s, l) => s + l.total, 0);
    const hasTruck = lines.some((l) => l.trailer);
    return {
      items,
      event,
      lines,
      // Count what's shown, not raw storage: a saved item whose listing/package
      // was since unpublished is skipped in `lines` and must not inflate the badge.
      count: lines.length,
      totals: summarize(subtotal, partner, hasTruck, event.distanceKm, delivery),
      deliveryQuoted: delivery !== null,
      add: (slug, qty = 1, packageId) =>
        setItems((cur) => {
          const l = getListing(slug);
          if (l && inquiryOnly(l)) return cur; // use the inquiry form instead
          // Only one gaming truck per booking: replace any existing truck.
          const base =
            l?.category === "gaming-trucks"
              ? cur.filter((c) => getListing(c.slug)?.category !== "gaming-trucks")
              : cur.filter((c) => c.slug !== slug);
          return [...base, { slug, qty, packageId }];
        }),
      setQty: (slug, qty) =>
        setItems((cur) => cur.map((c) => (c.slug === slug ? { ...c, qty: Math.max(1, qty) } : c))),
      remove: (slug) => setItems((cur) => cur.filter((c) => c.slug !== slug)),
      clear: () => setItems([]),
      setEvent: (e) => setEventState((cur) => ({ ...cur, ...e })),
    };
  }, [items, event, delivery, getListing, packages]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart outside provider");
  return c;
}
