import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageHero, meta } from "@/components/site/PageHero";
import { doUnsubscribe } from "@/lib/unsubscribe.functions";

// Ismail v2.8.1 /unsubscribe: the signed link in follow-up emails. Runs on page load
// (not in the loader) so link scanners that fetch without JS don't unsubscribe people.
export const Route = createFileRoute("/unsubscribe")({
  validateSearch: (s: Record<string, unknown>) => ({
    e: String(s["e"] ?? ""),
    k: String(s["k"] ?? ""),
  }),
  head: () => {
    const m = meta("Unsubscribe", "Stop follow-up and marketing messages from GameZone Events.");
    return { meta: [...m.meta, { name: "robots", content: "noindex" }] };
  },
  component: Unsubscribe,
});

function Unsubscribe() {
  const { e, k } = Route.useSearch();
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    doUnsubscribe({ data: { e, k } }).then(
      (r) => setOk(r.ok),
      () => setOk(false),
    );
  }, [e, k]);
  if (ok === null) return <PageHero title="One moment…" />;
  return ok ? (
    <PageHero
      title="You’re unsubscribed"
      intro="You won’t receive any more follow-up or marketing messages from us. Booking receipts and event updates for an active booking will still be sent."
    />
  ) : (
    <PageHero
      title="Link not valid"
      intro="This unsubscribe link is not valid. Please contact us and we’ll remove you."
    />
  );
}
