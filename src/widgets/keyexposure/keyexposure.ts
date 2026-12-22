// 公钥暴露自查：某种地址的公钥什么时候公开，长程、短程风险各有多大。
// 分类依据：第 5.2 节；BIP-360 的“长程攻击”表；Google Quantum AI 白皮书第 III、V、VI 节；ethereum.org 与 pq.ethereum.org 的问答。
// “长程”= 公钥长期公开，可以慢慢算；“短程”= 只能在交易进块前的短时间里算。
export type KindId = "p2pk" | "p2pkh-fresh" | "p2pkh-used" | "p2wpkh-fresh" | "p2wpkh-used" | "p2tr" | "eth-fresh" | "eth-used" | "eth-contract" | "solana";
export const KINDS: { id: KindId; label: string }[] = [
  { id: "p2pk", label: "比特币：早期“直接付给公钥”（P2PK）" },
  { id: "p2pkh-fresh", label: "比特币：1… 或 3…，收过钱，从没花过" },
  { id: "p2pkh-used", label: "比特币：1… 或 3…，花过，里面还有钱" },
  { id: "p2wpkh-fresh", label: "比特币：bc1q…，收过钱，从没花过" },
  { id: "p2wpkh-used", label: "比特币：bc1q…，花过，里面还有钱" },
  { id: "p2tr", label: "比特币：bc1p…（Taproot）" },
  { id: "eth-fresh", label: "以太坊普通账户：只收过钱，什么都没签过" },
  { id: "eth-used", label: "以太坊普通账户：发过交易" },
  { id: "eth-contract", label: "以太坊合约钱包（例如多签）" },
  { id: "solana", label: "Solana 普通钱包" },
];

export type Level = "low" | "mid" | "high";
export type Risk = { level: Level; text: string };
export type Report = { exposed: "yes" | "no" | "shared" | "depends"; badge: string; when: string; long: Risk; short: Risk; todo: string };

const OPEN = {
  exposed: "yes", badge: "公钥已经公开",
  long: { level: "high", text: "有。攻击者可以慢慢算，几天、几个月都行。" },
  short: { level: "mid", text: "也有，但攻击者用不着抢时间：公钥早就在链上。" },
} as const;
const HIDDEN = {
  exposed: "no", badge: "公钥还藏着",
  long: { level: "low", text: "暂时没有。链上只有公钥的哈希，量子计算机也推不回去。" },
  short: { level: "mid", text: "有。花钱的那几分钟，公钥已经公开、交易还没进块，足够快的机器可以抢跑。" },
} as const;

const BTC_FRESH = { ...HIDDEN, todo: "现在什么都不用做。花过一次以后，别再用这个地址收钱。" };
const BTC_USED = {
  ...OPEN,
  when: "第一次花钱时就公开了，以后再也藏不回去。",
  todo: "停止重复使用：把余额转到自己钱包里一个新的、没花过的地址。",
};

const REPORTS: Record<KindId, Report> = {
  p2pk: {
    ...OPEN,
    when: "收到钱的那一刻：锁里直接写着公钥。",
    todo: "主人还在的话，可以把钱转到一个新的、只露哈希的地址。主人已经丢了钥匙的，谁也帮不上忙，这就是“旧币怎么办”的争论。",
  },
  "p2pkh-fresh": { ...BTC_FRESH, when: "第一次花钱时，解锁数据里会写出公钥（或含公钥的脚本）。" },
  "p2pkh-used": BTC_USED,
  "p2wpkh-fresh": { ...BTC_FRESH, when: "第一次花钱时，见证里会写出公钥。" },
  "p2wpkh-used": BTC_USED,
  p2tr: {
    ...OPEN,
    when: "收到钱的那一刻：地址里装的就是（调整过的）公钥，不是哈希。",
    todo: "不急。想把公钥藏起来，可以转到一个新的 bc1q… 地址；代价是手续费和 Taproot 的一些功能。",
  },
  "eth-fresh": {
    ...HIDDEN,
    when: "第一次发交易时。签 permit、签登录消息，也会让看到签名的人算出公钥。",
    short: { level: "mid", text: "有，但以太坊 12 秒一块，窗口比比特币短得多。" },
    todo: "现在什么都不用做。这个状态也保不住多久：发一次交易就结束了。",
  },
  "eth-used": {
    ...OPEN,
    when: "第一次发交易时就公开了：任何人都能从签名算出公钥。",
    todo: "以太坊基金会给大多数人的建议是：今天什么都不用做，等钱包支持抗量子签名后再换。",
  },
  "eth-contract": {
    exposed: "depends", badge: "要看是谁在控制它",
    when: "合约本身没有私钥。要看每个签名人的公钥有没有公开；发过交易的签名人，公钥都公开了。",
    long: { level: "mid", text: "凑够门槛需要几把钥匙，攻击者就要破解几把。" },
    short: { level: "mid", text: "有，但同样要在进块前凑够所有需要的签名。" },
    todo: "好处是可以换签名人而不换地址：将来能直接换成抗量子的签名方式。",
  },
  solana: {
    ...OPEN,
    when: "从地址存在的那一刻起：地址就是公钥本身。",
    todo: "今天什么都不用做。Solana 的计划是让钱包登记一把备用的抗量子公钥，地址不变。",
  },
};

