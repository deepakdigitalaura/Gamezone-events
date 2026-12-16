import { createFileRoute } from "@tanstack/react-router";
import { PageHero, meta } from "@/components/site/PageHero";

export const Route = createFileRoute("/privacy")({
  head: () => meta("Privacy Policy", "How Game Zone Events handles your personal information."),
  component: () => (
    <>
      <PageHero eyebrow="Legal" title="Privacy policy" />
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          <div className="prose">
            <p>
              We collect only what we need to plan and deliver your event: contact details, event
              address and booking items.
            </p>
            <p>
              Details are shared only with the vendors fulfilling your booking. We never sell your
              data.
            </p>
            <p className="meta">
              Placeholder policy; final wording will be supplied by Game Zone Events.
            </p>
          </div>
        </div>
      </section>
    </>
  ),
});
