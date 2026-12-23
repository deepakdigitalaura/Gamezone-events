import { createFileRoute, Link } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { Crumbs, OCCASIONS, PlannerForm } from "@/components/site/iz";
import { Steps } from "@/components/site/GroupForm";

export const Route = createFileRoute("/build-your-event")({
  head: () =>
    meta(
      "Build Your Event",
      "Tell us your date, location and the activities you’re considering and we’ll turn them into a clear, workable event plan.",
    ),
  validateSearch: (s: Record<string, unknown>): { occasion?: string } => {
    const o = String(s["occasion"]);
    return OCCASIONS.includes(o) ? { occasion: o } : {};
  },
  component: BuildEvent,
});

// Ismail v2.8.1 buildEvent() (default type).
function BuildEvent() {
  const { occasion } = Route.useSearch();
  return (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "Build Your Event"],
            ]}
          />
          <h1>Build your event with us</h1>
          <p className="lead">
            Start with your date, location and the activities you’re considering. We’ll help turn
            them into a clear, workable event plan. No need to know every detail yet.
          </p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap split">
          <div className="note-box">
            <h3>What happens next</h3>
            <Steps
              list={[
                ["We confirm your request right away", "You get a reference number."],
                ["We check trailers, extras and partner items", "For your date and location."],
                ["You receive one plan or quote", "Nothing is booked until you approve and pay."],
              ]}
            />
            <p className="fine">
              Just need gaming for a birthday? <Link to="/booking-gaming-trailer">Book online</Link>{" "}
              in a few minutes.
            </p>
          </div>
          <PlannerForm occasion={occasion ?? ""} />
        </div>
      </section>
    </>
  );
}
