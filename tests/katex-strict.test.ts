import { describe, it, expect } from "vitest";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { remarkPlugins, rehypePlugins } from "../src/lib/markdown.mjs";

async function render(md: string) {
  const p = unified().use(remarkParse);
  for (const pl of remarkPlugins) p.use(...(Array.isArray(pl) ? pl : [pl]));
  p.use(remarkRehype);
  for (const pl of rehypePlugins) p.use(...(Array.isArray(pl) ? pl : [pl]));
  p.use(rehypeStringify);
  return String(await p.process(md));
}

describe("KaTeX at build time", () => {
  it("renders valid math to KaTeX HTML", async () => {
    const html = await render("$a \\equiv b \\pmod{n}$");
    expect(html).toContain('class="katex"');
  });
  it("fails the build on invalid math instead of showing red text", async () => {
    await expect(render("$\\frac{1}{$")).rejects.toThrow();
  });
});
