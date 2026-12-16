---
description: Test/lint/build verification commands, SEO and content-migration requirements
globs: ["src/**/*.test.*", "src/test/**", "src/routes/locations*", "src/routes/blog*", "**/*.md"]
---

# Testing & SEO rules

## Verification (run with Bun, per `bunfig.toml`/`bun.lock`)

- `bun run lint` — ESLint (`eslint.config.js`)
- `bunx tsc --noEmit` or equivalent — TypeScript check (no dedicated `typecheck` script exists yet in `package.json`; add one if doing this regularly)
- `bun run test` — Vitest (existing specs: `src/lib/pricing.test.ts`, `src/test/app-routing.test.tsx`)
- `bun run build` — production build (Vite + Nitro)

Run the relevant subset for what you changed, and **report actual pass/fail output** — don't claim "tests pass" or "it builds" without having run the command in this session. If a command isn't runnable in this environment (e.g. missing env var), say so instead of guessing the result.

## SEO & content migration

Per brief §10 — this must be complete before the old site is retired, and is Phase 1 scope:

- Preserve existing URL patterns for location pages (root-level `/[city]/`, 60 pages — verified 2026-10-23 from the live sitemap, inventory in `docs/seo/old-site-urls.txt`) and blog pages (`/blog/[slug]/`), or add a tested 301 redirect for every changed URL — never a silent 404.
- Migrate metadata (title/description), structured data (`LocalBusiness`, `Product/Service`, `FAQPage`, `BreadcrumbList`), internal links, and image alt text — not just visible copy.
- Migrate historic customer/booking data with an idempotent, dry-run-capable import script and a reconciliation report — don't write a one-shot destructive import.
- New/changed public routes need: unique title + meta description, canonical URL, Open Graph tags, and should respect `robots.txt` exclusions for `/admin`, `/vendor`, cart, and checkout (the current `/admin` route already sets `noindex` — follow that pattern for any new non-public route).
- Don't remove or restructure an existing public URL without checking it against the redirect map first.
