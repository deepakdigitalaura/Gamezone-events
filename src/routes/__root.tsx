import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { CartProvider } from "../lib/cart";
import { captureAttribution } from "../lib/attribution";
import { liveListingsQuery } from "../lib/catalog.functions";
import { BookingFooter, BookingHeader, Header } from "../components/site/Header";
import { FloatCall } from "../components/site/FloatCall";
import { CtaBand } from "../components/site/CtaBand";
import { Footer } from "../components/site/Footer";
import appCss from "../styles.css?url";
import gamezoneCss from "../styles/gamezone.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: ({ context }) => context.queryClient.ensureQueryData(liveListingsQuery),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Game Zone Events" },
      { name: "description", content: "Mobile gaming trailers and party rentals." },
      { name: "author", content: "Game Zone Events" },
      { property: "og:title", content: "Game Zone Events" },
      { property: "og:description", content: "Mobile gaming trailers and party rentals." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Chakra+Petch:ital,wght@0,500;0,600;0,700;1,700&family=Manrope:wght@400;500;600;700;800&family=Outfit:wght@400;500;600&display=swap",
      },
      { rel: "stylesheet", href: gamezoneCss },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

// The staff and vendor areas are full-screen Tailwind apps, not public pages.
const isBarePath = (pathname: string) => /^\/(admin|vendor)/.test(pathname);
const isBookingPath = (pathname: string) => /^\/(booking-gaming-trailer|book)(\/|$)/.test(pathname);

function RootShell({ children }: { children: ReactNode }) {
  // `gz` switches on the approved public redesign (src/styles/gamezone.css).
  // Scoped to the body class so the theme's .grid/.card/.badge rules can never
  // reach /admin and /vendor, where those names are Tailwind utilities.
  const path = useRouterState({ select: (s) => s.location.pathname });
  const bare = isBarePath(path);
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      {/* `dark` keeps the Tailwind-styled public pages (cart, checkout, product) in the same
          dark palette as the redesign until each one is ported to the gz classes. */}
      <body
        className={
          bare ? "gzadmin dark" : `gz dark has-mbar${isBookingPath(path) ? " is-booking" : ""}`
        }
      >
        {children}
        <Scripts />
      </body>
    </html>
  );
}

// Cursor spotlight on cards (Ismail site.js): sets --mx/--my that gamezone.css reads. Fine pointers only.
function cardSpotlight() {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const sel = ".pkg, .xcard, .pcard, .unit, .rides";
  let raf = 0;
  let last: PointerEvent | null = null;
  const move = (e: PointerEvent) => {
    last = e;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const c = (last?.target as Element | null)?.closest?.<HTMLElement>(sel);
      if (!c || !last) return;
      const r = c.getBoundingClientRect();
      c.style.setProperty("--mx", `${last.clientX - r.left}px`);
      c.style.setProperty("--my", `${last.clientY - r.top}px`);
    });
  };
  const out = (e: PointerEvent) => {
    const c = (e.target as Element | null)?.closest?.<HTMLElement>(sel);
    if (c && !c.contains(e.relatedTarget as Node | null)) {
      c.style.removeProperty("--mx");
      c.style.removeProperty("--my");
    }
  };
  document.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("pointerout", out);
  return () => {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerout", out);
  };
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const bare = isBarePath(path);
  const booking = isBookingPath(path);
  useEffect(captureAttribution, []);
  useEffect(cardSpotlight, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <CartProvider>
        {bare ? (
          <Outlet />
        ) : (
          <>
            {booking ? <BookingHeader /> : <Header />}
            <main id="main">
              <Outlet />
            </main>
            {/* Ismail's quote page has no CTA band (views/site.js cart(): cta: false). */}
            {!["/inquiry", "/privacy", "/terms", "/refund-cancellation-policy"].includes(path) && (
              <CtaBand />
            )}
            {booking ? <BookingFooter /> : <Footer />}
            <FloatCall />
          </>
        )}
      </CartProvider>
    </QueryClientProvider>
  );
}
