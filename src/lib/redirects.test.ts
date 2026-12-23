import { readFileSync } from "node:fs";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { eventTypes } from "@/data/catalog";
import type { ContentPage } from "@/lib/content.functions";
import { routeTree } from "@/routeTree.gen";
import pagesJson from "@/server/content/pages.json";
import { REDIRECTS, redirectFor } from "./redirects";

const pages = pagesJson as unknown as Record<string, ContentPage>;
const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

// A path is a page if a route matches it AND, for data-driven routes, the record exists.
const isPage = (raw: string) => {
  const path = raw.split("#")[0]!.replace(/\/+$/, "") || "/";
  const id = router.matchRoutes(path).at(-1)?.routeId;
  if (id === "/$city" || id === "/blog/$slug") return path in pages;
  if (id === "/events/$type") return eventTypes.some((e) => `/events/${e.slug}` === path);
  return id !== undefined && id !== rootRouteId;
};

const old = readFileSync("docs/seo/old-site-urls.txt", "utf8").split(/\r?\n/).filter(Boolean);

describe("old-site redirects", () => {
  it("normalizes trailing slash and case", () => {
    expect(redirectFor("/Terms-Conditions/")).toBe("/terms");
    expect(redirectFor("/terms")).toBeUndefined();
    expect(redirectFor("/service-areas/oakville/")).toBe("/oakville");
  });

  it("every redirect lands on a real page", () => {
    for (const to of Object.values(REDIRECTS)) expect(isPage(to), to).toBe(true);
  });

  it("every old URL is a page or a redirect, never a 404", () => {
    const missing = old.filter((p) => !redirectFor(p) && !isPage(p));
    expect(missing).toEqual([]);
  });
});

describe("migrated content", () => {
  const all = Object.entries(pages);

  it("has the 60 city pages and 21 posts", () => {
    expect(all.filter(([, p]) => p.kind === "city")).toHaveLength(60);
    expect(all.filter(([, p]) => p.kind === "post")).toHaveLength(21);
  });

  it("keeps title, description and structured data", () => {
    for (const [path, p] of all) {
      expect(p.title, path).not.toBe("");
      expect(p.description, path).not.toBe("");
      expect(p.ld.length, path).toBeGreaterThan(0);
      for (const ld of p.ld) expect(() => JSON.parse(ld), path).not.toThrow();
    }
  });

  // html is rendered with dangerouslySetInnerHTML, so only the tags the
  // migration script emits are allowed, with no attributes except on <a>.
  it("html contains only safe tags", () => {
    for (const [path, p] of all) {
      for (const [tag] of p.html.matchAll(/<[^>]+>/g)) {
        const ok =
          /^<\/?(h2|h3|h4|p|ul|li|strong|em|figure)>$/.test(tag) ||
          /^<img src="https:\/\/[^"]*" alt="[^"]*" loading="lazy" \/>$/.test(tag) ||
          tag === "</a>" ||
          /^<a href="(\/[^"]*|https:\/\/[^"]*|tel:[^"]*|mailto:[^"]*)"( rel="noopener" target="_blank")?>$/.test(
            tag,
          );
        expect(ok, `${path}: ${tag}`).toBe(true);
      }
    }
  });

  it("internal links point at real pages", () => {
    for (const [path, p] of all)
      for (const [, href] of p.html.matchAll(/href="(\/[^"]*)"/g))
        expect(isPage(href!), `${path} -> ${href}`).toBe(true);
  });
});
