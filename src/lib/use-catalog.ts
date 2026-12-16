import { useMemo } from "react";
import { rootRouteId, useLoaderData } from "@tanstack/react-router";
import { applyLive } from "@/data/catalog";

/** The public catalogue with staff edits applied (loaded once by the root route). */
export function useCatalog() {
  const live = useLoaderData({ from: rootRouteId });
  return useMemo(() => applyLive(live), [live]);
}
