// Usage: bun scripts/gri-scrape.ts   -> material/gri-inventory.json
// Reads Grand River Inflatables' public sitemap and product pages (client has permission to use
// their photos, prices and info, 2026-10-28). Read-only; rerun any time to refresh the snapshot.
import { writeFileSync } from "node:fs";

const SITE = "https://grandriverinflatables.com";
const OUT = "material/gri-inventory.json";

export type GriItem = {
  sourceUrl: string;
  category: string;
  name: string;
  /** EventOffice item id: the key a future live availability connection would use. */
  supplierProductId: string | null;
  image: string | null;
  description: string;
  specs: [string, string][];
  /** Price for 1..16 hours, as GRI quotes it. */
  hourPrices: number[];
  perDay: number | null;
  /** Each day after the first, for multi-day rentals. */
  extraDay: number | null;
  /** GRI's add-on choices (e.g. "Choose a Panel"); we show them, staff confirm them. */
  accessories: { name: string; required: boolean; options: number }[];
  /** "Limited" = they track units; "Unlimited" = supplies / made on demand. */
  stock: string | null;
};

const unescape = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;|&#8217;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

const text = (html: string) =>
  unescape(html.replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "))
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

const money = (s: string) => Number(s.replace(/[$,]/g, ""));

export function parseProduct(url: string, raw: string): GriItem | null {
  const html = raw.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "");
  const name = html.match(/io_product_title[^>]*>([^<]+)/)?.[1];
  if (!name) return null;
  const start = html.indexOf("io_product_title");
  const block = text(html.slice(start, start + 30_000));
  const price = (label: string) => {
    const m = block.match(new RegExp(`\\$([\\d,]+\\.\\d{2})\\n${label}\\n`));
    return m ? money(m[1]!) : null;
  };
  const hourPrices = Array.from({ length: 16 }, (_, i) =>
    price(i === 0 ? "per hour" : `for ${i + 1} hours`),
  );
  const descHtml = html.match(/class="io_product_desc"[^>]*>([\s\S]*?)(Good to Know|<\/section>)/);
  const full = descHtml ? text(descHtml[1]!) : "";
  // Everything from these labels on is GRI's own boilerplate (their delivery area, phone,
  // address, coupons, accessories), which must not show on our site.
  const description = full
    .split(
      /\n?(?:Circuits needed:|DELIVERY:|Required Accessories:|You might also be interested)/,
    )[0]!
    .trim();
  const spec = (label: string) => {
    const v = full.match(new RegExp(`${label}:\\n([^\\n]+)`))?.[1]?.trim();
    // A blank value is followed straight by the next label ("Space Needed:", "DELIVERY: ...").
    return v && !/^[A-Z][A-Za-z' ]*:/.test(v) ? v : null;
  };
  const specs = (
    [
      ["Size", spec("Item Dimensions")],
      ["Space needed", spec("Space Needed")],
      ["Power circuits", spec("Circuits needed")],
    ] as const
  ).filter((s): s is [string, string] => !!s[1]);
  const id = block.split("\n")[2]?.match(/^[\d:]+$/)?.[0] ?? null;
  // Accessory <li>s are keyed io_acc_<parent>_<self>; the top level hangs off the product id.
  const acc = [
    ...html.matchAll(
      /id="io_acc_(\d+)_(\d+)"[\s\S]*?io_acc_li_name[^>]*>([^<]*)<[\s\S]*?item_required[^>]*>(\d)/g,
    ),
  ].map((m) => ({
    parent: m[1]!,
    self: m[2]!,
    name: unescape(m[3]!).trim(),
    required: m[4] === "1",
  }));
  const own = id?.split(":").at(-1);
  const accessories = acc
    .filter((a) => a.parent === own && a.name)
    .map((a) => ({
      name: a.name,
      required: a.required,
      options: acc.filter((o) => o.parent === a.self).length,
    }));
  return {
    sourceUrl: url,
    category: url.split("/")[4]!,
    name: unescape(name).trim(),
    supplierProductId: id,
    // The page's main photo; ~quarter of pages have no og:image.
    image:
      html.match(/id="single_image" href="([^"]+)/)?.[1] ??
      html.match(/og:image" content="([^"]+)/)?.[1] ??
      null,
    description: description.slice(0, 5000),
    specs,
    hourPrices: hourPrices.every((p) => p !== null) ? (hourPrices as number[]) : [],
    perDay: price("per day"),
    extraDay: price("per additional day"),
    accessories,
    stock: block.match(/\n(Limited|Unlimited)\n/)?.[1] ?? null,
  };
}

async function get(url: string) {
  const r = await fetch(url, { headers: { "user-agent": "GameZoneEvents catalogue sync" } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}

if (import.meta.main) {
  const locs = async (u: string) => [...(await get(u)).matchAll(/<loc>([^<]+)/g)].map((m) => m[1]!);
  const pages = (await Promise.all((await locs(`${SITE}/sitemap_index.xml`)).map(locs))).flat();
  // /rentals/<category>/<item>/ only; category pages have one segment less.
  const products = pages.filter((u) => new URL(u).pathname.split("/").filter(Boolean).length === 3);
  const items: GriItem[] = [];
  const failed: string[] = [];
  // ponytail: 4 at a time keeps it polite; no retry, rerun the script if some fail.
  for (let i = 0; i < products.length; i += 4) {
    await Promise.all(
      products.slice(i, i + 4).map(async (u) => {
        try {
          const p = parseProduct(u, await get(u));
          if (p) items.push(p);
          else failed.push(`${u} (no product title)`);
        } catch (e) {
          failed.push(`${u} (${(e as Error).message})`);
        }
      }),
    );
  }
  items.sort((a, b) => a.sourceUrl.localeCompare(b.sourceUrl));
  writeFileSync(OUT, JSON.stringify(items, null, 2));
  console.log(`${items.length} products from ${products.length} pages -> ${OUT}`);
  console.log(`No price ladder: ${items.filter((i) => !i.hourPrices.length).length}`);
  if (failed.length) console.log(`Failed:\n  ${failed.join("\n  ")}`);
}
