// 生成 docs/contents.md：全书目录 + 每个交互组件在哪一页、代码和测试在哪。
// 用法：npm run gen-contents   （新增或改名页面、组件之后运行一次）
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { parts, chapters, chapterPath } from "../src/data/chapters.ts";

const root = new URL("../", import.meta.url).pathname;
const site = "https://handsomevictor.github.io/victor-blockchain-knowledge/";
const docs = `${root}src/content/docs/`;
const cell = (s) => s.replace(/\|/g, "\\|");
const used = new Map(); // 组件目录名 → [{ title, url }]

function page(dir, file) {
  const src = readFileSync(`${docs}${dir}/${file}`, "utf8");
  const title = src.match(/^title:\s*"?(.+?)"?\s*$/m)[1].replace(/\\"/g, '"').replace(/　/g, " ");
  const slug = file.replace(/\.mdx$/, "");
  const url = `${site}${dir}/${slug === "index" ? "" : `${slug}/`}`;
  const widgets = [...new Set([...src.matchAll(/widgets\/([\w-]+)\/\w+\.(?:svelte|astro)/g)].map((m) => m[1]))];
  for (const w of widgets) used.set(w, [...(used.get(w) ?? []), { title, url }]);
  return { title, url };
}
const pages = (dir) => readdirSync(`${docs}${dir}`).filter((f) => f.endsWith(".mdx") && f !== "index.mdx").sort().map((f) => page(dir, f));

const out = ["# 全书目录与组件清单", "", "> 本文件由 `npm run gen-contents` 生成，不要手工修改。", ""];
let sections = 0;
for (const part of parts) {
  out.push(`## ${part.title.replace(/　/g, " ")}`, "", part.blurb, "");
  if (part.id === "qa") {
    for (const p of pages("qa")) out.push(`- [${p.title}](${p.url})`);
    out.push("");
    continue;
  }
  for (const ch of chapters.filter((c) => c.part === part.id)) {
    const dir = chapterPath(ch);
    page(dir, "index.mdx"); // 概览页里也可能用到组件
    const list = pages(dir);
    sections += list.length;
    out.push(`### [第 ${ch.height} 章 ${ch.title}](${site}${dir}/)`, "", `核心问题：${ch.question}`, "", ...list.map((p) => `- [${p.title}](${p.url})`), "");
  }
}
const names = readdirSync(`${root}src/widgets`, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
out.push("## 交互组件", "", `共 ${names.length} 个。代码在 \`src/widgets/<名字>/\`，测试在 \`tests/<名字>.test.ts\`。`, "", "| 组件 | 用在哪一页 | 同名测试 |", "|---|---|---|");
for (const n of names) {
  const where = (used.get(n) ?? []).map((p) => `[${cell(p.title)}](${p.url})`).join("<br>") || "没有页面使用";
  out.push(`| \`${n}\` | ${where} | ${existsSync(`${root}tests/${n}.test.ts`) ? "有" : "无"} |`);
}
writeFileSync(`${root}docs/contents.md`, out.join("\n") + "\n");
console.log(`docs/contents.md：${chapters.length} 章、${sections} 节、${names.length} 个组件`);
