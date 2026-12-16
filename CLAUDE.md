# Game Zone Events — Project Instructions

## What this repo is right now

A **Lovable-generated frontend prototype**. Stack as actually installed (verified from `package.json`/`vite.config.ts`, not assumed):

- **TanStack Start** (file-based routes in `src/routes/`, React 19, SSR via `src/server.ts`/`src/start.ts`)
- **Vite 8** + `@lovable.dev/vite-tanstack-config` (do not add Tailwind/TanStack/React plugins manually — see comment at top of `vite.config.ts`)
- **Tailwind CSS v4**, **shadcn/ui on Radix** (`src/components/ui/*`), `lucide-react` icons
- **TypeScript**, **Vitest** + Testing Library, **ESLint** + **Prettier**
- **Bun** as package manager (`bun.lock`, `bunfig.toml`) — use `bun`, not `npm`/`yarn`, for installs/scripts
- Nitro build, Cloudflare as default deploy target (per `vite.config.ts` comment)

**No backend exists yet.** There is no database, no Stripe integration, no auth, and no API routes with real persistence. Everything a visitor sees is driven by a static in-memory array in `src/data/catalog.ts`, client-only pricing math in `src/lib/pricing.ts` ("Client-side estimate only. Production pricing must be recomputed server-side." — already flagged in the file), and a cart in `src/lib/cart.tsx`. The `/admin` route (`src/routes/admin.tsx`) explicitly says "Preview only — sign-in and live data are not connected yet." `/book` writes a fake booking reference to `sessionStorage` — there is no server confirmation, no webhook, no email.

**Database decision: Neon Postgres, not Supabase.** The developer brief's §7 stack table names Supabase (Postgres + Auth + Storage) as its suggested choice; this project has deliberately diverged to **Neon serverless Postgres** instead, chosen for its scale-to-zero pricing and instant branching, and because it pairs cleanly with the Cloudflare/Nitro deploy target via an HTTP/WebSocket driver (no raw TCP, which Cloudflare Workers can't do). This is a recorded, intentional deviation from the brief's stack suggestion, not an oversight — the brief's actual _data model and business rules_ (§8.1 onward) are unaffected and still fully authoritative. **Neon is Postgres only** — it does not provide Supabase's bundled Auth, Storage, or Edge Functions, so those are separate service decisions (see [[.claude/rules/database-payments-security.md]]).

Treat all of this as **scaffolding to build on, not a working product**. Do not describe any booking, payment, or admin action as "done" or "working" until it is backed by a real server-side implementation per the rules below.

## Authoritative sources, in order

1. **`docs/requirements/2026-10-22-zeeshan-final-requirements.md`** — the client's final requirements (Oct 22, 2026), saved verbatim. This is the contract and overrides the HTML brief wherever they differ: two parallel launch tracks (Track A rental V1, Track B small holiday store), a selected partner catalogue with "Request availability", five-path navigation, truck/crew capacity gating, and the launch-scope vs later-phases split in its §4, §12 and §17. If code conflicts with it, it wins; raise the conflict instead of silently deviating. The response plan is `GameZone-V1-Launch-Plan.pdf` (repo root).
2. **`game-zone-events-developer-brief (1).html`** (repo root) — the original developer brief. Still authoritative for its data model and business rules (§8.1 onward: commission resolution, surcharge profiles, booking snapshots) where the final requirements don't address them. Its `PHASE 1` / `PHASE 2` tags are superseded by the final requirements' launch tracks and later-phases list.
3. **Reference sites** (grandriverinflatables.com/rentals, plandaro.com) — guidance for booking-flow UX and marketplace layout patterns only. They do not override the brief's business rules.
4. **The parent Game Zone Events site / brand assets** (logo, truck photography, existing colors/fonts) — guidance for visual identity. Do not invent a new palette; apply the real brand as design tokens once assets are available, and use the current Lovable placeholder styling only where no brand asset exists yet.

Full phase/data-model/scope summary is also saved in project memory (`project_gamezone_brief.md`) if you need a quick recap, but the HTML brief is the source of truth — re-read it for anything load-bearing.

## Non-negotiables

- **No fake UI.** Every button either does the real thing or is visibly disabled/labeled as not-yet-available (like the current `/admin` and `/book` do today). Never ship a button that silently no-ops.
- **No mock business logic presented as real.** Pricing, surcharge, commission, and availability must eventually run server-side against real data. It is fine to keep client-side estimates for UX responsiveness, but the server recomputes and is authoritative, and nothing user-facing claims a price/booking is confirmed until the server says so.
- **No hardcoded vendor/category/region limits.** `src/data/catalog.ts` is a Phase-1 placeholder; the real implementation is database-backed and data-driven (see [[.claude/rules/booking-logic.md]]). Don't bake "5 vendors" or "7 categories" into logic.
- **No claiming completion without evidence.** Don't say a feature "works" without having run it (dev server, test, build) and shown the actual output. If you can't verify something (e.g. no Stripe test keys available), say so explicitly instead of asserting success.
- **Launch scope first.** Build Track A (rental V1) and Track B (holiday store, interim linked checkout allowed) per the final requirements; each track launches when its acceptance tests pass, without waiting for the other. Later phases (live partner inventory connection, vendor/crew dashboards, check-in/out and maintenance tools, routing, unified rental+store cart, Stripe Connect, margin reporting) are out of launch scope — when asked for one, say so and confirm before building it. Where the rules files still say "Phase 1" / "Phase 2", read them as "launch scope" / "later phases".

## Working with the existing code

- Inspect before editing. Read the component/route/lib file fully, and its callers, before changing it.
- Reuse what's already correct: `src/lib/pricing.ts`'s shape (subtotal/discount/delivery/tax/total), `src/lib/cart.tsx`'s cart context, the `src/components/site/*` components, and the shadcn/ui primitives are all reasonable starting points — extend them, don't rewrite from scratch.
- Don't do drive-by rewrites or refactors outside the task's scope. A pricing fix doesn't need a cart-context rewrite alongside it.
- Verify changes: run the relevant lint/typecheck/test/build command (see [[.claude/rules/testing-seo.md]]) and report actual results, including failures.

## Rules index

Focused, path-scoped rules live in `.claude/rules/`:

- [[.claude/rules/booking-logic.md]] — availability, buffers, surcharge, commission, trucks-first ordering
- [[.claude/rules/database-payments-security.md]] — persistence, migrations, Stripe, secrets, auth/authorization
- [[.claude/rules/ui-branding.md]] — branding, reference-site UX parity, responsive/a11y
- [[.claude/rules/testing-seo.md]] — test/lint/build commands, SEO and content-migration requirements

Rules files apply automatically based on which files you're touching (see each file's frontmatter glob). Read the relevant one before working in that area.
