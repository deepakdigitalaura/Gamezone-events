import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { PolicyPage, policyMeta } from "@/components/site/Policy";

export const Route = createFileRoute("/privacy")({
  head: () => meta(...policyMeta("privacy")),
  component: () => <PolicyPage slug="privacy" />,
});
