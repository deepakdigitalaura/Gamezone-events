import { createFileRoute, redirect } from "@tanstack/react-router";

// Packages are step 2 of the trailer checkout now; old links and bookmarks land there.
export const Route = createFileRoute("/packages")({
  beforeLoad: () => {
    throw redirect({ to: "/booking-gaming-trailer", statusCode: 301 });
  },
});
