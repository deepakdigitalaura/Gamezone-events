// Regenerates src/styles/gamezone.css from Ismail's v2.8.1 site.css, scoped to body.gz
// so it cannot leak into /admin and /vendor. Run: node scripts/scope-ismail-css.mjs <path-to-site.css>
import fs from "node:fs";
import postcss from "postcss";

const src = process.argv[2];
const css = fs.readFileSync(src, "utf8");
const root = postcss.parse(css);
const scope = (sel) => {
  sel = sel.trim();
  if (sel === ":root" || sel === "body") return "body.gz";
  if (sel === "html") return "html:has(body.gz)";
  if (sel.startsWith("body.") || sel.startsWith("body ") || sel.startsWith("body:") || sel.startsWith("body["))
    return "body.gz" + sel.slice(4);
  if (sel.startsWith("html")) return "html:has(body.gz)" + sel.slice(4);
  if (sel.startsWith(":root")) return "body.gz" + sel.slice(5);
  return "body.gz " + sel;
};
root.walkRules((rule) => {
  if (rule.parent.type === "atrule" && /keyframes/i.test(rule.parent.name)) return;
  rule.selectors = rule.selectors.map(scope);
});
const header = "/* GameZone approved design: Ismail's v2.8.1 site.css (gamezoneevents.onrender.com), verbatim,\n   scoped to body.gz by scripts/scope-ismail-css.mjs. Don't hand-edit the copied part; put overrides at the end. */\n";
fs.writeFileSync("src/styles/gamezone.css", header + root.toString().replaceAll("url(/img/", "url(/iz/"));
console.log("ok", root.nodes.length, "top-level nodes");

// Our Tailwind @utility btn / field (src/styles.css, used by /admin) share class names with his
// design and leak radius/border/padding into it. These zero-specificity resets only cover what his
// CSS leaves unset, and win because his file is unlayered while Tailwind utilities are layered.
fs.appendFileSync(
  "src/styles/gamezone.css",
  `
/* ---- resets for our Tailwind utilities that share his class names (added by the script) ---- */
/* his layout sets <meta name=color-scheme content=dark>: native checkboxes/date pickers render dark */
:where(body.gz){color-scheme:dark}
:where(body.gz) :where(.btn){border-radius:0}
:where(body.gz) :where(.btn:hover){transform:none}
:where(body.gz) :where(.field){width:auto;border:0;border-radius:0;background:none;padding:0;color:inherit;font-size:inherit}
/* his glass-panel rule (position:relative) comes after .bk-summary's sticky/fixed and cancels it */
body.gz .bk-summary{position:sticky}
/* his header lists backdrop-filter before -webkit-; the minifier keeps only the prefixed one and Chrome ignores it */
body.gz .site-head{-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
@media (max-width:980px){body.gz .bk-summary{position:fixed}}
/* our form-row wrapper (.gzfield) = his .field wrapper */
body.gz .gzfield{display:flex;flex-direction:column;gap:6px;min-width:0;font-weight:700;font-size:.92rem}
body.gz .formgrid .gzfield.full{grid-column:1/-1}
/* our date picker / Radix select triggers are <button class=field>: give them his input look */
body.gz button.field{display:flex;flex-direction:row;justify-content:flex-start;align-items:center;gap:8px;width:100%;min-height:48px;background:#0b0e18;border:1.5px solid var(--line2);border-radius:6px;padding:11px 14px;color:var(--text);font-weight:inherit;font-size:inherit;text-align:left;transition:border-color .15s}
body.gz button.field>svg:last-child:not(:first-child){margin-left:auto}
body.gz button.field:hover{border-color:rgba(255,255,255,.3)}
body.gz button.field:focus-visible{outline:0;border-color:var(--cyan);box-shadow:0 0 0 3px rgba(27,120,251,.25)}
/* his sticky header is z-index 60; Radix popovers/selects (inline z-index 50) must open above it */
body.gz [data-radix-popper-content-wrapper]{z-index:70!important}
`,
);
