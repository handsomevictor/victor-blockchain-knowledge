# 区块链知识库

一本可以动手的中文区块链教科书：从密码学和比特币，讲到以太坊、Solana、Hyperliquid 与 DeFi。只需要高中数学。

**在线阅读：<https://handsomevictor.github.io/victor-blockchain-knowledge/>**

| 部分 | 章节 | 讲什么 |
|---|---|---|
| Part I 不变的基础 | 第 1–9 章 | 哈希、椭圆曲线、签名、比特币、共识 |
| Part II 链的演化 | 第 10–17 章 | 以太坊、PoS、MEV、L2、Solana、Hyperliquid、跨链桥与预言机 |
| Part III 协议与应用 | 第 18–32 章 | DEX、永续、借贷、稳定币、质押、预测市场、发射台、项目图鉴、安全、前沿、行业全景与两年大事记 |
| Part IV 问题驱动 | 8 个问题 | 从一个具体问题出发，把数量级算清楚 |

全书内容截至 2026 年 12 月。价格、排名、协议规则和升级日期会过时，页面上都标了日期。

**声明：** 仅供学习，不构成投资建议。页面里临时生成的密钥只用来演示，不要存入真实资产。

## 文档

| 文件 | 什么时候看 |
|---|---|
| [docs/contents.md](docs/contents.md) | 想看全书目录，或查某个交互组件在哪一页 |
| [docs/maintenance.md](docs/maintenance.md) | 要更新数据、加一页问答、改内容，或发布失败时 |
| [docs/architecture.md](docs/architecture.md) | 想知道网站怎么搭的、代码放在哪 |
| [docs/writing-guide.md](docs/writing-guide.md) | 写或改正文之前：语言、排版、全书统一的说法和数字 |
| [docs/acceptance.md](docs/acceptance.md) | 写完之后逐条检查 |
| [docs/superpowers/](docs/superpowers/) | 项目开始时的设计与计划，仅作历史记录 |

## 在自己电脑上运行

需要 Node.js 22.18 或更新的版本。

```bash
npm install
npm run dev           # 打开 http://localhost:4321/victor-blockchain-knowledge/
npm test              # 运行全部测试
npm run build         # 构建到 dist/，并检查死链和公式
npm run gen-contents  # 重新生成 docs/contents.md
```

推送到 `main` 后，GitHub Actions 会自动测试、构建并发布，通常几分钟内生效。
