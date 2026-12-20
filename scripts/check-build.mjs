// Post-build gate: every internal URL carries the GitHub Pages base path, and no KaTeX error survived.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const BASE = "/victor-blockchain-knowledge/";
const OK = [BASE, "http://", "https://", "#", "data:", "mailto:"];
const dist = new URL("../dist/", import.meta.url).pathname;

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (p.endsWith(".html")) yield p;
  }
}

const problems = [];
let count = 0;
for (const file of htmlFiles(dist)) {
  count++;
  const html = readFileSync(file, "utf8");
  if (html.includes('class="katex-error"')) problems.push(`${file}: contains katex-error`);
  for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const url = m[1];
    if (url === "" || OK.some((p) => url.startsWith(p))) continue;
    if (!url.startsWith("/")) continue; // relative URLs resolve under the page, which is under BASE
    problems.push(`${file}: root-relative URL without base: ${url}`);
  }
}
if (problems.length) {
  console.error(`check-build: ${problems.length} problem(s)\n` + problems.join("\n"));
  process.exit(1);
}
console.log(`check-build: ${count} HTML files OK`);
