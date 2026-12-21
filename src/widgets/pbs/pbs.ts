// PBS 拍卖流程单步器的纯逻辑。
// 角色只有名字：搜索者、建块者甲/乙/丙、中继、提议者、全网。没有任何真实地址或签名。
// 五个场景：
//   boost-ok       MEV-Boost，中继诚实
//   boost-offline  MEV-Boost，中继在提议者签名前就离线 → 提议者自己建块
//   boost-withhold MEV-Boost，提议者签名后中继扣住区块内容 → 空槽
//   epbs-ok        ePBS（EIP-7732），建块者按时公开区块内容
//   epbs-withhold  ePBS，建块者扣住内容 → 本槽没有交易，但协议照样把出价付给提议者
// 金额单位 ETH，全部是虚构的演示数字。

export type ScenarioId = "boost-ok" | "boost-offline" | "boost-withhold" | "epbs-ok" | "epbs-withhold";
export type Actor = "searcher" | "b0" | "b1" | "b2" | "relay" | "proposer" | "net";

export const SCENARIOS: { id: ScenarioId; label: string; group: "MEV-Boost" | "ePBS" }[] = [
  { id: "boost-ok", label: "一切正常", group: "MEV-Boost" },
  { id: "boost-offline", label: "中继离线", group: "MEV-Boost" },
  { id: "boost-withhold", label: "中继签名后扣住区块", group: "MEV-Boost" },
  { id: "epbs-ok", label: "一切正常", group: "ePBS" },
  { id: "epbs-withhold", label: "建块者扣住区块", group: "ePBS" },
];

export const BUILDERS = ["建块者甲", "建块者乙", "建块者丙"] as const;
export const BUILDER_NOTES = [
  "只有公开内存池里的交易",
  "公开交易 + 一个搜索者发来的套利 bundle",
  "公开交易 + 自家钱包导来的私有订单流",
];
export const DEFAULT_BIDS = [0.05, 0.08, 0.06];
/** 提议者用自己的执行客户端、只装公开内存池交易时能拿到的小费（演示值）。 */
export const LOCAL_VALUE = 0.01;

export type Outcome = {
  slot: "full" | "local" | "empty"; // full：外部建块者的区块上链；local：提议者自己建的块；empty：本槽没有交易
  proposerGets: number;
  winner: number | null; // 中标的建块者下标；自己建块时为 null
  builderLoss: number; // 中标建块者付了钱却没换来区块（ePBS 扣块时）
};

export type Step = {
  title: string;
  text: string;
  active: Actor[];
  arrows: [Actor, Actor][];
  proposerSigned: boolean;
  proposerSeesContents: boolean;
  final?: Outcome;
};

export function pickWinner(bids: number[]): number {
  let w = 0;
  for (let i = 1; i < bids.length; i++) if (bids[i] > bids[w]) w = i;
  return w;
}

const fmt = (v: number) => `${Number(v.toFixed(6))} ETH`;
const isBoost = (s: ScenarioId) => s.startsWith("boost");

export function outcome(s: ScenarioId, bids: number[]): Outcome {
  const w = pickWinner(bids);
  const top = bids[w];
  const local: Outcome = { slot: "local", proposerGets: LOCAL_VALUE, winner: null, builderLoss: 0 };
  if (s === "boost-offline" || top < LOCAL_VALUE) return local;
  switch (s) {
    case "boost-ok":
    case "epbs-ok":
      return { slot: "full", proposerGets: top, winner: w, builderLoss: 0 };
    case "boost-withhold":
      return { slot: "empty", proposerGets: 0, winner: w, builderLoss: 0 };
    case "epbs-withhold":
      return { slot: "empty", proposerGets: top, winner: w, builderLoss: top };
  }
}

const ALL_B: Actor[] = ["b0", "b1", "b2"];

