import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { PolicyPage, policyMeta } from "@/components/site/Policy";

export const Route = createFileRoute("/terms")({
  head: () => meta(...policyMeta("terms")),
  component: () => <PolicyPage slug="terms" />,
});
