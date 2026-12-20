// Markdown plugins shared by astro.config.mjs and the tests.
// KaTeX renders at build time; any invalid formula must fail the build.
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

export const katexOptions = { throwOnError: true, strict: "error", output: "htmlAndMathml" };

/** rehype-katex swallows parse errors and emits a red `.katex-error` span; turn that into a hard failure. */
export function rehypeFailOnKatexError() {
  return (tree, file) => {
    const bad = [];
    (function walk(node) {
      const cls = node.properties && node.properties.className;
      if (Array.isArray(cls) && cls.includes("katex-error")) bad.push(node.properties.title || "KaTeX error");
      if (node.children) node.children.forEach(walk);
    })(tree);
    if (bad.length) throw new Error(`Invalid math in ${file.path || "document"}:\n  ${bad.join("\n  ")}`);
  };
}

export const remarkPlugins = [remarkMath];
export const rehypePlugins = [[rehypeKatex, katexOptions], rehypeFailOnKatexError];
