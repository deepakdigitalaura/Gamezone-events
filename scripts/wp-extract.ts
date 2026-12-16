/**
 * Stage 1 of the WordPress -> Neon migration: read a mysqldump of the old
 * gamezoneevents.ca database and write a JSON snapshot of the tables that hold
 * customers, orders, bookings and leads. Read-only: no DB connection, nothing
 * touched on the live site.
 *
 * Mirrors scripts/gri-scrape.ts -> gri-import.ts: this script only snapshots,
 * scripts/wp-import.ts does the mapping and the writes.
 *
 *   bun scripts/wp-extract.ts [path/to/dump.sql]   # default material/wp-dump.sql
 *   bun scripts/wp-extract.ts --selftest           # parser check, no dump needed
 *
 * Bookings are run by a custom plugin (GTB), so the table and meta-key names
 * are unknown until a real dump is read. The discovery report it prints is what
 * the field mapping in wp-import.ts gets written against -- don't guess them.
 */
import { createReadStream, existsSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

/** Split one mysqldump VALUES payload into rows of raw values. */
export function parseValues(payload: string): (string | null)[][] {
  const rows: (string | null)[][] = [];
  let row: (string | null)[] = [];
  let cur = "";
  let inRow = false;
  let quoted = false;

  for (let i = 0; i < payload.length; i++) {
    const c = payload[i];
    if (quoted) {
      if (c === "\\") {
        // mysqldump escapes with backslashes; keep the escaped char verbatim.
        const next = payload[++i];
        cur += next === "n" ? "\n" : next === "r" ? "\r" : next === "t" ? "\t" : next;
      } else if (c === "'") {
        if (payload[i + 1] === "'")
          cur += (i++, "'"); // '' is a literal quote
        else quoted = false;
      } else cur += c;
      continue;
    }
    if (!inRow) {
      if (c === "(") {
        inRow = true;
        row = [];
        cur = "";
      }
      continue;
    }
    if (c === "'") {
      quoted = true;
      cur += "";
    } else if (c === "," || c === ")") {
      const raw = cur.trim();
      row.push(raw === "NULL" && !cur.startsWith("'") ? null : stripQuotes(cur));
      cur = "";
      if (c === ")") {
        rows.push(row);
        inRow = false;
      }
    } else cur += c;
  }
  return rows;
}

function stripQuotes(v: string) {
  const t = v.trim();
  return t.startsWith("'") ? t.slice(1) : t;
}

/** Tables worth snapshotting, matched on suffix so any table prefix works. */
const WANTED =
  /(users|usermeta|posts|postmeta|woocommerce_order_items|woocommerce_order_itemmeta|wc_orders|wc_orders_meta|wc_order_addresses|wc_order_operational_data|wc_customer_lookup|comments|commentmeta)$/i;
const PLUGIN = /gtb|booking|lead|surcharge|slot/i;
/** postmeta is the biggest table in any WP dump; keep only order-shaped keys. */
const META_KEYS =
  /^_?(billing|shipping|order|payment|customer|cart|coupon|transaction|gtb|gaming)/i;

function wanted(table: string) {
  return PLUGIN.test(table) || WANTED.test(table);
}

async function main() {
  if (process.argv.includes("--selftest")) return selftest();

  const dump = process.argv[2] ?? "material/wp-dump.sql";
  if (!existsSync(dump)) {
    console.error(
      `No dump at ${dump}.\n` +
        `Export the WordPress database (cPanel -> phpMyAdmin -> Export -> SQL, or a hosting backup)\n` +
        `and save it there, then rerun. Nothing can be mapped until a real dump is read.`,
    );
    process.exit(1);
  }

  const columns = new Map<string, string[]>(); // from CREATE TABLE, since mysqldump INSERTs often omit column lists
  const tables = new Map<string, Record<string, string | null>[]>();
  const counts = new Map<string, number>();
  const metaKeys = new Map<string, number>();

  let creating: string | null = null;
  let buf = "";

  const rl = createInterface({
    input: createReadStream(dump, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    // CREATE TABLE block: remember column order.
    if (creating) {
      const col = line.match(/^\s*`([^`]+)`\s/);
      if (col) columns.get(creating)!.push(col[1]);
      if (/^\)/.test(line)) creating = null;
      continue;
    }
    const create = line.match(/^CREATE TABLE `([^`]+)`/i);
    if (create) {
      creating = create[1];
      columns.set(creating, []);
      continue;
    }

    buf = buf ? buf + "\n" + line : line;
    if (!/^INSERT INTO/i.test(buf)) {
      buf = "";
      continue;
    }
    if (!buf.trimEnd().endsWith(";")) continue; // statement spans lines
    const stmt = buf;
    buf = "";

    const head = stmt.match(/^INSERT INTO `([^`]+)`\s*(\(([^)]*)\))?\s*VALUES/i);
    if (!head) continue;
    const table = head[1];
    const cols = head[3]
      ? head[3].split(",").map((c) => c.trim().replace(/`/g, ""))
      : (columns.get(table) ?? []);

    const rows = parseValues(stmt.slice(stmt.toUpperCase().indexOf("VALUES") + 6));
    counts.set(table, (counts.get(table) ?? 0) + rows.length);
    if (!wanted(table)) continue;

    const isMeta = /meta$/i.test(table);
    const out = tables.get(table) ?? [];
    for (const row of rows) {
      const rec: Record<string, string | null> = {};
      row.forEach((v, i) => (rec[cols[i] ?? `col${i}`] = v));
      if (isMeta) {
        const key = rec.meta_key ?? "";
        metaKeys.set(`${table}.${key}`, (metaKeys.get(`${table}.${key}`) ?? 0) + 1);
        // The key filter exists only to keep post/usermeta from dwarfing the snapshot;
        // order itemmeta is small and its _line_total/_qty rows are the money, so keep all of it.
        if (/(postmeta|usermeta)$/i.test(table) && !META_KEYS.test(key)) continue;
      }
      out.push(rec);
    }
    tables.set(table, out);
  }

  // Discovery report: what the dump actually contains.
  console.log("\nTables in the dump (rows):");
  for (const [t, n] of [...counts].sort((a, b) => b[1] - a[1]))
    console.log(`  ${wanted(t) ? "*" : " "} ${t.padEnd(44)} ${n}`);
  console.log("\n  * = snapshotted. Plugin-looking tables:");
  for (const t of [...counts.keys()].filter((t) => PLUGIN.test(t))) console.log(`    ${t}`);

  console.log("\nMeta keys seen (all of them, so the mapping isn't guessed):");
  for (const [k, n] of [...metaKeys].sort((a, b) => b[1] - a[1]))
    console.log(`  ${k.padEnd(60)} ${n}`);

  const snapshot = Object.fromEntries(tables);
  writeFileSync("material/wp-export.json", JSON.stringify(snapshot, null, 2));
  const kept = [...tables].map(([t, r]) => `${t}=${r.length}`).join(" ");
  console.log(`\nWrote material/wp-export.json  (${kept})`);
  console.log("Next: scripts/wp-import.ts maps this into Neon (dry run by default).");
}

function selftest() {
  const rows = parseValues(
    "(1,'Ann O''Hara','a@b.ca',NULL,'1.5h, VR','line1\nline2'),(2,'Bob',NULL,'',',','x')",
  );
  const expected = [
    ["1", "Ann O'Hara", "a@b.ca", null, "1.5h, VR", "line1\nline2"],
    ["2", "Bob", null, "", ",", "x"],
  ];
  console.assert(rows.length === 2, "two rows", rows.length);
  console.assert(JSON.stringify(rows) === JSON.stringify(expected), "values", JSON.stringify(rows));
  if (JSON.stringify(rows) !== JSON.stringify(expected)) {
    console.error("got     ", JSON.stringify(rows));
    console.error("expected", JSON.stringify(expected));
    process.exit(1);
  }
  console.log("parseValues ok: quotes, doubled quotes, NULL vs '', commas inside strings, escapes");
}

await main();