export function steps(s: ScenarioId, bids: number[]): Step[] {
  const w = pickWinner(bids);
  const wb = `b${w}` as Actor;
  const top = bids[w];
  const out = outcome(s, bids);
  const bidList = bids.map((b, i) => `${BUILDERS[i]} ${fmt(b)}`).join("、");
  const st: Step[] = [];
  const base = { proposerSigned: false, proposerSeesContents: false };

  st.push({
    ...base,
    title: "① 交易汇集到建块者",
    text: isBoost(s)
      ? "用户交易进入公开内存池，也有一部分走私有通道直接发给建块者；搜索者发现套利机会，把“自己的交易 + 要跟在后面的那笔用户交易”打成一个 bundle，发给建块者。"
      : "和今天一样：用户交易、搜索者的 bundle 汇集到建块者。不同的是，ePBS 下建块者要先在信标链上质押、登记成“建块者”，协议认识它，也能从它的余额里扣钱。",
    active: ["searcher", ...ALL_B],
    arrows: [["searcher", "b1"]],
  });

  if (isBoost(s)) {
    st.push({
      ...base,
      title: "② 建块者各自建块、出价",
      text: `三家各自挑交易、排顺序，算出这个区块能赚多少，再报价“我愿意付给提议者多少”：${bidList}。区块的最后一笔交易就是“付给提议者”的转账。区块连同出价交给中继；中继先模拟执行一遍，确认区块有效、付款属实。`,
      active: [...ALL_B, "relay"],
      arrows: [["b0", "relay"], ["b1", "relay"], ["b2", "relay"]],
    });
  } else {
    st.push({
      ...base,
      title: "② 建块者直接向提议者出价",
      text: `三家各自建块，只把一个签了名的“出价”发出去（内容是区块的承诺值和报价）：${bidList}。没有中继：出价在点对点网络上传播，提议者自己收。区块内容此时仍只在建块者手里。`,
      active: [...ALL_B, "proposer"],
      arrows: [["b0", "proposer"], ["b1", "proposer"], ["b2", "proposer"]],
    });
  }

  // 本地建块的分支：中继离线，或所有出价都不如自己建块
  if (out.slot === "local") {
    const why = s === "boost-offline"
      ? "提议者的 MEV-Boost 去问中继要出价，中继没有回应（宕机、网络故障）。等到时限，手里一个出价也没有。"
      : `最高出价 ${fmt(top)} 还不如提议者自己建块能拿到的小费 ${fmt(LOCAL_VALUE)}。共识客户端会比较两者，选更值钱的那个。`;
    st.push({ ...base, title: "③ 拿不到（像样的）出价", text: why, active: s === "boost-offline" ? ["proposer", "relay"] : ["proposer"], arrows: [] });
    st.push({
      ...base,
      title: "④ 退路：自己建块",
      text: `提议者用自己的执行客户端，从公开内存池里按小费挑交易，自己建一个块、签名、广播。没有搜索者的 bundle 和私有订单流，只拿到约 ${fmt(LOCAL_VALUE)} 的小费。`,
      active: ["proposer", "net"],
      arrows: [["proposer", "net"]],
      proposerSigned: true,
      proposerSeesContents: true,
    });
    st.push({
      title: "⑤ 结果",
      text: `区块照常上链，链没有停。提议者收入 ${fmt(LOCAL_VALUE)}，比正常情况少。这就是 MEV-Boost 的“退路”：外部出价拿不到，就自己建块。`,
      active: ["proposer", "net"],
      arrows: [],
      proposerSigned: true,
      proposerSeesContents: true,
      final: out,
    });
    return st;
  }

  if (isBoost(s)) {
    st.push({
      ...base,
      title: "③ 中继只给区块头和出价",
      text: `轮到这一槽的提议者向中继要出价。中继只交出每个区块的“区块头”（一个摘要，看不到里面有哪些交易）和出价。提议者看不到内容，所以没法照抄建块者的套利，这叫“盲拍”。`,
      active: ["relay", "proposer"],
      arrows: [["relay", "proposer"]],
    });
    st.push({
      ...base,
      title: "④ 提议者盲签最高出价",
      text: `提议者选出价最高的 ${BUILDERS[w]}（${fmt(top)}），对这个区块头签名，交回中继。签了就不能反悔：同一槽再签另一个区块，属于“一槽两块”，会被罚没（第 11 章）。`,
      active: ["proposer", "relay", wb],
      arrows: [["proposer", "relay"]],
      proposerSigned: true,
    });
    if (s === "boost-ok") {
      st.push({
        title: "⑤ 中继公开完整区块",
        text: `中继收到签名，把完整区块（所有交易）广播出去；提议者这时才看到内容。区块上链，最后那笔付款交易把 ${fmt(top)} 打到提议者的收费地址。整个过程提议者靠的是“相信中继会交货”。`,
        active: ["relay", "net", "proposer", wb],
        arrows: [["relay", "net"]],
        proposerSigned: true,
        proposerSeesContents: true,
        final: out,
      });
    } else {
      st.push({
        ...base,
        proposerSigned: true,
        title: "⑤ 中继扣住了区块",
        text: "中继拿到签名后，迟迟不公开区块内容（可能是故障，也可能是作恶）。提议者手里只有一个签过名的区块头，没有内容，自己没法广播。",
        active: ["relay", "proposer"],
        arrows: [],
      });
      st.push({
        ...base,
        proposerSigned: true,
        title: "⑥ 结果：空槽",
        text: "提议者也不能改签一个自己建的块（一槽两块会被罚没），只能眼看这一槽空过去。区块里的付款交易没上链，提议者一分钱也没拿到。这就是 MEV-Boost 里“必须信任中继”的地方。",
        active: ["proposer", "net"],
        arrows: [],
        final: out,
      });
    }
    return st;
  }

  // ePBS
  st.push({
    ...base,
    title: "③ 提议者把最高出价写进信标区块",
    text: `提议者选 ${BUILDERS[w]} 的出价（${fmt(top)}），把这个出价放进自己的信标区块并签名广播。信标区块里只有“承诺”，还没有交易。只要这个信标区块按时上链，协议就会从 ${BUILDERS[w]} 质押的余额里把 ${fmt(top)} 付给提议者。`,
    active: ["proposer", "net", wb],
    arrows: [["proposer", "net"]],
    proposerSigned: true,
  });
  if (s === "epbs-ok") {
    st.push({
      ...base,
      proposerSigned: true,
      title: "④ 建块者公开区块内容",
      text: `${BUILDERS[w]} 看到自己的出价已被写进链里，在规定时间内把完整的交易列表（执行负载）广播出去，内容必须和出价里的承诺值对得上。`,
      active: [wb, "net"],
      arrows: [[wb, "net"]],
    });
    st.push({
      ...base,
      proposerSigned: true,
      proposerSeesContents: true,
      title: "⑤ 计时委员会：按时到了",
      text: "协议随机抽一小组验证者（“负载及时性委员会”，PTC）投票：内容按时出现了。下一槽就在这个完整区块上继续。",
      active: ["net"],
      arrows: [],
    });
    st.push({
      title: "⑥ 结果",
      text: `区块完整上链，提议者拿到 ${fmt(top)}。全程没有中继：付款由协议保证，不靠任何人守信用。`,
      active: ["proposer", "net", wb],
      arrows: [],
      proposerSigned: true,
      proposerSeesContents: true,
      final: out,
    });
  } else {
    st.push({
      ...base,
      proposerSigned: true,
      title: "④ 建块者没有公开内容",
      text: `${BUILDERS[w]} 到时限也没有广播交易列表（故障，或者故意不交）。`,
      active: [wb],
      arrows: [],
    });
    st.push({
      ...base,
      proposerSigned: true,
      title: "⑤ 计时委员会：没按时到",
      text: "负载及时性委员会（PTC）投票：没看到内容。这一槽只有信标区块，执行部分按“空”处理，链继续往下走。",
      active: ["net"],
      arrows: [],
    });
    st.push({
      title: "⑥ 结果：空槽，但提议者照样收钱",
      text: `这一槽没有交易。但提议者的信标区块按时上链了，协议照样从 ${BUILDERS[w]} 的质押余额里扣 ${fmt(top)} 付给提议者。不守约的代价落在建块者自己身上，提议者不用信任任何人。`,
      active: ["proposer", wb],
      arrows: [],
      proposerSigned: true,
      proposerSeesContents: false,
      final: out,
    });
  }
  return st;
}

export type ParsedBid = { ok: true; value: number } | { ok: false; error: string };

export function parseBid(text: string): ParsedBid {
  const t = text.trim();
  if (t === "") return { ok: false, error: "请填写出价（ETH）。" };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: "出价要填一个不小于 0 的普通数字，如 0.08。" };
  const v = Number(t);
  if (v > 10) return { ok: false, error: "出价请填 0 到 10 ETH 之间（演示范围）。" };
  return { ok: true, value: v };
}
