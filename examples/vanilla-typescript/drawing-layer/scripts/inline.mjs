/* ============================================================================
 * scripts/inline.mjs — fold dist/ into one self-contained HTML file
 *
 *   npm run build && npm run bundle
 *
 * Produces bundle/index.html: no external JavaScript, no external CSS, the
 * sample drawing already inside it. Drop that folder on any static host — or
 * on app.netlify.com/drop — and the demo is live. Nothing is fetched from
 * anywhere except the Canvas itself.
 * ========================================================================== */

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dist = "dist";
const assets = join(dist, "assets");
const files = readdirSync(assets);

const js = readFileSync(join(assets, files.find((f) => f.endsWith(".js"))), "utf8")
  // a literal closing tag inside the bundle would end the <script> early
  .replaceAll("</script>", "<\\/script>");
const css = readFileSync(join(assets, files.find((f) => f.endsWith(".css"))), "utf8");

let html = readFileSync(join(dist, "index.html"), "utf8")
  .replace(/\s*<script type="module" crossorigin src="[^"]+"><\/script>/,
    () => `\n<script type="module">\n${js}\n</script>`)
  .replace(/\s*<link rel="stylesheet" crossorigin href="[^"]+">/,
    () => `\n<style>\n${css}\n</style>`);

if (/(src|href)="\.\/assets/.test(html)) {
  console.error("inline: an asset reference survived — check the build output");
  process.exit(1);
}

mkdirSync("bundle", { recursive: true });
writeFileSync(join("bundle", "index.html"), html);
console.log(`bundle/index.html — ${(html.length / 1024).toFixed(0)} KB, no external assets`);
