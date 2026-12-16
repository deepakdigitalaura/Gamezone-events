import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { Plus, Trash2 } from "lucide-react";
import { useCart } from "@/lib/cart";
import { money } from "@/lib/pricing";
import { addOnPrice, useSuggestions } from "@/lib/recommend";

// Markup follows the client's approved redesign (.summary/.srow classes in src/styles/gamezone.css).
// Pricing comes from useCart().totals unchanged — this is presentation only.
export function OrderSummary({ cta }: { cta?: React.ReactNode }) {
  const { lines, totals, remove, event, add, deliveryQuoted } = useCart();
  const suggestions = useSuggestions(2);
  return (
    <aside className="summary">
      <h3>Order summary</h3>
      {event.date && (
        <p className="meta" style={{ marginTop: "-10px", marginBottom: "16px" }}>
          {format(parseISO(event.date), "MMM d, yyyy")} · {event.startTime} · {event.hours} hrs
          {event.city && ` · ${event.city}`}
        </p>
      )}
      {lines.length === 0 ? (
        <p style={{ color: "var(--gzmuted)" }}>
          Your party is empty.{" "}
          <Link to="/booking-gaming-trailer" className="is-link">
            Start with a gaming truck
          </Link>
          .
        </p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {lines.map((l) => (
            <li key={l.item.slug} className="srow">
              <span style={{ minWidth: 0 }}>
                <b style={{ color: "#fff" }}>{l.name}</b>
                <br />
                {l.unitLabel}
              </span>
              <span style={{ display: "flex", gap: 10, alignItems: "center", flexShrink: 0 }}>
                {money(l.total)}
                <button
                  onClick={() => remove(l.item.slug)}
                  aria-label={`Remove ${l.name}`}
                  className="remove"
                  style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {suggestions.length > 0 && (
        <div style={{ marginTop: 18, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
          <p className="eyebrow">Complete your party</p>
          {suggestions.map((l) => (
            <button
              key={l.slug}
              onClick={() => add(l.slug)}
              className="btn btn-ghost btn-sm"
              style={{
                width: "100%",
                justifyContent: "space-between",
                marginBottom: 8,
                textAlign: "left",
              }}
            >
              <span>
                {l.name} · +{money(addOnPrice(l, event.hours))}
              </span>
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          ))}
        </div>
      )}
      <div style={{ marginTop: 18, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
        <div className="srow">
          <span>Subtotal</span>
          <span>{money(totals.subtotal)}</span>
        </div>
        {totals.discount > 0 && (
          <div className="srow">
            <span>Truck bundle discount (10% on extras)</span>
            <span className="free">−{money(totals.discount)}</span>
          </div>
        )}
        <div className="srow">
          <span>
            Delivery
            {!deliveryQuoted
              ? " (estimate — confirmed from your address)"
              : totals.delivery === 0
                ? " (free to your address)"
                : ""}
          </span>
          <span className={deliveryQuoted && totals.delivery === 0 ? "free" : undefined}>
            {deliveryQuoted && totals.delivery === 0 ? "FREE" : money(totals.delivery)}
          </span>
        </div>
        <div className="srow">
          <span>HST (13%)</span>
          <span>{money(totals.tax)}</span>
        </div>
        <div className="srow total">
          <span>Total</span>
          <span>{money(totals.total)}</span>
        </div>
      </div>
      {cta && <div style={{ marginTop: 16 }}>{cta}</div>}
    </aside>
  );
}
