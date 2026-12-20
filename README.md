# 区块链知识库

从密码学与比特币讲到以太坊、Solana、Hyperliquid 与 DeFi 的中文区块链教科书，难点配有运行真实算法的交互图。

线上地址：<https://handsomevictor.github.io/victor-blockchain-knowledge/>

## 本地开发

```bash
npm install
npm run dev        # 本地预览，http://localhost:4321/victor-blockchain-knowledge/
npm test           # 单元测试（组件数学、章节登记表、公式检查）
npm run build      # 构建到 dist/，并检查链接与公式
npm run gen-stubs  # 依据 src/data/chapters.ts 补齐缺失的章节占位页
```

## 结构

- `src/data/chapters.ts`：全书章节登记表（章节号 = 区块高度），侧栏与区块头由它生成。
- `src/content/docs/`：正文（MDX），每页一个独立 HTML。
- `src/components/`：区块头、内容盒子、答案折叠、交互组件外框。
- `src/widgets/`：交互组件（Svelte），纯逻辑部分有单元测试。
- `docs/superpowers/`：设计文档与实现计划。

推送到 `main` 后，GitHub Actions 自动测试、构建并发布到 GitHub Pages。
