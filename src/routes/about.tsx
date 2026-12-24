import { createFileRoute, Link } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { Crumbs } from "@/components/site/iz";

// Ismail's approved v2.8.1 About page (views/site.js cmsPage() for slug "about", copy from
// lib/content.js ABOUT), on our URLs.
export const Route = createFileRoute("/about")({
  head: () =>
    meta(
      "About Us",
      "GameZone Events brings hosted gaming and coordinated event options to birthdays, schools, companies and community gatherings across the GTA and selected Ontario areas.",
    ),
  component: About,
});

function About() {
  return (
    <section className="sec">
      <div className="wrap split center-y">
        <div>
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "About"],
            ]}
          />
          <h1>Built around great shared experiences</h1>
          <div className="prose">
            <p>
              GameZone Events brings hosted gaming and coordinated event options to birthdays,
              schools, companies and community gatherings across the GTA and selected Ontario areas.
            </p>
            <p>
              Our two gaming trailers—a 24-foot unit with six TVs and a 40-foot unit with
              eight—arrive with a Game Coach, climate control and our own power. We plan each event
              around your group, your site and your schedule, and we work with trusted partners when
              you want more than gaming.
            </p>
          </div>
          <div className="row-actions">
            <Link className="btn btn-lime" to="/gaming-trucks">
              Meet the Trailers
            </Link>
            <Link className="btn btn-ghost" to="/build-your-event">
              Plan an Event
            </Link>
          </div>
        </div>
        <div>
          <img
            src="/iz/photo-wide.webp"
            alt="Inside a GameZone trailer: a row of screens and seating"
            className="about-img"
            loading="lazy"
            width={900}
            height={600}
          />
        </div>
      </div>
    </section>
  );
}
