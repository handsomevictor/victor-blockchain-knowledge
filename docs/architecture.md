# 网站是怎么搭的

一句话：正文是 MDX 文件，Astro 把每一页变成独立的静态网页，GitHub Pages 负责托管。没有服务器、没有数据库、没有账号。

## 从文件到网页

```mermaid
flowchart LR
  A["正文<br>src/content/docs/"] --> D["Astro + Starlight<br>npm run build"]
  B["交互组件<br>src/widgets/"] --> D
  C["数据<br>src/data/"] --> D
  D --> E["检查死链和公式<br>scripts/check-build.mjs"]
  E --> F["dist/ 静态网页"]
  F --> G["GitHub Pages"]
```

推送到 `main` 会触发 `.github/workflows/deploy.yml`：先跑测试，再构建和检查，全部通过才发布。任何一步失败，线上保持原来的版本。

## 用到的工具

| 工具 | 用来做什么 |
|---|---|
| Astro + Starlight | 生成网页、侧栏、搜索、深浅色 |
| Svelte 5 | 交互组件；除项目图鉴外，滚动到组件时才加载 |
| KaTeX | 数学公式，在构建时就变成网页；公式写错会让构建失败 |
| Vitest | 测试 |
| `@noble/*`、`@scure/*` | 哈希、椭圆曲线、地址等密码学计算 |
| playwright-core | 只在本机截图检查时用 |

## 目录

| 位置 | 内容 |
|---|---|
| `src/content/docs/` | 正文。`foundations`、`chains`、`protocols` 对应前三部分，`qa` 是问答 |
| `src/data/chapters.ts` | 32 章的登记表。侧栏、章首的“区块头”、翻页按钮都由它生成 |
| `src/data/atlas*.ts`、`atlas-snapshot.json` | 第 27 章项目图鉴的说明、来源和数字快照 |
| `src/data/incidents.ts`、`hack-amounts.json` | 第 29 章的大案资料和被盗金额统计 |
| `src/data/overview-snapshot.json`、`sector-waves.json` | 第 31 章三个时间点的对比数据、赛道浪潮图的月度数据；首页的小表也取自前者 |
| `src/data/graveyard.ts` | 第 31 章的项目墓地 |
| `src/data/events.ts` | 第 32 章的大事年表 |
| `src/data/btc-closes.ts`、`btc-cycles.json` | 比特币价格：年表上方的走势、牛熊周期图 |
| `src/components/` | 正文里用的积木，见下表。`SiteMap.astro` 是首页的全景图 |
| `src/widgets/<名字>/` | 交互组件：`.svelte` 是界面，`.ts` 是计算和显示的文字 |
| `src/styles/` | `theme.css` 管颜色和布局，`content.css` 管正文样式 |
| `tests/` | 测试。每个组件至少有一个同名测试 |
| `scripts/` | 构建检查、截图、抓取图鉴和第 31 章的数据、生成目录 |

## 正文里的积木

| 组件 | 作用 |
|---|---|
| `BlockHeader` | 章首的区块头。hash 由章号、标题和核心问题真实计算，并连着上一章 |
| `Box` | 彩色内容盒子：定义、常见误解、推导、一句话总结、带日期的事实等 |
| `Reveal` | 折叠起来的答案 |
| `Flow` | 流程图，构建时画成 SVG |
| `Widget` | 交互组件的外框 |

具体写法见[写作规范](writing-guide.md)第 5、6 节。

## 几个设计决定

- **网页默认不请求外部数据。** 唯一的例外是第 27 章的“实时刷新”，点了按钮才会访问 DeFiLlama 的公开接口。
- **计算和界面分开。** 计算放在 `.ts` 里，才能被测试覆盖；显示给读者的句子也尽量放在这里。
- **仓库里不放任何密钥。** 连示例和测试数据也不放。需要密钥的演示，都在浏览器里临时生成。
- **章首的 hash 不随正文变化。** 改标题、核心问题或章节顺序，它和后面各章的 hash 才会变。
