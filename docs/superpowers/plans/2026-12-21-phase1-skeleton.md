# Phase 1：站点骨架与部署 Implementation Plan

> **历史文件。** 第一阶段的实现计划，已完成。现状见 [architecture.md](../../architecture.md)。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 搭好可部署的完整站点骨架——视觉系统、四部分 30 章 + Q&A 的导航与占位页、区块头/内容盒子组件、一页真实示范内容（第 2 章第 1 节：模运算 + 钟表交互），并通过 GitHub Actions 发布到 Pages。

**Architecture:** Astro + Starlight 生成纯静态 HTML；章节元数据集中在 `src/data/chapters.ts`，侧栏与占位页由它驱动；交互组件为 Svelte island，只在用到的页面加载；KaTeX 在构建时渲染。

**Tech Stack:** Node 22, Astro 7.5, @astrojs/starlight 0.43, @astrojs/svelte 9, remark-math + rehype-katex, lxgw-wenkai-screen-webfont, Vitest。

**Spec:** `docs/superpowers/specs/2026-12-21-blockchain-knowledge-site-design.md`

## Global Constraints

- 站点 URL `https://handsomevictor.github.io/victor-blockchain-knowledge/`；`site: "https://handsomevictor.github.io"`，`base: "/victor-blockchain-knowledge"`。
- 中文为主，术语保留英文；`lang: zh-CN`。
- 颜色（浅）纸 `#F5F7F8` 墨 `#1D2733` 次 `#5B6878` 区块青 `#0E7C74` 定义紫 `#5B4FC4` 警示琥珀 `#B26B00`；（深）底 `#161C24` 字 `#E4E8EE` 强调 `#4DB6AC` 定义 `#9C92F0` 警示 `#E3A64A`。WCAG AA。
- 标题字体 LXGW WenKai Screen；正文系统无衬线 17px 行高 ≈1.85；哈希/地址等真实数据用等宽。正文行宽约 38–42 汉字。
- 禁止：滚动淡入动画、全大写小标签、渐变装饰、同质卡片墙、奶油底+赤陶色、纯黑底+荧光绿。尊重 `prefers-reduced-motion`。
- 仓库内不得出现任何私钥/助记词/xprv/种子（含测试向量与平凡值）。
- 每个任务完成即 `git commit` + `git push origin main`。
- 构建中 KaTeX 错误必须使构建失败。

## Review Focus

1. 子路径部署：所有内部链接、字体、组件资源在 `/victor-blockchain-knowledge/` 下可用（本地 `npm run preview` 同样带 base）——Task 1 用构建产物链接检查覆盖。
2. 深色模式下内容盒子、区块头、交互组件的文字对比度——Task 2 截图检查覆盖。
3. 手机宽度（390px）下侧栏折叠、交互组件不溢出——Task 4 截图检查覆盖。
4. 公式写错时构建必须失败而不是静默显示红字——Task 1 的 KaTeX 失败测试覆盖。
5. 钟表组件对非法输入（模数 < 2、非整数、超大）给出明确提示而不是崩溃——Task 4 单元测试覆盖。

---

### Task 1: 脚手架、数学渲染、构建守门

**Files:**
- Create: `package.json`, `astro.config.mjs`, `tsconfig.json`, `.gitignore`, `src/content.config.ts`, `src/content/docs/index.mdx`, `scripts/check-build.mjs`, `tests/katex-strict.test.ts`

**Interfaces:**
- Produces: `npm run build`（astro build 后运行 `scripts/check-build.mjs`）、`npm test`（vitest）、`npm run dev`。

