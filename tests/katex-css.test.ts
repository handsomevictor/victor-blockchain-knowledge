import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { remarkPlugins, rehypePlugins } from "../src/lib/markdown.mjs";

// 构建时渲染公式用的 KaTeX 必须和站点加载的 katex.min.css 是同一版本，
// 否则类名对不上（例如 0.16 输出 .base / .sizing，0.19 的 CSS 只认 .katex-base / .katex-sizing），
// 上下标不缩小、行内公式在手机上被拆行。
const require = createRequire(import.meta.url);
const css = readFileSync(require.resolve("katex/dist/katex.min.css"), "utf8");

async function render(md: string) {
  const p = unified().use(remarkParse);
  for (const pl of remarkPlugins) p.use(...(Array.isArray(pl) ? pl : [pl]));
  p.use(remarkRehype);
  for (const pl of rehypePlugins) p.use(...(Array.isArray(pl) ? pl : [pl]));
  p.use(rehypeStringify);
  return String(await p.process(md));
}

describe("build-time KaTeX matches the loaded CSS", () => {
  it("every KaTeX layout class in the rendered HTML is styled by katex.min.css", async () => {
    const html = await render("$\\dfrac{y_2 - y_1}{x_2 - x_1} + \\sqrt{2} + 5.8 \\times 10^{76}$");
    const visual = html.replace(/<math[\s\S]*?<\/math>/g, "");
    const classes = new Set([...visual.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
    const layout = ["base", "katex-base", "strut", "katex-strut", "sizing", "katex-sizing"].filter((c) => classes.has(c));
    expect(layout.length).toBeGreaterThan(0);
    for (const c of layout) expect(new RegExp(`\\.${c}[{,\\s.:]`).test(css), `.${c} 没有样式`).toBe(true);
  });
});
