import { createFileRoute } from "@tanstack/react-router";
import { PageHero, meta } from "@/components/site/PageHero";

export const Route = createFileRoute("/terms")({
  head: () => meta("Rental Terms", "Rental terms and conditions for Game Zone Events bookings."),
  component: () => (
    <>
      <PageHero eyebrow="Legal" title="Rental terms" />
      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="wrap">
          <div className="prose">
            <p>
              Bookings are confirmed once our team verifies availability and payment is received.
            </p>
            <p>
              Free rescheduling up to 7 days before your event. Weather-related inflatable
              cancellations are rescheduled at no charge.
            </p>
            <p>
              Customers must provide safe, level access for setup. A 1-hour gap is kept between
              bookings for setup and teardown.
            </p>
            <p className="meta">
              These are placeholder terms; final legal wording will be supplied by Game Zone Events.
            </p>
          </div>
        </div>
      </section>
    </>
  ),
});
