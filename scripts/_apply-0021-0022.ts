// One-off (Dec 16 2026): drizzle-kit migrate can't open Neon's WebSocket from this machine, so
// this applies 0021 + 0022 over the HTTP driver in one atomic batch, with drizzle's own
// bookkeeping rows (sha256 of the file, journal timestamp) so later `db:migrate` runs skip them.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
import journal from "../drizzle/meta/_journal.json";

const q = neon(process.env.DATABASE_URL_UNPOOLED!);
const tags = ["0021_coupon_rules_early_saving", "0022_enquiry_messages"];
const done = await q`select hash from drizzle.__drizzle_migrations`;
const stmts = [];
for (const tag of tags) {
  const sqlText = readFileSync(`drizzle/${tag}.sql`, "utf8");
  const hash = createHash("sha256").update(sqlText).digest("hex");
  if (done.some((d) => d.hash === hash)) {
    console.log("already applied:", tag);
    continue;
  }
  const when = journal.entries.find((e) => e.tag === tag)!.when;
  for (const s of sqlText
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean))
    stmts.push(q.query(s));
  stmts.push(
    q`insert into drizzle.__drizzle_migrations (hash, created_at) values (${hash}, ${when})`,
  );
  console.log("queued:", tag);
}
if (stmts.length) await q.transaction(stmts);
console.log("done");
