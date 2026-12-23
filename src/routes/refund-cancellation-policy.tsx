import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { PolicyPage, policyMeta } from "@/components/site/Policy";

export const Route = createFileRoute("/refund-cancellation-policy")({
  head: () => meta(...policyMeta("refund-cancellation-policy")),
  component: () => <PolicyPage slug="refund-cancellation-policy" />,
});
