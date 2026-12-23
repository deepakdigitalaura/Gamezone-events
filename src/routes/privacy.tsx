import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/site/PageHero";
import { Crumbs } from "@/components/site/iz";

// Ismail v2.8.1 policyPage('privacy') with his POLICIES.privacy copy (lib/content.js) verbatim.
const SECTIONS: [string, string, string][] = [
  [
    "collect",
    "What we collect",
    "The details you give us to plan and deliver your event: an adult organizer’s name, email and phone, the event date, address and requirements, group size and age range, and your booking and payment history. We do not need a child’s full name, birthday or gaming account.",
  ],
  [
    "use",
    "How we use it",
    "To answer enquiries, prepare quotes, schedule and deliver your booking, take and reconcile payments, and send necessary service messages about it. Saving your contact details with an enquiry is not permission to send marketing.",
  ],
  [
    "providers",
    "Service providers",
    "Card payments are processed by Stripe; we never see or store your full card number. Our website host, database and email-delivery provider process data on our behalf to run the service. We do not sell your information.",
  ],
  [
    "marketing",
    "Marketing and media",
    "Marketing emails are sent only with your permission, and you can unsubscribe at any time. Booking terms, marketing permission and photo/video permission are separate choices. We do not use identifiable images of children in advertising without appropriate permission.",
  ],
  [
    "access",
    "Access and retention",
    "Only staff who need your information to do their job can see it. We keep booking and payment records as long as needed for the service, accounting and legal obligations.",
  ],
  [
    "rights",
    "Your choices",
    "To see, correct or delete the information we hold about you, email info@gamezoneevents.ca.",
  ],
];

export const Route = createFileRoute("/privacy")({
  head: () =>
    meta("Privacy Policy", "How GameZone Events collects, uses and protects your information."),
  component: () => (
    <>
      <section className="page-hero">
        <div className="wrap">
          <Crumbs
            list={[
              ["/", "Home"],
              ["", "Privacy Policy"],
            ]}
          />
          <h1>Privacy Policy</h1>
          <p className="lead">Effective December 19, 2026 · Version 2026-12-19</p>
          <nav className="toc" aria-label="On this page">
            <ol>
              {SECTIONS.map(([id, t]) => (
                <li key={id}>
                  <a href={`#${id}`}>{t}</a>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </section>
      <section className="sec">
        <div className="wrap prose policy">
          {SECTIONS.map(([id, t, txt]) => (
            <div key={id}>
              <h2 id={id}>{t}</h2>
              <p>{txt}</p>
            </div>
          ))}
          <p className="fine">GameZone Events · (437) 775-6910 · info@gamezoneevents.ca</p>
        </div>
      </section>
    </>
  ),
});
