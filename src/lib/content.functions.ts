// Old-site content (city pages, blog) served from the server bundle only,
// so the ~1.4 MB JSON never ships to the browser.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type ContentPage = {
  kind: "city" | "post" | "blog";
  title: string;
  description: string;
  h1: string;
  name?: string | undefined;
  eyebrow?: string | undefined;
  meta?: string | undefined;
  html: string;
  faq: { q: string; a: string }[];
  ld: string[]; // JSON-LD blocks, already serialized
  images: { src: string; alt: string }[];
};

const load = async () =>
  (await import("@/server/content/pages.json")).default as unknown as Record<string, ContentPage>;

export type PageView = Omit<ContentPage, "images">;
export type Summary = Pick<ContentPage, "h1" | "description" | "name" | "eyebrow" | "meta"> & {
  path: string;
  date?: string | undefined; // ISO datePublished from the page's JSON-LD
  readMin?: number | undefined;
  image?: { src: string; alt: string } | undefined;
};

export const getContent = createServerFn({ method: "GET" })
  .validator((v: unknown) =>
    z.object({ path: z.string().max(200), kind: z.enum(["city", "post", "blog"]) }).parse(v),
  )
  .handler(async ({ data }): Promise<PageView | null> => {
    const page = (await load())[data.path];
    if (!page || page.kind !== data.kind) return null;
    const { images: _images, ...view } = page;
    return view;
  });

export const listContent = createServerFn({ method: "GET" })
  .validator((v: unknown) => z.enum(["city", "post"]).parse(v))
  .handler(async ({ data }): Promise<Summary[]> =>
    Object.entries(await load())
      .filter(([, p]) => p.kind === data)
      .map(([path, p]) => ({
        path,
        name: p.name,
        h1: p.h1,
        description: p.description,
        eyebrow: p.eyebrow,
        meta: p.meta,
        date: p.ld.join("").match(/"datePublished":"([^"]+)"/)?.[1],
        readMin: Number(p.meta?.match(/(\d+)\s*min read/)?.[1]) || undefined,
        image: p.images[0],
      }))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
  );
