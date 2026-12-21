// “点一下 Swap”单步旅程：一笔兑换从前端到链上再回到前端，经过哪些环节、每个环节谁在运营、能不能卡住你。
// 全部是示意：价格（1 ETH = 2,000 USDC）、手续费 0.3%、各环节的说法都是简化的教学模型，不对应某个真实前端。

export type StepId = "frontend" | "wallet" | "rpc" | "mempool" | "builder" | "contracts" | "events" | "indexer" | "display";
export type Status = "ok" | "fail" | "delay" | "warn" | "skip";
export type ScenarioId = "normal" | "frontend" | "rpc" | "censor" | "slippage" | "indexer";
export type Inputs = { amount: number; slippage: number; move: number }; // 金额（USDC）、滑点容忍度（%）、报价后价格对你不利的变动（%）

export const PRICE = 2000; // 虚构：1 ETH = 2,000 USDC
export const FEE = 0.003; // 池子手续费 0.3%

export type StepInfo = { id: StepId; name: string; short: string; who: string; censor: string; fails: string; onchain: boolean };

export const STEPS: StepInfo[] = [
  {
    id: "frontend", name: "前端网站", short: "网页", onchain: false,
    who: "开发公司（如 Uniswap Labs）在自己的域名和服务器上运营；代码通常开源，谁都能再部署一份。",
    censor: "能。可以屏蔽地址、地区或代币，也可能被下架、域名被封。",
    fails: "网页打不开，或提示“该地址/地区受限”。",
  },
  {
    id: "wallet", name: "钱包", short: "构造、模拟、签名", onchain: false,
    who: "钱包软件（MetaMask、Phantom、Rabby……）跑在你的设备上，私钥只在你这里。",
    censor: "能拦下或警告（如“疑似钓鱼”），但不能替你签名；换个钱包就能绕过。",
    fails: "模拟显示“交易可能失败”，或你看不懂要签的内容而拒签。",
  },
  {
    id: "rpc", name: "RPC 节点", short: "把交易交给网络", onchain: false,
    who: "钱包默认连接的节点服务商（Infura、Alchemy、QuickNode 等），也可以换成自己的节点。",
    censor: "能拒绝转发某些地址或地区的交易。",
    fails: "点了确认却报“发送失败”或一直超时。",
  },
  {
    id: "mempool", name: "内存池 / 私有通道", short: "排队等打包", onchain: false,
    who: "公开内存池由全网节点各存一份；私有通道（如 Flashbots Protect）由服务商运营（第 12 章）。",
    censor: "私有通道可以不转发；公开内存池里谁都看得见你的交易，可能被夹（12.2 节）。",
    fails: "交易长时间“待处理”，或成交价比预期差。",
  },
  {
    id: "builder", name: "建块者与出块者", short: "把交易放进区块", onchain: false,
    who: "专业建块者挑交易、排顺序，再由当值验证者提议区块（12.3、12.4 节）。",
    censor: "能跳过你的交易，但只要还有不过滤的出块者，通常只是晚几个区块（12.5 节）。",
    fails: "比平时多等几个区块才上链。",
  },
  {
    id: "contracts", name: "合约执行", short: "路由 → 代币 → 池子", onchain: true,
    who: "没有运营者：代码已部署在链上，全网节点都按同样的规则执行。",
    censor: "只有合约自己写的规则能拦你，例如 USDC 合约的黑名单、滑点检查。",
    fails: "回滚（revert）：所有改动撤销，但手续费照扣。",
  },
  {
    id: "events", name: "回执与事件日志", short: "链上的“小票”", onchain: true,
    who: "每个节点执行后都会生成同样的回执和日志（10.5 节）。",
    censor: "不能。它是执行结果的一部分，所有节点都一样。",
    fails: "回执 status = 0，没有 Swap 事件。",
  },
  {
    id: "indexer", name: "索引器", short: "把日志整理成数据库", onchain: false,
    who: "前端公司的后端、区块浏览器、The Graph 这样的索引网络。",
    censor: "能隐藏或延迟显示，但改不了链上结果。",
    fails: "数据落后或宕机：链上已成功，页面却没更新。",
  },
  {
    id: "display", name: "前端显示结果", short: "你看到“成功”", onchain: false,
    who: "又回到前端和钱包：它们读 RPC 和索引器，把结果展示给你。",
    censor: "能少显示、晚显示。",
    fails: "余额没变、显示“处理中”，或显示失败。",
  },
];

