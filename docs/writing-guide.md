# 写作规范（每个写作 agent 必读）

本站是一本中文区块链教科书，读者是**想快速搞懂原理的普通人**：高中数学好，大学数学基本没有（没学过模运算、群、数论），懂一点统计与概率。目标是**快速理解**，不是专业训练。

## 1. 语言：越简单越好

- 先讲直觉，再讲细节。每个新概念：先用一个生活类比或具体小例子，再给正式说法。
- 用短句、短段落（一段不超过 4 行）。能用表格、列表、图说清的，不写大段文字。
- 术语第一次出现时：中文名（English name），并立刻用一句大白话解释。之后可以直接用。
- 每个抽象说法后面紧跟一个**带具体数字**的例子。
- 不要堆砌术语、不要炫技、不要写“显然”“易证”。
- 中文标点；引号用“”，不要用 ASCII 的 " "。

## 2. 数学：正确、规范，但不压人

- 公式一律用 KaTeX（`$...$` 行内，`$$...$$` 独立成行），写法规范专业。
- 每个公式前后都用一句话说它“在说什么”。
- 证明和长推导放进 `<Box kind="math" title="...">`（默认折叠，读者可跳过）。正文不依赖证明也能读懂。
- 数学必须正确：每个例子、每个数字都要自己算一遍（用 python3 或 node 验算）。

## 3. 图：每页都要有

- **每个小节页至少一张图**：流程图 `<Flow>`、表格、或交互组件。
- **每章至少一个交互组件**（Svelte），挑这一章最难懂的概念来做。
- 讲系统的章节（链、协议、L2、钱包、dApp……）必须有一张**系统结构图**：有哪些部分、数据/钱怎么流动、谁依赖谁。
- 讲过程的内容（交易流程、出块、清算……）用 `<Flow>` 或 Starlight 的 `<Steps>`。

## 4. 文件与结构

- 章目录：`src/content/docs/<part>/<NN-slug>/`（见 `src/data/chapters.ts`）。
- `index.mdx` 是本章概览：保留 `<BlockHeader height={N} />`；然后写：本章讲什么（2–4 句大白话）、一张“本章地图”`<Flow>`（各节之间的关系）、各节链接列表、需要的前置章节链接。
- 小节页：`01-slug.mdx`、`02-slug.mdx`……frontmatter：
  ```yaml
  title: N.k　完整标题
  description: 一句话说明
  sidebar:
    label: N.k　短标题
    order: k
  ```
- 每个小节页结尾依次是：`## 自测`（2–3 题，每题答案用 `<Reveal>` 包住）→ `<Box kind="summary">一句话总结</Box>` → `## 来源与延伸阅读`（真实可访问的链接，2–5 条）。
- 每页阅读时间 5–12 分钟（约 1500–3500 字）。一章通常 3–7 节。
- 站内链接用**相对路径并以 / 结尾**，如 `../../02-math-toolbox/01-modular-arithmetic/`。构建会检查死链。
- 本章写完并自查通过后，把 `src/data/chapters.ts` 里本章的 `ready: true` 加上。

## 5. 可用组件

```mdx
import Box from "~/components/Box.astro";            // kind: definition 定义 | theorem 定理 | intuition 直觉 | math 推导(折叠) | pitfall 常见误解 | summary 一句话总结 | asof 时效(需 date、source)
import Reveal from "~/components/Reveal.astro";      // 自测答案折叠
import Widget from "~/components/Widget.astro";      // 交互组件外框：<Widget title="" desc=""><X client:visible /></Widget>
import Flow from "~/components/diagram/Flow.astro"; // 流程图/结构图，用法见文件头注释
import BlockHeader from "~/components/BlockHeader.astro";
import { Aside, Steps, Tabs, TabItem, Card, CardGrid } from "@astrojs/starlight/components";
```

`<Flow>` 节点 `tone`：`accent`（琥珀，强调）、`def`（蓝）、`warn`（红）、`muted`（灰）、`ghost`（虚线）。节点默认 140×56，坐标单位是 SVG 像素；宽度控制在 760 以内，避免手机上字太小（宽图请拆成两张或改成竖排）。

示范页：`src/content/docs/foundations/02-math-toolbox/01-modular-arithmetic.mdx`（模运算 + 钟表组件）。

## 6. 交互组件

- 位置：`src/widgets/<name>/`，`<Name>.svelte` + 纯逻辑 `<name>.ts`。
- **纯逻辑先写测试**（`tests/<name>.test.ts`，Vitest），看它失败，再实现。
- Svelte 5 写法（`$state`、`$derived`、`$props`）；页面里用 `client:visible`。
- 只用主题变量上色：`--kb-chain`（琥珀）、`--kb-def`（蓝）、`--kb-warn`（红）、`--kb-surface`、`--kb-surface-2`、`--sl-color-white/gray-1..5/black`。深浅两种模式都要清楚。
- 非法输入显示中文提示，不能崩溃；动画尊重 `prefers-reduced-motion`；390px 宽手机上不能横向溢出。
- 密码学计算用经过审计的库：`@noble/hashes`、`@noble/curves`、`@scure/base`、`@scure/bip32`、`@scure/bip39`（需要时 `npm install`）。

## 7. 安全红线

