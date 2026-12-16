---
description: Branding, reference-site UX parity, responsive layout, accessibility
globs: ["src/components/**", "src/routes/**/*.tsx", "src/styles.css", "src/assets/**"]
---

# UI & branding rules

- **Brand assets over invented ones.** Use the real Game Zone Events logo, truck photography, and brand colors/fonts once supplied by the client, applied as design tokens (CSS variables / Tailwind theme in `src/styles.css`), matching the parent `gamezoneevents.ca` site's identity. Where no real asset exists yet, keep the current Lovable placeholder styling rather than inventing a new palette.
- **Trucks are the visual hero.** Hero sections, listing grids, and combo pages show the gaming truck first with strong photography — this is both a brand rule and the booking-order rule in [[.claude/rules/booking-logic.md]].
- **Reference sites (grandriverinflatables.com/rentals, plandaro.com) guide UX patterns**, not business rules: multi-item cart clarity, "complete your party" add-on framing, sticky order summary, itemized surcharge shown before payment. Match their clarity/low-friction patterns; don't copy their branding.
- **Mobile-first.** Design/verify the mobile layout first — most bookings happen from a phone. The existing `/book` flow already collapses the order summary to a bottom bar on mobile (`OrderSummary`/`book.tsx`); keep that pattern for new flows.
- **Accessibility: WCAG 2.1 AA** on core flows — color contrast, keyboard navigation, visible focus, labeled form fields, alt text on all images, ARIA on calendar/accordion widgets. The shadcn/ui (Radix) primitives in `src/components/ui/*` already carry a lot of this — prefer them over custom-rolled interactive elements.
- **Consistent iconography.** Use `lucide-react` (already a dependency) for all new icons rather than introducing another icon set.
- **Reuse existing site components** (`src/components/site/Header.tsx`, `Footer.tsx`, `PageHero.tsx`, `ProductCard.tsx`, `OrderSummary.tsx`) instead of building new one-off layout components for the same concerns.