export const SCENARIOS: { id: ScenarioId; label: string; desc: string }[] = [
  { id: "normal", label: "一切正常", desc: "100 USDC 换 ETH，报价后价格只动了 0.2%，在 0.5% 的滑点容忍度之内。" },
  { id: "frontend", label: "前端被封", desc: "你所在的地区或你的地址被前端屏蔽，或者网站被下架。" },
  { id: "rpc", label: "RPC 拒绝", desc: "钱包默认的节点服务商拒绝转发这笔交易。" },
  { id: "censor", label: "建块者过滤", desc: "当前几个区块的建块者过滤这类交易。" },
  { id: "slippage", label: "滑点超限回滚", desc: "签名后、上链前价格对你不利地变了 1%，超过 0.5% 的容忍度。" },
  { id: "indexer", label: "索引器宕机", desc: "交易在链上成功了，但前端依赖的索引服务停了。" },
];

export const PRESET_INPUTS: Record<ScenarioId, Inputs> = {
  normal: { amount: 100, slippage: 0.5, move: 0.2 },
  frontend: { amount: 100, slippage: 0.5, move: 0.2 },
  rpc: { amount: 100, slippage: 0.5, move: 0.2 },
  censor: { amount: 100, slippage: 0.5, move: 0.2 },
  slippage: { amount: 100, slippage: 0.5, move: 1 },
  indexer: { amount: 100, slippage: 0.5, move: 0.2 },
};

/** 报价、最少可得与实际可得。move > 0 表示对你不利（能换到的 ETH 变少）。 */
export function quote(inp: Inputs) {
  const quoteOut = (inp.amount * (1 - FEE)) / PRICE;
  const minOut = quoteOut * (1 - inp.slippage / 100);
  const actualOut = quoteOut * (1 - inp.move / 100);
  return { quoteOut, minOut, actualOut, reverts: actualOut < minOut };
}

export type StepResult = { id: StepId; status: Status; note: string };
export type Call = { name: string; status: Status; note: string };
export type Outcome = { onchain: boolean; swapped: boolean; gasPaid: boolean; summary: string; bypass: string[] };

const eth = (v: number) =>
  `${v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : v.toLocaleString("en-US", { maximumSignificantDigits: 6 })} ETH`;

