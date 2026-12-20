// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import svelte from "@astrojs/svelte";
import { remarkPlugins, rehypePlugins } from "./src/lib/markdown.mjs";
import { chapters, parts, chapterPath } from "./src/data/chapters.ts";

// 侧栏由章节登记表生成：每部分一组，每章一个可折叠小组（章内小节自动收录）。
const sidebar = parts.map((p) =>
  p.id === "qa"
    ? { label: p.title, items: [{ autogenerate: { directory: "qa" } }] }
    : {
        label: p.title,
        items: chapters
          .filter((c) => c.part === p.id)
          .map((c) => ({
            label: `${String(c.height).padStart(2, "0")}　${c.title}`,
            collapsed: true,
            items: [{ autogenerate: { directory: chapterPath(c) } }],
          })),
      },
);

export default defineConfig({
  site: "https://handsomevictor.github.io",
  base: "/victor-blockchain-knowledge",
  trailingSlash: "always",
  markdown: { remarkPlugins, rehypePlugins },
  integrations: [
    starlight({
      title: "区块链知识库",
      description: "从密码学与比特币讲到以太坊、Solana、Hyperliquid 与 DeFi：一本可以动手的区块链教科书。",
      defaultLocale: "root",
      locales: { root: { label: "简体中文", lang: "zh-CN" } },
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/handsomevictor/victor-blockchain-knowledge" }],
      customCss: [
        "katex/dist/katex.min.css",
        "lxgw-wenkai-screen-webfont/lxgwwenkaigbscreen.css",
        "./src/styles/theme.css",
        "./src/styles/content.css",
      ],
      sidebar,
      lastUpdated: false,
      credits: false,
    }),
    svelte(),
  ],
});
