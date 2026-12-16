import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import truckInterior from "@/assets/gz/trailer-a-wide.jpg";
import { meta } from "@/components/site/PageHero";
import { getTruckCatalog } from "@/lib/truck.functions";

// Layout follows the client's redesign; copy uses only owner-confirmed trailer facts (Dec 16 2026).
export const Route = createFileRoute("/about")({
  head: () =>
    meta(
      "About Us",
      "GameZone Events brings mobile gaming trailer parties with a Game Coach to birthdays, schools and corporate events across the GTA and Ontario.",
    ),
  component: About,
});

function About() {
  // Staff-editable (Admin → Trailer checkout); both trailers share this value for now.
  const [capacity, setCapacity] = useState(24);
  useEffect(() => {
    getTruckCatalog({ data: {} }).then((r) => {
      if (r.ok) setCapacity(r.settings.playerCapacity ?? 24);
    });
  }, []);
  return (
    <section className="sec">
      <div
        className="wrap"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: 40,
          alignItems: "center",
        }}
      >
        <div>
          <p className="eyebrow">About GameZone Events</p>
          <h1 style={{ fontSize: "clamp(1.9rem,4vw,2.8rem)", marginBottom: 16 }}>
            A party delivered to your front door
          </h1>
          <p style={{ color: "var(--gzmuted)" }}>
            GameZone Events brings a mobile gaming trailer straight to you — for birthdays, schools,
            corporate events and community celebrations across the GTA and Ontario. Our two
            climate-controlled trailers (24 ft with 6 TVs, and 40 ft with 8 TVs) host up to{" "}
            {capacity} players gaming at one time.
          </p>
          <p style={{ color: "var(--gzmuted)" }}>
            A Game Coach helps players and manages gameplay throughout every session, so hosts get
            to enjoy the party too. We provide our own power; please allow approximately 3–5 car
            lengths of clear, accessible parking for our truck and trailer together.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 20 }}>
            <Link className="btn btn-lime" to="/gaming-trucks">
              See the trailers
            </Link>
            <Link className="btn btn-ghost" to="/contact">
              Talk to us
            </Link>
          </div>
        </div>
        <img
          src={truckInterior}
          alt="Kids playing on the wall of screens inside a GameZone gaming trailer"
          style={{
            width: "100%",
            height: 420,
            objectFit: "cover",
            border: "1px solid var(--line)",
          }}
          loading="lazy"
        />
      </div>
    </section>
  );
}