- [ ] **Step 1:** 安装依赖：astro、@astrojs/starlight、@astrojs/svelte、svelte、remark-math、rehype-katex、katex、lxgw-wenkai-screen-webfont、vitest。
- [ ] **Step 2:** `astro.config.mjs`：site/base 如 Global Constraints；Starlight `title: "区块链知识库"`、`defaultLocale: root`（`lang: zh-CN`）；markdown `remarkPlugins: [remarkMath]`、`rehypePlugins: [[rehypeKatex, { throwOnError: true, strict: "error" }]]`；head 引入 `katex/dist/katex.min.css`。
- [ ] **Step 3:** 写失败测试 `tests/katex-strict.test.ts`：用与配置相同的 rehype-katex 选项处理 `$\frac{1}{$`，断言抛错；处理 `$a \equiv b \pmod{n}$`，断言输出含 `class="katex"`。
- [ ] **Step 4:** `scripts/check-build.mjs`：遍历 `dist/**/*.html`，断言每个 `href`/`src` 以 `/victor-blockchain-knowledge/`、`http`、`#`、`data:` 或 `mailto:` 开头（无漏 base 的根路径），且不存在 `class="katex-error"`；失败时列出文件与链接并退出码 1。
- [ ] **Step 5:** 运行 `npm test` 与 `npm run build`，期望均通过。
- [ ] **Step 6:** Commit + push。

### Task 2: 视觉系统

**Files:**
- Create: `src/styles/theme.css`, `src/styles/content.css`
- Modify: `astro.config.mjs`（`customCss`）

- [ ] **Step 1:** `theme.css`：把 Global Constraints 的颜色映射到 Starlight 变量（`--sl-color-*`，浅/深两套，`:root[data-theme="light"]` 与 `:root`），设置 `--sl-font`（正文系统栈）、标题字体 LXGW WenKai Screen（经 `lxgw-wenkai-screen-webfont/style.css` 引入）、`--sl-content-width` ≈ 44rem、正文字号 17px 与行高。
- [ ] **Step 2:** `content.css`：内容盒子（.box.definition/intuition/math/pitfall/summary/asof）、区块头、交互组件外框（.widget）的样式；只有用户触发的过渡；`@media (prefers-reduced-motion: reduce)` 取消过渡。
- [ ] **Step 3:** `npm run build` 通过；`npm run preview` 后用 Chrome 截图首页浅色/深色，自查对比度与"不像模板"。
- [ ] **Step 4:** Commit + push。

### Task 3: 章节数据、侧栏、区块头、内容组件、全部占位页

**Files:**
- Create: `src/data/chapters.ts`, `src/lib/blockhash.ts`, `src/components/BlockHeader.astro`, `src/components/Box.astro`, `src/components/Reveal.astro`, `scripts/gen-stubs.mjs`, `src/content/docs/<part>/<chapter>/index.mdx`（30 章 + `qa/index.mdx` + 9 个种子问题占位）, `tests/blockhash.test.ts`, `tests/chapters.test.ts`

**Interfaces:**
- Produces:
  - `type Chapter = { height: number; slug: string; part: "foundations"|"chains"|"protocols"; title: string; question: string }`；`export const chapters: Chapter[]`（30 项，height 1–30，标题与核心问题取自 spec §7）；`export const parts`（三部分 + Q&A 的标题与 slug）。
  - `blockHash(height: number): Promise<{ prev: string; hash: string }>`：`hash(h) = SHA-256(prev(h) + "|" + h + "|" + title + "|" + question)` 的十六进制；`prev(1) = "0".repeat(64)`；`prev(h) = hash(h-1)`。
  - `<BlockHeader height={n} />`：显示区块高度、prev_hash 与 hash（等宽，截断显示前 16 位 + 后 4 位，完整值在 title 属性）、本章核心问题。
  - `<Box kind="definition|intuition|math|pitfall|summary|asof" title?>`；`math` 默认折叠（`<details>`）；`asof` 需 `date` 与 `source` 属性。
  - `<Reveal label="看答案">`：`<details>` 分步展开。