export function journey(sc: ScenarioId, inp: Inputs): { steps: StepResult[]; calls: Call[]; outcome: Outcome; q: ReturnType<typeof quote> } {
  const q = quote(inp);
  const amt = inp.amount.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const steps: StepResult[] = [];
  const push = (id: StepId, status: Status, note: string) => steps.push({ id, status, note });
  const skipRest = () => {
    for (const s of STEPS.slice(steps.length)) push(s.id, "skip", "没走到这一步。");
  };

  // ① 前端
  if (sc === "frontend") {
    push("frontend", "fail", "网页提示“该地址/地区受限”，Swap 按钮点不了。交易根本没有生成。");
    skipRest();
    return {
      steps, calls: [], q,
      outcome: {
        onchain: false, swapped: false, gasPaid: false,
        summary: "什么都没发生：没有交易、没扣手续费。协议的合约和池子里的钱照常运行，被挡住的只是这一个网页。",
        bypass: [
          "换一个前端：别的团队做的开源前端、IPFS 上的镜像、聚合器（1inch、CoW Swap、Jupiter 等）都能调用同一组合约。",
          "在区块浏览器（如 Etherscan 的 Write Contract 页面）里直接调用路由合约的函数（要会填参数）。",
          "你已经存进合约的资产不受影响，随时能用上面两种方式取出。",
        ],
      },
    };
  }
  push("frontend", "ok", `前端向路由合约要报价：${amt} USDC 约换 ${eth(q.quoteOut)}，按 ${inp.slippage}% 容忍度算出“最少可得” ${eth(q.minOut)}，生成调用数据。`);

  // ② 钱包
  push("wallet", "ok", "钱包把调用数据装进交易（nonce、gas 上限、费用），先在本地模拟一遍，显示“预计得到”，你确认后用私钥签名。");

  // ③ RPC
  if (sc === "rpc") {
    push("rpc", "fail", "节点服务商拒绝转发（或对你的地区不提供服务）。交易签好了，但没进网络。");
    skipRest();
    return {
      steps, calls: [], q,
      outcome: {
        onchain: false, swapped: false, gasPaid: false,
        summary: "交易没上链，也没扣费。签好的交易还在钱包里，换一条路就能发出去。",
        bypass: [
          "在钱包设置里换一个 RPC（别的服务商或公共节点）。",
          "自己运行一个节点，直接接入点对点网络。",
          "用私有交易通道（如 Flashbots Protect）提交：它本身也是一种 RPC。",
        ],
      },
    };
  }
  push("rpc", "ok", "RPC 节点检查格式、签名和余额，把交易转发出去。");

  // ④ 内存池
  push("mempool", "ok", "交易进入内存池排队（如果走私有通道，就直接交给建块者，别人看不见）。");

  // ⑤ 建块者
  if (sc === "censor") push("builder", "delay", "前几个区块的建块者过滤了这笔交易；几个区块后，一个不过滤的出块者把它打包了。");
  else push("builder", "ok", "建块者把它放进区块，当值验证者提议这个区块。");

  // ⑥ 合约执行
  const reverts = q.reverts;
  const calls: Call[] = [
    { name: "路由合约：算能换多少", status: "ok", note: `读池子的储备，算出这一刻能换到 ${eth(q.actualOut)}。` },
    reverts
      ? { name: "路由合约：检查最少可得", status: "fail", note: `${eth(q.actualOut)} < 最少可得 ${eth(q.minOut)}，执行 REVERT。` }
      : { name: "路由合约：检查最少可得", status: "ok", note: `${eth(q.actualOut)} ≥ 最少可得 ${eth(q.minOut)}，继续。` },
    { name: "USDC 合约：transferFrom", status: reverts ? "skip" : "ok", note: reverts ? "没执行。" : `把你的 ${amt} USDC 转进池子（靠你之前给路由的授权，10.6 节）。` },
    { name: "池子合约：swap", status: reverts ? "skip" : "ok", note: reverts ? "没执行。" : `按恒定乘积公式付出 ${eth(q.actualOut)}，更新储备（第 20 章）。` },
    { name: "发出事件", status: reverts ? "skip" : "ok", note: reverts ? "没有事件。" : "USDC 的 Transfer、池子的 Swap 等事件写进日志。" },
  ];
  if (reverts) {
    push("contracts", "fail", "路由合约发现实际能换到的少于“最少可得”，整笔交易回滚：没有一个代币动过。");
    push("events", "warn", "回执 status = 0（失败），没有 Swap 事件；交易本身仍然在区块里，手续费照扣。");
    push("indexer", "ok", "索引器如实记录：这笔交易失败了。");
    push("display", "warn", "前端和钱包显示“交易失败”；你的 USDC 还在，只少了一点手续费。");
    return {
      steps, calls, q,
      outcome: {
        onchain: true, swapped: false, gasPaid: true,
        summary: `价格对你不利地变了 ${inp.move}%，超过你设的 ${inp.slippage}% 容忍度，合约拒绝成交。这是保护，不是故障：没有它，你会按更差的价格成交。`,
        bypass: [
          "重新报价再发一次。",
          "把滑点容忍度调高一点，但不要随手设很大：公开内存池里，容忍度就是夹子机器人能拿走的上限（12.6 节）。",
          "大额交易走私有通道或意图类协议，减少被抢跑的机会。",
        ],
      },
    };
  }
  push("contracts", "ok", `路由 → USDC 合约 → 池子合约，一串调用全部成功：你付出 ${amt} USDC，得到 ${eth(q.actualOut)}。`);
  push("events", "ok", "回执 status = 1，日志里有 Transfer 和 Swap 事件。");

  // ⑧ 索引器
  if (sc === "indexer") {
    push("indexer", "fail", "索引服务宕机或严重落后，没读到这笔交易的日志。");
    push("display", "warn", "页面上余额没变、交易历史里看不到，但钱其实已经到账。");
    return {
      steps, calls, q,
      outcome: {
        onchain: true, swapped: true, gasPaid: true,
        summary: "链上已经成交，只是“显示层”没跟上。索引器坏了改不了链上的结果。",
        bypass: [
          "在区块浏览器里按你的地址或交易查回执。",
          "让钱包直接向 RPC 读代币合约里的余额（多数钱包本来就这样做）。",
          "不要因为“没显示”就重复下单。",
        ],
      },
    };
  }
  push("indexer", "ok", "索引器读到 Swap 事件，更新你的交易历史和池子的成交数据。");
  push("display", "ok", `前端显示“兑换成功”，钱包余额里多了 ${eth(q.actualOut)}。`);
  return {
    steps, calls, q,
    outcome: {
      onchain: true, swapped: true, gasPaid: true,
      summary: sc === "censor"
        ? "成交了，只是晚了几个区块。单个建块者的过滤能拖延你，很难永远挡住你。"
        : "九个环节全部正常。注意其中只有“合约执行”和“回执”在链上，其余全是链下的软件和公司。",
      bypass: sc === "censor"
        ? ["耐心等几个区块；或提高小费，让更多出块者愿意打包。", "必要时换用不过滤的私有通道提交。"]
        : [],
    },
  };
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

/** 解析一个数（允许负号、小数、千分位逗号），并检查范围。 */
export function parseNum(text: string, min: number, max: number, name: string): Parsed {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填一个数（如 0.5）。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min.toLocaleString("en-US")} 到 ${max.toLocaleString("en-US")} 之间。` };
  return { ok: true, value: v };
}
