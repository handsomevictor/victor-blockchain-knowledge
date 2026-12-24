// 全书章节登记表：侧栏、占位页、区块头都从这里读取。章节号 = 区块高度。
export type PartId = "foundations" | "chains" | "protocols";

export type Chapter = {
  height: number;
  slug: string; // 目录名，如 "04-elliptic-curves"
  part: PartId;
  title: string;
  question: string; // 本章要回答的核心问题
  ready?: boolean; // 通过验收后设为 true
};

export const parts: { id: PartId | "qa"; title: string; blurb: string }[] = [
  { id: "foundations", title: "Part I　不变的基础", blurb: "密码学、模运算与群、哈希、椭圆曲线、密钥与签名、比特币、共识理论。这些知识十年后依然成立。" },
  { id: "chains", title: "Part II　链的演化", blurb: "以太坊与 PoS、MEV、L2，深入 Solana 与 Hyperliquid，以及其他主要公链。" },
  { id: "protocols", title: "Part III　协议与应用", blurb: "链与协议的关系，DEX、永续、借贷、稳定币、质押、预测市场、meme 发射台，头部项目图鉴、行业全景与两年大事记。" },
  { id: "qa", title: "Part IV　问题驱动", blurb: "从一个具体问题出发，把数量级算清楚，再链接回相关章节。" },
];

const c = (height: number, part: PartId, slug: string, title: string, question: string): Chapter => ({
  height,
  part,
  slug: `${String(height).padStart(2, "0")}-${slug}`,
  title,
  question,
});

export const chapters: Chapter[] = [
  { ...c(1, "foundations", "why-blockchain", "为什么需要区块链", "没有银行记账时，怎么防止同一笔钱被花两次？"), ready: true },
  { ...c(2, "foundations", "math-toolbox", "数学工具箱：模运算、群与有限域", "为什么密码学里的数字都要“绕圈”计算？"), ready: true },
  { ...c(3, "foundations", "hashes-merkle", "哈希函数与 Merkle 树", "怎样给任意数据做一个无法伪造的指纹？"), ready: true },
  { ...c(4, "foundations", "elliptic-curves", "椭圆曲线", "为什么从私钥算公钥很容易，反过来却几乎不可能？"), ready: true },
  { ...c(5, "foundations", "keys-addresses-wallets", "密钥、地址与钱包", "一个私钥为什么能对应好几个地址？"), ready: true },
  { ...c(6, "foundations", "signatures", "数字签名", "怎样证明“这笔转账是我发的”而不泄露私钥？"), ready: true },
  { ...c(7, "foundations", "bitcoin-transactions", "比特币 I：交易与 UTXO", "比特币里根本没有“余额”，那钱存在哪里？"), ready: true },
  { ...c(8, "foundations", "bitcoin-blocks-mining", "比特币 II：区块与挖矿", "矿工到底在“挖”什么，为什么历史改不了？"), ready: true },
  { ...c(9, "foundations", "consensus-theory", "共识理论", "一群互不信任的机器，怎样对同一份历史达成一致？"), ready: true },
  { ...c(10, "chains", "ethereum", "以太坊：世界计算机", "如果账本上不只记账，还能跑程序，会发生什么？"), ready: true },
  { ...c(11, "chains", "ethereum-pos", "以太坊 PoS", "质押的利息从哪来，新的 ETH 又从哪来？"), ready: true },
  { ...c(12, "chains", "mev-pbs", "MEV 与 PBS", "谁决定交易的顺序，这个权力值多少钱？"), ready: true },
  { ...c(13, "chains", "scaling-l2", "扩容与 L2", "怎样在不牺牲安全的前提下让链跑得更快更便宜？"), ready: true },
  { ...c(14, "chains", "solana", "Solana 深入", "Solana 凭什么能做到亚秒级出块和高吞吐？"), ready: true },
  { ...c(15, "chains", "hyperliquid", "Hyperliquid 深入", "一条链怎样把整个订单簿交易所搬到链上？"), ready: true },
  { ...c(16, "chains", "other-chains", "其他链速览", "各条主要公链分别做了什么取舍？"), ready: true },
  { ...c(17, "chains", "bridges-oracles", "跨链与预言机", "链与链之间、链与现实世界之间，怎样传递可信的信息？"), ready: true },
  { ...c(18, "protocols", "chains-and-protocols", "链与协议", "“协议”和“链”到底是什么关系？"), ready: true },
  { ...c(19, "protocols", "tokens-tokenomics", "代币与代币经济", "一个代币从发行、解锁到空投，背后是什么机制？"), ready: true },
  { ...c(20, "protocols", "dex", "DEX：去中心化交易所", "没有做市商，价格是怎么来的？"), ready: true },
  { ...c(21, "protocols", "perpetuals", "永续合约", "没有到期日的合约，怎样让价格贴住现货？"), ready: true },
  { ...c(22, "protocols", "lending", "借贷", "没有信用审查，借贷协议怎样保证借出去的钱收得回来？"), ready: true },
  { ...c(23, "protocols", "stablecoins", "稳定币", "一个代币怎样稳定地值 1 美元？"), ready: true },
  { ...c(24, "protocols", "staking-restaking", "质押与再质押", "质押的代币还能再拿去用吗，风险叠在哪里？"), ready: true },
  { ...c(25, "protocols", "prediction-markets", "预测市场", "Polymarket 上一个“是/否”的价格是怎么形成和结算的？"), ready: true },
  { ...c(26, "protocols", "meme-launchpads", "Meme 发射台", "pump.fun 上一个新币的价格曲线是怎么设计的？"), ready: true },
  { ...c(27, "protocols", "protocol-atlas", "项目图鉴", "各条链上最大的协议分别是谁，各自做什么？"), ready: true },
  { ...c(28, "protocols", "build-a-dapp", "做一个 dApp", "一个 Web3 应用由哪些部分组成，怎么搭起来？"), ready: true },
  { ...c(29, "protocols", "security-lessons", "安全与历史教训", "那些被盗的大案，分别错在哪一步？"), ready: true },
  { ...c(30, "protocols", "frontiers", "前沿", "量子计算机、账户抽象和 intents 会怎样改变这一切？"), ready: true },
  { ...c(31, "protocols", "industry-overview", "行业全景：谁活着，谁死了", "和一年前、两年前相比，这个行业变成了什么样？"), ready: true },
  { ...c(32, "protocols", "two-years", "两年大事记", "2024 年底到 2026 年底，到底发生了哪些事，经过是什么？"), ready: true },
];

export function chapterByHeight(height: number): Chapter {
  const ch = chapters.find((x) => x.height === height);
  if (!ch) throw new Error(`No chapter at height ${height}`);
  return ch;
}

export function chapterPath(ch: Chapter): string {
  return `${ch.part}/${ch.slug}`;
}

/** 翻页按钮用：若 href 指向某章概览页，返回“第 N 章　标题”，否则返回 null。 */
export function chapterLabelForHref(href: string): string | null {
  const m = href.match(/\/(foundations|chains|protocols)\/([^/]+)\/?$/);
  if (!m) return null;
  const ch = chapters.find((c) => c.part === m[1] && c.slug === m[2]);
  return ch ? `第 ${ch.height} 章　${ch.title}` : null;
}
