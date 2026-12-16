// Copies the old WordPress city pages and blog posts (§16) into
// src/server/content/pages.json so they keep their URLs and search ranking.
// Rerunnable: it rebuilds the file from the live site each time.
//   bun scripts/migrate-content.ts            fetch + write
//   bun scripts/migrate-content.ts --dry-run  fetch + print a summary only
import { readFileSync, writeFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import type { ContentPage } from "../src/lib/content.functions";
import { redirectFor } from "../src/lib/redirects";

const ORIGIN = "https://gamezoneevents.ca";
const OUT = "src/server/content/pages.json";
// Tiny slug+name list for the header's Locations menu — the full pages.json is server-only.
const CITIES_OUT = "src/data/cities.json";
const dry = process.argv.includes("--dry-run");

// Old pages whose content is NOT migrated here: redirected, or replaced by a new page.
const replaced = new Set(["/", "/cart/", "/shop/", "/booking-gaming-trailer/"]);
// City-page sections dropped: booking cards (the new /packages has live prices),
// per-city testimonials (unverified), and the FAQ (rendered from its JSON-LD instead).
const DROP = /^(Book Your Party|What People Say|Frequently Asked Questions)/i;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (s: string) => esc(s).replace(/"/g, "&quot;");
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

function internal(href: string): string | null {
  let u: URL;
  try {
    u = new URL(href, ORIGIN);
  } catch {
    return null;
  }
  if (u.protocol === "tel:" || u.protocol === "mailto:") return href;
  if (u.host !== new URL(ORIGIN).host) return u.protocol.startsWith("http") ? u.href : null;
  if (u.pathname.startsWith("/wp-") || u.pathname.startsWith("/product/")) return null;
  const path = redirectFor(u.pathname) ?? (u.pathname.replace(/\/+$/, "") || "/");
  return path + u.hash;
}

const BLOCK = new Set(
  "div p section article header main aside figure figcaption blockquote table tr td th ul ol li h1 h2 h3 h4 h5 h6 br hr".split(
    " ",
  ),
);
const SKIP = new Set("script style svg noscript iframe form button select img picture".split(" "));

// Flattens Elementor/WordPress markup into a small, safe set of tags:
// h2-h4, p, ul/li, a, strong, em. Everything else becomes plain text.
// inlineImages: blog posts show their photos in the body; city pages keep only the
// collected list (their Elementor markup mixes real photos with decorative layers).
function clean(root: Element, images: ContentPage["images"], inlineImages = false) {
  const blocks: { tag: string; html: string }[] = [];
  let buf = "";
  let tag = "p";
  const flush = () => {
    const h = buf.replace(/\s+/g, " ").trim();
    if (h.replace(/<[^>]+>/g, "").trim()) blocks.push({ tag, html: h });
    buf = "";
  };
  const walk = (n: Node, inline: boolean) => {
    if (n.nodeType === 3) {
      buf += esc(n.textContent ?? "");
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const name = el.tagName.toLowerCase();
    if (name === "img") {
      const src = el.getAttribute("data-src") ?? el.getAttribute("src") ?? "";
      if (src.startsWith("http")) {
        const alt = el.getAttribute("alt") ?? "";
        images.push({ src, alt });
        if (!inlineImages) return;
        flush();
        blocks.push({
          tag: "figure",
          html: `<img src="${attr(src)}" alt="${attr(alt)}" loading="lazy" />`,
        });
      }
      return;
    }
    if (SKIP.has(name)) return;
    if (!inline && BLOCK.has(name)) {
      flush();
      const own = /^h[1-6]$|^li$/.test(name);
      const prev = tag;
      if (own) tag = /^h[56]$/.test(name) ? "p" : name;
      const isInline = own;
      el.childNodes.forEach((c) => walk(c, isInline));
      flush();
      if (own) tag = prev;
      return;
    }
    if (name === "a") {
      const href = internal(el.getAttribute("href") ?? "");
      const inner = (() => {
        const save = buf;
        buf = "";
        el.childNodes.forEach((c) => walk(c, true));
        const r = buf;
        buf = save;
        return r;
      })();
      buf += href
        ? `<a href="${esc(href)}"${href.startsWith("http") ? ' rel="noopener" target="_blank"' : ""}>${inner}</a>`
        : inner;
      return;
    }
    const wrap =
      name === "strong" || name === "b" ? "strong" : name === "em" || name === "i" ? "em" : "";
    if (wrap) buf += `<${wrap}>`;
    el.childNodes.forEach((c) => walk(c, inline));
    if (wrap) buf += `</${wrap}>`;
  };
  walk(root, false);
  flush();
  return blocks;
}

function render(blocks: { tag: string; html: string }[]) {
  let out = "";
  let inList = false;
  for (const b of blocks) {
    if (b.tag === "h1") continue; // shown in the page hero
    if ((b.tag === "li") !== inList) {
      out += inList ? "</ul>" : "<ul>";
      inList = !inList;
    }
    out += `<${b.tag}>${b.html}</${b.tag}>`;
  }
  return out + (inList ? "</ul>" : "");
}

function faqFrom(ld: unknown[]): ContentPage["faq"] {
  const nodes = ld.flatMap((x) => {
    const o = x as { "@graph"?: unknown[] };
    return o["@graph"] ?? [x];
  }) as { "@type"?: string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[];
  const faq = nodes.find((n) => n["@type"] === "FAQPage");
  return (faq?.mainEntity ?? []).map((q) => ({ q: tidy(q.name), a: tidy(q.acceptedAnswer.text) }));
}

function extract(path: string, html: string): ContentPage {
  const doc = new JSDOM(html).window.document;
  const meta = (sel: string) => doc.querySelector(sel)?.getAttribute("content") ?? "";
  const ld = [...doc.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => {
    try {
      return [JSON.parse(s.textContent ?? "")];
    } catch {
      return [];
    }
  });
  const images: ContentPage["images"] = [];
  const article = doc.querySelector("article.article-body");
  const base = {
    title: tidy(doc.title),
    description: meta('meta[name="description"]'),
    ld: ld.map((x) => JSON.stringify(x)),
    faq: faqFrom(ld),
    images,
  };

  if (path === "/blog/") {
    return {
      ...base,
      kind: "blog",
      h1: tidy(doc.querySelector("h1")?.textContent ?? "Blog"),
      html: "",
    };
  }
  if (article) {
    const hero = doc.querySelector(".article-hero");
    const blocks = clean(article, images, true);
    return {
      ...base,
      kind: "post",
      h1: tidy(
        hero?.querySelector("h1")?.textContent ?? doc.querySelector("h1")?.textContent ?? "",
      ),
      eyebrow: tidy(hero?.querySelector(".article-category")?.textContent ?? "") || undefined,
      meta: tidy(hero?.querySelector(".article-meta")?.textContent ?? "") || undefined,
      html: render(blocks),
    };
  }

  const main = doc.querySelector('[data-elementor-type="wp-page"]');
  if (!main) throw new Error(`${path}: no page content found`);
  const all = clean(main, images);
  const kept: typeof all = [];
  let dropping = false;
  // everything above the h1 is the old site's header/nav
  for (const b of all.slice(all.findIndex((x) => x.tag === "h1") + 1)) {
    if (/^h[2-4]$/.test(b.tag)) dropping = DROP.test(b.html.replace(/<[^>]+>/g, ""));
    if (!dropping) kept.push(b);
  }
  return {
    ...base,
    kind: "city",
    // display name as the old site's "Locations We Serve" menu wrote it
    name: tidy(doc.querySelector(`a[href="${ORIGIN}${path}"]`)?.textContent ?? "") || undefined,
    h1: tidy(main.querySelector("h1")?.textContent ?? ""),
    html: render(kept),
  };
}

// The old pages were scraped with the retired rate card ($429/$499/$649 and a free 3-hour
// upgrade), and those prices are still what Google shows. Rewrite them to the live rates on
// every run, including a re-scrape, which would otherwise pull the old numbers straight back in.
// Only "$NNN" and JSON-LD "price":"NNN" forms are matched, so image filename hashes that happen
// to contain the same digits are left alone.
const RATES: Record<string, string> = { "429": "499", "499": "575", "649": "699" };
export function restate(json: string): string {
  return json
    .replace(/\$(429|499|649)\b/g, (_m, n: string) => "$" + RATES[n])
    .replace(
      /(\\"price\\":\\")(429|499|649)(\\")/g,
      (_m, a: string, n: string, b: string) => a + RATES[n] + b,
    )
    .replace(
      /Includes everything in Party Pro plus 1 FREE party upgrade — choose VR, Soccer Dart, or Basketball inflatable\./g,
      "Everything in Party Pro, with a full three hours of gaming — our longest public package.",
    )
    .replace(/Base package is 2 hours from \$499/g, "Base package is 90 minutes from $499");
}

async function main() {
  const urls = readFileSync("docs/seo/old-site-urls.txt", "utf8").split(/\r?\n/).filter(Boolean);
  const todo = urls.filter((p) => !replaced.has(p) && !redirectFor(p));
  const pages: Record<string, ContentPage> = {};
  for (const path of todo) {
    const res = await fetch(ORIGIN + path, {
      headers: { "user-agent": "GameZone content migration" },
    });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const page = extract(path, await res.text());
    if (page.kind !== "blog" && (!page.h1 || !page.html)) throw new Error(`${path}: empty content`);
    pages[path.replace(/\/+$/, "")] = page;
    console.log(
      `${page.kind.padEnd(4)} ${path}  ${page.html.length}b  faq=${page.faq.length}  img=${page.images.length}`,
    );
  }
  if (dry) return console.log(`dry run: ${Object.keys(pages).length} pages, nothing written`);
  writeFileSync(OUT, restate(JSON.stringify(pages, null, 1)) + "\n");
  console.log(`wrote ${Object.keys(pages).length} pages to ${OUT}`);
  const cities = Object.entries(pages)
    .filter(([, p]) => p.kind === "city")
    .map(([path, p]) => ({ slug: path.slice(1), name: p.name ?? path.slice(1) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  writeFileSync(CITIES_OUT, JSON.stringify(cities, null, 1) + "\n");
  console.log(`wrote ${cities.length} cities to ${CITIES_OUT}`);
}

// `--prices` rewrites the stale rates in the existing file without re-fetching the old site.
if (import.meta.main) {
  if (process.argv.includes("--prices")) {
    const before = readFileSync(OUT, "utf8");
    const after = restate(before);
    if (!dry && after !== before) writeFileSync(OUT, after);
    console.log(
      after === before
        ? "prices already current"
        : dry
          ? `dry run: ${OUT} would change`
          : `rewrote prices in ${OUT}`,
    );
  } else await main();
}