/** shown：公钥给过别的服务看；otherChain：同一把钥匙在别的链上花过钱，公钥已写进另一条公开账本。只对“还藏着”的类型有影响。 */
export type Flags = { shown: boolean; otherChain: boolean };
export function assess(id: KindId, f: Flags): Report {
  const r = REPORTS[id];
  if (r.exposed !== "no") return r;
  if (f.otherChain) return {
    ...OPEN,
    when: "你用同一把钥匙在别的链上花过钱，公钥已经写在那条链上，谁都查得到。",
    short: { level: "mid", text: "也有，但攻击者用不着抢时间：公钥早就在另一条链上。" },
    todo: id === "eth-fresh"
      ? "和发过交易的账户一样：今天什么都不用做，等钱包支持抗量子签名后再换。同一把钥匙在各条 EVM 链上通用，这很正常。"
      : "把余额转到自己钱包里一个新的、没花过的地址。两条链不要共用同一把钥匙。",
  };
  if (f.shown) return {
    ...r,
    exposed: "shared", badge: "链上藏着，但有人见过公钥",
    long: { level: "mid", text: "看见过公钥的人（或拿到他们数据的人）可以慢慢算。" },
    todo: "现在不用慌。以后换新地址时，别再把扩展公钥或签名交给不需要它的服务。",
  };
  return r;
}

export const DEFAULT_KIND: KindId = "p2wpkh-fresh";
export const CHECKS: { id: keyof Flags; label: string }[] = [
  { id: "shown", label: "我把扩展公钥（xpub）导出给过别的服务，或用它签过登录消息" },
  { id: "otherChain", label: "我用同一把钥匙在别的链上花过钱（例如比特币分叉出的 BCH，或另一条 EVM 链）" },
];
export const FOOT = "高、中、低比较的是“如果有一天出现了能破解的机器，先轮到谁”，不是说今天有危险。这里不需要、也不要输入任何真实地址或钥匙。";

const WORD: Record<Level, string> = { low: "低", mid: "中", high: "高" };
export type Row = { label: string; level: Level | null; word: string; text: string };
/** 面板的四行：标题、等级和说明在这里配好，组件只负责画。 */
export const rows = (r: Report): Row[] => [
  { label: "什么时候公开", level: null, word: "", text: r.when },
  { label: "长程攻击", level: r.long.level, word: WORD[r.long.level], text: r.long.text },
  { label: "短程攻击", level: r.short.level, word: WORD[r.short.level], text: r.short.text },
  { label: "可以做什么", level: null, word: "", text: r.todo },
];
/** 勾选了却不影响结论时，说明为什么。 */
export function hint(id: KindId, f: Flags): string | null {
  const e = REPORTS[id].exposed;
  if (e === "no" || !(f.shown || f.otherChain)) return null;
  return `勾选不改变这种地址的结论：${e === "yes" ? "公钥本来就公开了" : "要看它的签名人"}。`;
}