- **仓库里任何文件都不能出现私钥、助记词、种子、xprv、签名用的秘密随机数**——包括官方测试向量、示例值、平凡值（如私钥 = 1）。真实曲线上的密钥只能在浏览器运行时生成，并醒目提示“仅供学习，切勿存入真实资产”。玩具参数（如 $\mathbb{F}_{97}$ 上的小曲线）可以写死。
- 不展示真实链上与“已知私钥”对应的地址。

## 8. 事实与时效

- 会变的事实（TVL、排名、升级状态、参数、费率）必须先用 WebSearch 核实，写明“截至 2026-12”，用 `<Box kind="asof" date="2026-12" source="...">`，并在“来源”里给链接。
- 不确定的数字就说“约”，并给来源；绝不编造。

## 9. 自查与交付

1. `npm test` 与 `npm run build` 都通过。
2. 启动预览：`npx astro build && (npx astro preview --port 4321 &)`，然后 `node scripts/shots.mjs <输出目录> <页面路径...>`，看深色/浅色/手机截图，确认图清楚、无溢出。
3. 用 playwright 实际操作一遍交互组件（参考 `scripts/shots.mjs` 的写法）。
4. **不要 commit 或 push**（由编排者在验收通过后统一提交）。
5. 不要修改共享基础设施（`src/styles/*`、`src/components/*`、`astro.config.mjs`）除非确有必要；若改了，在报告里写明改了什么、为什么。
6. 最后报告：新增/修改的文件列表、每节一句话概要、交互组件说明、你验算过的关键数字、任何不确定之处。

## 10. 术语统一（随章节累积）

- 群的元素个数一律叫**群的大小**；单个元素“绕一圈回到起点的步数”叫**元素的阶**。第 4 章首次提到 secp256k1 的 $n$ 时，要说明“英文资料叫 order（阶），本书叫群的大小，二者是一回事”。
- 安全强度：“k 位安全 ≈ 用已知最好的方法破解约需 $2^k$ 步”。
- 宇宙年龄统一写 $1.38 \times 10^{10}$ 年；比特币全网算力写“约 1 ZH/s（$10^{21}$ 次/秒，截至 2026-12）”。
- 离散对数类难题的说法：“最笨的办法是逐个试；只要群够大，用已知最好的算法也远超人类算力”，不要写“只能逐个试”。
- PoS 罚没（slashing）：截至 2026-12 以太坊有，Solana 协议层尚未启用；不要把 Solana 列为“会罚没”。
- 标题（`##`、`###`）里不要写 `$公式$`：它会让右侧“本页内容”目录变成乱码。用 Unicode 写，如“2¹²⁸ 次”。构建检查会拦截。
- 宽表格（超过 5 列）在手机上看不全：改成竖表，或拆成两张。
- 独立公式在 390px 手机上不能被截断：太长就拆成多行（`\begin{aligned}`）。
- ECDLP 现状口径：“对现用大小的曲线，已知最快的仍是 Pollard rho（约 √n 步）；2026 年有未经同行评审、且依赖另一未审结果的预印本声称渐近意义上有次指数算法，作者自估远大于现用曲线才会更快”（详见第 4.5 节，后文引用即可）。
- 量子威胁口径：引用 Google Quantum AI 白皮书 ePrint 2026/625（破解 secp256k1 约需 ≤1200 个逻辑量子比特，称其为“预期中会出现”），不给出现时间的断言；详细讨论放第 30 章。
- 真实曲线上不出现任何具体私钥数值（包括 1、2、5 这样的小数）；需要举例时用符号 k，或用 𝔽₉₇ 等玩具曲线。
- 地址与公钥的关系：`1…`、`3…`、`bc1q…`、以太坊 `0x…` 是公钥（或脚本）的哈希；`bc1p…`（Taproot）里直接放调整后的公钥。不要写“地址一定是哈希”“知道地址算不出公钥”这类全称说法；“知道地址算不出私钥”对所有类型都成立。任何地址第一次花钱时公钥都会公开。
- 口令、密码类字符串（包括 BIP-39 口令）在测试里只能为空或写字面量 `example`；正文里不举具体口令或脑钱包短语。
- 比特币从 2009 年第一个版本起 P2PK 与 P2PKH 就并存，不要写“后来改成付给哈希”。
- 签名记号（第 6 章起）：私钥 d、公钥 P = dG、签名一次性随机数（nonce）k、消息哈希 z。第 4、5 章私钥曾记作 k，引用时注明。
- Schnorr 美国专利 2010 年 2 月到期（2009 年比特币发布时仍有效）。比特币为何选 ECDSA，中本聪未解释，只能写“常见推测”。
- secp256k1 的 n、p 都“约 2²⁵⁶”；n 与 p 只在最后约 39 位十进制数上不同。
- 流程图（Flow）宽度尽量 ≤ 520，节点多就改竖排；否则 390px 手机上字号会低于 7px。
- Bitcoin Core 的默认策略参数（内存池大小、过期时间、最低转发/增量费率、粉尘门槛、OP_RETURN 上限）都会变，一律写“（Bitcoin Core 默认值，截至 2026-12）”并链接到 v32.1 源码或发布说明。
- 区分“共识规则”（所有节点必须遵守，违反则区块无效）与“转发策略”（各节点默认设置，可改）。
