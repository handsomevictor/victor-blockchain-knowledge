// Post-build checks on dist/: every internal URL carries the base path and resolves to a real file; no KaTeX error survived.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, dirname } from "node:path";

export const BASE = "/victor-blockchain-knowledge/";
const ORIGIN = "http://site.invalid";
const ATTRS = /\s(?:href|src|component-url|renderer-url)="([^"]*)"/g;

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (p.endsWith(".html")) yield p;
  }
}

function targetExists(dist, pathname) {
  const rel = decodeURIComponent(pathname.slice(BASE.length));
  const p = join(dist, rel);
  if (rel === "" || rel.endsWith("/")) return existsSync(join(p, "index.html"));
  return (existsSync(p) && statSync(p).isFile()) || existsSync(join(p, "index.html"));
}

/** Returns a list of human-readable problems; empty means the build is clean. */
export function checkDist(dist) {
  const problems = [];
  for (const file of htmlFiles(dist)) {
    const html = readFileSync(file, "utf8");
    const where = relative(dist, file);
    if (html.includes('class="katex-error"')) problems.push(`${where}: contains katex-error`);
    for (const h of html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/g)) {
      if (h[1].includes('class="katex')) problems.push(`${where}: math in heading (use Unicode such as 2¹²⁸ instead): ${h[0].slice(0, 80)}`);
    }
    const relDir = relative(dist, dirname(file));
    const pageUrl = `${ORIGIN}${BASE}${relDir ? relDir + "/" : ""}`;
    for (const m of html.matchAll(ATTRS)) {
      const raw = m[1];
      if (raw === "" || raw.startsWith("#") || /^(?:[a-z]+:)?\/\//i.test(raw) || /^(?:data|mailto|javascript):/i.test(raw)) continue;
      if (raw.startsWith("/") && !raw.startsWith(BASE)) {
        problems.push(`${where}: root-relative URL without base: ${raw}`);
        continue;
      }
      const url = new URL(raw, pageUrl);
      if (!url.pathname.startsWith(BASE)) {
        problems.push(`${where}: link escapes the base path: ${raw}`);
        continue;
      }
      if (!targetExists(dist, url.pathname)) problems.push(`${where}: dead link: ${raw}`);
    }
  }
  return problems;
}
