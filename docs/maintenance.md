# 维护手册

给以后的自己（或帮忙的 AI）看：哪些内容会过时、怎么更新、怎么加新内容。

## 每次改动的流程

1. 改正文前先看[写作规范](writing-guide.md)。它的第 10 节记着全书统一的说法和数字。
2. 改完运行 `npm test` 和 `npm run build`，两个都要通过。
3. 用手机宽度（390px）和深浅两种颜色各看一眼。
4. 新写的一章或一页，照[验收标准](acceptance.md)检查，最好由没参与写作的人或 AI 来做。
5. 提交并推送到 `main`，几分钟后在线上确认。

## 会过时的内容

网站**不会自动更新**。下面按紧急程度排列。

| 内容 | 在哪里 | 什么时候更新 |
|---|---|---|
| 2026 年 12 月的密码学消息 | 30.3、30.6 节；4.5 节和 Q1 有引用 | 有新的公告或论文时。目前写到 2026-12-22 |
| 以太坊升级 Glamsterdam | 10.7 节和升级组件是源头，其余位置见下一节 | 暂定 2027-01-26，激活或改期后 |
| 各链的抗量子计划 | 30.6 节 | 每季度 |
| 协议的数字和排名 | 第 27 章快照 | 每季度，或想看新数字时 |
| 代币的分钱、回购规则 | 27.5 节、19.5 节 | 每季度。规则常被暂停或改掉 |
| 币价、成交量、市场规模 | 第 18–26 章的“现状”小节 | 半年一次就够 |
| 被盗大案 | 第 29 章 | 出现新的大案时 |
| 行业对比、墓地、大事年表 | 第 31、32 章，截至 2026-12-24 | 每半年或每年一次 |
| 首页“现在的行业什么样” | `src/content/docs/index.mdx` | 和第 31 章一起改，测试会核对 |
| 监管 | 23.8、25.8、26.8、31.10、32.3 节 | 有新裁定或新法规时 |
| 第 1–7 章的原理 | 基本不变 | 不用定期更新 |

带日期的事实都放在写着“截至某月”的盒子里。列出全部：

```bash
grep -rn 'kind="asof"' src/content/docs
```

## 怎么更新

### 一个数字在很多页出现

先搜索，再一起改，避免前后矛盾。例如升级日期：

```bash
grep -rln "Glamsterdam" src
grep -rn "ETH 约 1,500" src
```

组件里也可能写着同样的数字，所以要搜整个 `src`，不能只搜正文。改完同步写作规范第 10 节。

### 第 27 章项目图鉴的快照

```bash
node scripts/atlas-snapshot.mjs
npm test
```

脚本读取 DeFiLlama 的公开接口，不需要密钥，会覆盖 `src/data/atlas-snapshot.json`。

正文引用了快照里的数字，测试会核对。**刷新后测试报错是正常的**：按提示把正文和测试里的旧数字改成新的。

加一个协议要改三个文件：`atlas.ts`（说明）、`atlas-refs.ts`（对应 DeFiLlama 的哪些条目）、`atlas-sources.ts`（来源），然后重新抓快照。官网域名有固定清单，先核实是官方网站，再加进 `tests/atlas-data.test.ts`。

### 第 31 章的今昔对比

```bash
node --max-old-space-size=6000 scripts/overview-snapshot.mjs   # 三个时间点的大表，第一次约 25 分钟
node scripts/sector-waves.mjs        # 31.9 节的赛道浪潮图
npm test
```

三个时间点写在 `overview-snapshot.mjs` 里，浪潮图的最后一个月写在 `sector-waves.mjs` 的 `LAST` 里，换日期时都要改。正文里引用快照的数字有测试对照，刷新后会报出要改的句子。脚本用到 DeFiLlama 一个不在官方文档里的免费接口（`simpleChainDataset`），哪天失效了，按脚本开头的说明换别的接口。

两份比特币价格没有抓取脚本，要另外更新：`src/data/btc-closes.ts`（年表上方的走势）和 `src/data/btc-cycles.json`（31.5 节的牛熊周期）。来源和取点方法写在文件开头。

### 第 31 章墓地与第 32 章年表

- 墓地：`src/data/graveyard.ts`。加一条要写死因依据、用户的钱、来源；31.7、31.11 引用的计数会跟着变，测试会提醒。
- 年表：`src/data/events.ts`。加一条要有日期、类别、重要程度和来源，按日期顺序放好，并同步 `tests/helpers/event-index.ts` 的快照和首页、32 章概览、32.1 节里的条数。经过写在第 32 章对应的页面里；正文关键句由 `tests/two-years-pages.test.ts` 锁定。

### 第 29 章的大案

资料在 `src/data/incidents.ts`。每条文字在 `tests/incident-text.test.ts` 里有一份对照，两边要一起改，这样误改会被发现。

### 加一页问答

1. 在 `src/content/docs/qa/` 新建文件，例如 `10-my-question.mdx`。侧栏会自动出现，顺序由文件里的 `sidebar.order` 决定。
2. 结构照现有的问答页：一句话答案、一步步算、原来的想法哪里对、追问、来源。
3. 在 `qa/index.mdx` 里加上链接。
4. 运行 `npm run gen-contents`，更新目录文档。

现有页面的文件名和显示的编号不完全对应（`09-one-key-many-addresses` 显示为 Q1），这是为了不改网址。

### 改一章或加一节

- 加一节：在章目录里新建 `09-xxx.mdx` 这样的文件，侧栏自动收录；再改本章 `index.mdx` 的地图和链接。
- 加一章：在 `src/data/chapters.ts` 登记，再把章号加进首页全景图 `src/components/SiteMap.astro`。
- 改章名或核心问题：改 `src/data/chapters.ts`。这一章和后面各章区块头里的 hash 会跟着变，是正常现象。
- 改文件名会改网址，旧链接会失效，尽量不改。

### 加或改交互组件

先写测试，看它失败，再写代码。显示给读者的句子也要测。改完运行 `npm run gen-contents`。

## 出问题时

| 现象 | 多半是什么原因 |
|---|---|
| 构建报 `dead link` | 站内链接写错，或目标页面改了名 |
| 构建报 `Invalid math` | 公式写错，提示里有文件名 |
| 构建报 `math in heading` | 标题里不能用公式，改用 2¹²⁸ 这样的字符 |
| 推送后线上没变化 | 到仓库的 Actions 页看哪一步失败；失败时线上保持旧版本 |
| 推送被拒，提示 `GH007` | commit 用了私人邮箱。把本项目的 `git config user.email` 设成 GitHub 设置页 Emails 里给的 noreply 地址，再用 `git commit --amend --reset-author` 改最后一条 |
| 本机测试超时 | 电脑太忙。有几组测试计算量大，上限是 30 秒，单独重跑一次 |
| “实时刷新”失败 | DeFiLlama 接口不通或改了格式。快照不受影响；格式变了要改 `src/widgets/atlas/extract.ts` |

## 不能碰的线

- 任何文件都不放私钥、助记词、密码、API 密钥，示例和假的也不行。
- 不写投资建议。
- 安全章节只讲怎样识别和防范，不写能照着做的攻击步骤。