- [ ] **Step 1:** 写失败测试 `tests/blockhash.test.ts`：`prev(1)` 为 64 个 0；`(await blockHash(2)).prev === (await blockHash(1)).hash`；hash 为 64 位小写十六进制；改动第 1 章标题会改变第 30 章 hash。
- [ ] **Step 2:** 写失败测试 `tests/chapters.test.ts`：共 30 章，height 连续 1–30、slug 唯一；part 分布：1–9 foundations、10–17 chains、18–30 protocols。
- [ ] **Step 3:** 实现 `chapters.ts`、`blockhash.ts`（Node `crypto.subtle` / `node:crypto`）；运行测试通过。
- [ ] **Step 4:** 实现三个组件；`gen-stubs.mjs` 依据 `chapters.ts` 生成每章 `index.mdx`（frontmatter title、`<BlockHeader>`、"本章要回答"、"写作中"提示），已存在的文件不覆盖；Q&A 种子问题 9 个占位页（标题取 spec §7 Part IV）。
- [ ] **Step 5:** Starlight `sidebar`：四组（Part I/II/III/Q&A），每组 `autogenerate` 对应目录；首页 `index.mdx` 用 splash 模板：一句话说明、四部分入口、"从第 1 章开始"按钮。
- [ ] **Step 6:** `npm test && npm run build` 通过。Commit + push。

### Task 4: 示范内容——第 2 章第 1 节"模运算"+ 钟表交互

**Files:**
- Create: `src/widgets/modclock/mod.ts`, `src/widgets/modclock/ModClock.svelte`, `src/components/Widget.astro`, `src/content/docs/foundations/02-math-toolbox/01-modular-arithmetic.mdx`, `tests/modclock.test.ts`

**Interfaces:**
- Produces:
  - `mod(a: bigint, n: bigint): bigint`（结果总在 `[0, n)`，含负数）；`validateModulus(input: string): { ok: true; n: bigint } | { ok: false; reason: string }`（拒绝空、非整数、`< 2`、`> 10000` 并给出中文原因）。
  - `<Widget title desc>` 外框（标题、说明、插槽）。
  - `<ModClock client:visible initialN={12} />`：SVG 钟面 n 个刻度；输入 a、b，选 +/×，动画（可被 reduced-motion 取消）走出结果；显示 $a \bmod n$ 等式。

- [ ] **Step 1:** 写失败测试：`mod(-3n, 12n) === 9n`；`mod(27n, 12n) === 3n`；`validateModulus("1")` → ok false 且 reason 含"至少为 2"；`validateModulus("abc")`、`validateModulus("2.5")`、`validateModulus("100001")` → ok false；`validateModulus("12")` → `{ ok: true, n: 12n }`。
- [ ] **Step 2:** 实现 `mod.ts`，测试通过。
- [ ] **Step 3:** 实现 `Widget.astro` 与 `ModClock.svelte`；非法输入在组件内显示 reason，不抛错。
- [ ] **Step 4:** 写正文（大一标准、从零讲）：钟表直觉 → 带余除法 $a = qn + r,\ 0 \le r < n$ → 同余定义 $a \equiv b \pmod n \iff n \mid (a-b)$ → 加法/乘法与模运算可交换（给出证明，放 `math` 盒）→ 为什么区块链关心（预告：有限域、椭圆曲线都建立在它上面）→ 自测 3 题（Reveal）→ 一句话总结。
- [ ] **Step 5:** `npm test && npm run build`；Chrome 截图桌面 1280px 与手机 390px、浅/深色，自查。Commit + push。

### Task 5: GitHub Pages 部署

**Files:**
- Create: `.github/workflows/deploy.yml`, `README.md`

- [ ] **Step 1:** workflow：push 到 main 触发；`actions/checkout` → `withastro/action`（Node 22，运行 `npm test` 后 build）→ `actions/deploy-pages`；`permissions: pages: write, id-token: write, contents: read`；concurrency 组 `pages`。
- [ ] **Step 2:** README：项目说明、本地开发命令、线上地址。
- [ ] **Step 3:** Commit + push；`gh run watch` 直到成功；用 Chrome 打开线上首页与模运算页，确认字体、公式、交互、深色模式正常。
