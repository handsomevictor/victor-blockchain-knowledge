// 依据 src/data/chapters.ts 生成每章概览占位页与 Q&A 占位页；已存在的文件不覆盖。
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { chapters, chapterPath } from "../src/data/chapters.ts";

const DOCS = new URL("../src/content/docs/", import.meta.url).pathname;
let made = 0;
function write(rel, body) {
  const p = join(DOCS, rel);
  if (existsSync(p)) return;
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body);
  made++;
}

for (const ch of chapters) {
  write(`${chapterPath(ch)}/index.mdx`, `---
title: 第 ${ch.height} 章　${ch.title}
sidebar:
  label: 本章概览
  order: 0
---
import BlockHeader from "~/components/BlockHeader.astro";
import { Aside } from "@astrojs/starlight/components";

<BlockHeader height={${ch.height}} />

<Aside type="note" title="写作中">本章正在编写，敬请期待。</Aside>
`);
}

const qa = [
  ["01-brute-force-private-key", "快 20 亿倍的暴力破解，要多久才能破解一个比特币私钥？"],
  ["02-bitcoin-51-percent", "控制比特币 51% 算力，能篡改历史或凭空增加 BTC 吗？"],
  ["03-ethereum-pos-attack", "同样的攻击在以太坊上需要多少 stake？1/3、1/2、2/3 分别能做什么？"],
  ["04-what-is-mining", "比特币挖矿到底在\"挖\"什么？"],
  ["05-ethereum-staking-yield", "以太坊质押是怎么回事？利息从哪来？"],
  ["06-eth-issuance", "新增的 ETH 从哪里来？怎么防止过度通胀？"],
  ["07-ethereum-upgrades", "以太坊的各次升级分别在干什么？"],
  ["08-erc-numbers", "ERC-20、ERC-721 这些数字是什么意思？"],
  ["09-one-key-many-addresses", "一个私钥为什么能对应好几个地址？"],
];
write("qa/index.mdx", `---
title: 问题驱动
sidebar:
  label: 关于这一部分
  order: 0
---
每一页从一个具体问题出发：先给短答案，再给带数量级的完整推导，最后链接回相关章节。新的问题会不断加进来。
`);
qa.forEach(([slug, q], i) => {
  write(`qa/${slug}.mdx`, `---
title: "${q.replace(/"/g, '\\"')}"
sidebar:
  label: "Q${i + 1}　${q.replace(/"/g, '\\"')}"
  order: ${i + 1}
---
import { Aside } from "@astrojs/starlight/components";

<Aside type="note" title="写作中">这个问题的解答正在编写。</Aside>
`);
});
console.log(`gen-stubs: created ${made} file(s)`);
