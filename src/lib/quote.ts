// Ismail v2.8.1's event-quote basket (public/js/site.js readQ/writeQ): partner rentals the
// customer wants quoted, kept in localStorage under his key. Nothing is reserved or priced.
import { useEffect, useState } from "react";

export type QuoteItem = { slug: string; name: string; qty: number };

const QK = "gz-quote-v1";
const EV = "gz-quote";

export function readQuote(): QuoteItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(QK) || "[]");
    return Array.isArray(v) ? v.slice(0, 30) : [];
  } catch {
    return [];
  }
}

export function writeQuote(list: QuoteItem[]) {
  try {
    localStorage.setItem(QK, JSON.stringify(list));
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(EV));
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Ismail's toast (site.js toast()): one live region, shown for 2.8 s. Styles: `.toast` in gamezone.css. */
export function toast(msg: string) {
  let t = document.getElementById("toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    t.className = "toast";
    t.setAttribute("role", "status");
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
}

export const addToQuote = (slug: string, name: string) => {
  const list = readQuote();
  if (!list.some((x) => x.slug === slug)) writeQuote([...list, { slug, name, qty: 1 }]);
};

export const toggleQuote = (slug: string, name: string) => {
  const list = readQuote();
  if (list.some((x) => x.slug === slug)) {
    writeQuote(list.filter((x) => x.slug !== slug));
    toast(`${name} removed from your quote.`);
  } else {
    writeQuote([...list, { slug, name, qty: 1 }]);
    toast(`${name} added. Keep browsing or view your quote.`);
  }
};

/** Live basket; empty on the server and first render, filled after mount. */
export function useQuote() {
  const [list, setList] = useState<QuoteItem[]>([]);
  useEffect(() => {
    const sync = () => setList(readQuote());
    sync();
    const onStorage = (e: StorageEvent) => e.key === QK && sync();
    window.addEventListener(EV, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EV, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return {
    list,
    count: list.reduce((t, x) => t + x.qty, 0),
    has: (s: string) => list.some((x) => x.slug === s),
  };
}
