// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import svelte from "@astrojs/svelte";
import { remarkPlugins, rehypePlugins } from "./src/lib/markdown.mjs";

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
      lastUpdated: false,
      credits: false,
    }),
    svelte(),
  ],
});
