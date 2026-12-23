import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { Crumbs, SecHead } from "@/components/site/iz";
import { GroupForm, GroupPrice } from "@/components/site/GroupForm";
import { getTruckCatalog } from "@/lib/truck.functions";

export const Route = createFileRoute("/schools-camps")({
  head: () =>
    meta(
      "School & Camp Gaming Events",
      "Gaming events for schools, camps and youth groups with rotation plans. From $799 for 2 hours before travel and HST.",
    ),
  loader: () => getTruckCatalog({ data: { staff: false } }),
  component: Schools,
});

// Ismail v2.8.1 schools().
function Schools() {
  const cat = Route.useLoaderData();
  const rates = cat.ok ? cat.settings.checkout.corporateRates : [];
  return (
    <>
      <section className="page-hero has-img">
        <div className="page-hero-img" style={{ backgroundImage: "url(/iz/photo-lounge.webp)" }} />
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["/groups", "Corporate & Schools"],
              ["", "Schools & Camps"],
            ]}
          />
          <h1>A gaming experience built around your group.</h1>
          <p className="lead">
            Plan a school, camp or youth-group event with suitable games, player rotations and a
            clear schedule.
          </p>
          <div className="row-actions">
            <a className="btn btn-lime" href="#school-quote">
              Request a School or Camp Quote
            </a>
          </div>
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          <div className="three-up">
            <div>
              <h3>A plan for your timetable</h3>
              <p>Tell us your classes or groups and available hours.</p>
            </div>
            <div>
              <h3>Suitable play</h3>
              <p>Share age ranges and game preferences for review.</p>
            </div>
            <div>
              <h3>Practical setup</h3>
              <p>We check parking, access, power restrictions and supervision arrangements.</p>
            </div>
          </div>
          <GroupPrice
            rates={rates}
            extraHour={cat.ok ? cat.settings.checkout.corporateExtraHour : 0}
          />
        </div>
      </section>
      <section className="sec alt">
        <div className="wrap split">
          <div>
            <SecHead
              title="Keep the day moving"
              lead="We can plan gaming sessions around camp groups and your activity timetable. Tell us ages, attendance and space so we can recommend a deliverable scope."
            />
            <p className="muted">
              Each trailer supports up to 24 players at once; total attendance can be higher with a
              rotation plan. Our Game Coach runs the gaming; your adult organizers remain
              responsible for supervision.
            </p>
            <p className="fine">No child names or class rosters are needed for a quote.</p>
          </div>
          <GroupForm id="school-quote" orgType="School" rates={rates} />
        </div>
      </section>
    </>
  );
}
