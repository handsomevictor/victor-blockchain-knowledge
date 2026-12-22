// dApp 全链路演练：前端、钱包、RPC、合约、索引器之间谁给谁发了什么，要不要签名、要不要付手续费；
// 以及出故障时链上发生了什么、页面该怎么处理。纯状态机，全部是示意，不连网。
// 金额单位：gwei（整数）。手续费按 28.3 节实测的 gas 取整、每单位 gas 1 gwei 假设。

export const ETH = 1_000_000_000;
export const FEE = { deposit: 67_000, withdraw: 40_000, outOfGas: 30_000, revert: 24_000, steal: 21_000 };

export type NodeId = "user" | "page" | "wallet" | "rpc" | "chain" | "indexer";
export const NODES: Record<NodeId, { name: string; sub: string }> = {
  user: { name: "你", sub: "看和点" },
  page: { name: "前端", sub: "网页" },
  wallet: { name: "钱包", sub: "拿着私钥" },
  rpc: { name: "RPC 节点", sub: "读链、转发" },
  chain: { name: "合约（链上）", sub: "真正的账本" },
  indexer: { name: "索引器", sub: "整理历史" },
};

export type Action = "connect" | "read" | "deposit" | "withdraw";
export const ACTIONS: { id: Action; label: string }[] = [
  { id: "connect", label: "① 连接钱包" },
  { id: "read", label: "② 读余额" },
  { id: "deposit", label: "③ 存入" },
  { id: "withdraw", label: "④ 取回" },
];

export type Fault = "none" | "stale" | "reject" | "gas" | "revert" | "reorg" | "tamper";
export const FAULTS: { id: Fault; label: string; desc: string }[] = [
  { id: "none", label: "一切正常", desc: "每一块都按规矩办事。" },
  { id: "stale", label: "RPC 返回旧数据", desc: "你连到的节点落后了几个区块。" },
  { id: "reject", label: "用户拒签", desc: "钱包弹窗出来了，你点了“拒绝”。" },
  { id: "gas", label: "gas 不足", desc: "gas 上限设得太低，合约跑到一半就用光。" },
  { id: "revert", label: "合约回滚", desc: "模拟时还能成功，等上链时条件已经变了。" },
  { id: "reorg", label: "重组", desc: "装着你交易的区块，被另一条分支取代。" },
  { id: "tamper", label: "前端被篡改", desc: "页面写的是一回事，发给钱包的是另一回事。" },
];

export type Step = { from: NodeId; to: NodeId; text: string; sign?: "tx" | "msg"; gas?: number; chain?: boolean; bad?: boolean };
type Pair = { wallet: number; mine: number };
export type World = {
  connected: boolean;
  wallet: number; // 链上真实：钱包里的 ETH
  mine: number; // 链上真实：存钱罐里你名下的份额
  prev: Pair | null; // 上一笔交易之前的样子，落后的节点会返回它
  page: { wallet: number | null; mine: number | null }; // 页面上显示的
};
export type Status = "ok" | "warn" | "fail" | "lost" | "blocked";
/** ui 那句话是说给谁的：给做界面的人，还是给用户。由产生结果的那次运行决定，之后再切换故障不影响它。 */
export type UiLabel = "界面该怎么做" | "记住";
type Draft = Omit<Run, "uiLabel">;
export type Run = { steps: Step[]; world: World; status: Status; title: string; ui: string; uiLabel: UiLabel; paid: number; lost: number; note: string };

export const start = (): World => ({ connected: false, wallet: 2 * ETH, mine: 0, prev: null, page: { wallet: null, mine: null } });

export function fmt(gwei: number): string {
  const frac = (gwei % ETH).toString().padStart(9, "0").replace(/0+$/, "");
  return `${Math.floor(gwei / ETH).toLocaleString("en-US")}${frac ? "." + frac : ""} ETH`;
}

const MATTERS: Record<Fault, Action[]> = {
  none: ["connect", "read", "deposit", "withdraw"],
  stale: ["read", "deposit", "withdraw"],
  reject: ["connect", "deposit", "withdraw"],
  gas: ["deposit", "withdraw"],
  revert: ["withdraw"],
  reorg: ["deposit", "withdraw"],
  tamper: ["connect", "read", "deposit", "withdraw"],
};
export const applies = (a: Action, f: Fault) => MATTERS[f].includes(a);

const WHY_NOT: Partial<Record<Fault, string>> = {
  stale: "连接只在前端和钱包之间进行，用不到节点。",
  reject: "读余额不用钱包同意，没有弹窗可拒。",
  gas: "这一步不发交易，用不到 gas。",
  revert: "这份合约里，只有“取回”会因为条件变了而被拒绝。",
  reorg: "这一步没有交易上链，也就没有可重组的东西。",
};

/** 被篡改的页面最多能让你转走多少：钱包余额减去这笔转账的手续费。 */
export const stealable = (w: World) => Math.max(0, w.wallet - FEE.steal);

export function run(w: World, a: Action, amount: number, fault: Fault, careful: boolean): Run {
  const f: Fault = applies(a, fault) ? fault : "none";
  const d: Draft = a === "connect" ? connect(w, f, careful) : !w.connected ? idle(w, "请先连接钱包：页面还不知道你的地址。", "没连接时，“存入”“取回”按钮应当是灰的。") : a === "read" ? read(w, f) : write(w, a, amount, f, careful);
  const r: Run = { ...d, uiLabel: f === "tamper" && d.steps.length > 0 ? "记住" : "界面该怎么做" };
  if (f !== fault && r.steps.length > 0) {
    r.note = `“${FAULTS.find((x) => x.id === fault)!.label}”对“${ACTIONS.find((x) => x.id === a)!.label.slice(2)}”没有影响：${WHY_NOT[fault]}`;
  }
  return r;
}

const idle = (world: World, title: string, ui: string): Draft => ({ steps: [], world, status: "blocked", title, ui, paid: 0, lost: 0, note: "" });
const real = (w: Pair): Pair => ({ wallet: w.wallet, mine: w.mine });

function connect(w: World, f: Fault, careful: boolean): Draft {
  if (w.connected) return idle(w, "已经连接过了。", "显示缩写的地址和“断开”按钮。断开只是页面忘掉你，不会撤销任何代币授权。");
  const steps: Step[] = [
    { from: "user", to: "page", text: "点“连接钱包”" },
    { from: "page", to: "wallet", text: "请求 eth_requestAccounts：请告诉我用户的地址" },
    { from: "wallet", to: "user", text: "弹窗：允许这个网站看到你的地址吗？" },
  ];
  const base = { paid: 0, lost: 0, note: "" };
  if (f === "reject") {
    steps.push({ from: "user", to: "wallet", text: "点“拒绝”", bad: true }, { from: "wallet", to: "page", text: "返回错误码 4001（用户拒绝）", bad: true });
    return { ...base, steps, world: w, status: "warn", title: "你在钱包里点了拒绝：没有连接，也没花钱。", ui: "安静地回到“未连接”，留着按钮让人再点。不要自动反复弹窗。" };
  }
  steps.push({ from: "user", to: "wallet", text: "点“同意”（不是签名）" }, { from: "wallet", to: "page", text: "返回地址和当前是哪条链" });
  const world = { ...w, connected: true };
  if (f === "tamper") {
    steps.push({ from: "page", to: "wallet", text: "紧接着请求签一条消息，页面上写“登录验证”，内容其实是代币授权", bad: true }, { from: "wallet", to: "user", text: "弹窗显示真实内容：Permit，被授权者是陌生地址", bad: true });
    if (careful) {
      steps.push({ from: "user", to: "wallet", text: "看出不对，点“拒绝”" });
      return { ...base, steps, world, status: "ok", title: "连接成功，紧跟着冒出来的签名请求被你拒绝了：没有损失。", ui: "页面已经不可信，靠它提醒你没有用。真正的防线是钱包弹窗，和你自己。" };
    }
    steps.push({ from: "user", to: "wallet", text: "没细看，签了", sign: "msg", bad: true }, { from: "wallet", to: "page", text: "把签名交给页面，页面转手交给攻击者", bad: true });
    return { ...base, steps, world, status: "lost", title: "连接本身没事，但你签了紧跟着的那条消息：它可能是代币授权，对方随时能拿去用。", ui: "签名不上链、不花手续费，所以钱包余额毫无变化，最容易被忽略。应当马上去撤销对应的授权。" };
  }
  return { ...base, steps, world, status: "ok", title: "已连接：页面多知道的只有你的地址，连接本身动不了你的钱。", ui: "显示缩写的地址和所在的链；链不对，就提示切换网络。" };
}

function read(w: World, f: Fault): Draft {
  const steps: Step[] = [
    { from: "user", to: "page", text: "打开页面，或点“刷新”" },
    { from: "page", to: "rpc", text: "eth_getBalance 查钱包；eth_call 调 balanceOf(你的地址)" },
  ];
  const base = { paid: 0, lost: 0, note: "" };
  if (f === "stale") {
    const old = w.prev ?? real(w);
    steps.push({ from: "rpc", to: "page", text: "返回几个区块之前的数字", bad: true }, { from: "page", to: "user", text: `显示：钱包 ${fmt(old.wallet)}，罐子里 ${fmt(old.mine)}`, bad: !!w.prev });
    return {
      ...base, steps, world: { ...w, page: old }, status: "warn",
      title: w.prev ? "页面显示的是旧数字：这个节点落后了几个区块。" : "节点落后了几个区块，但这期间你的余额没变过，数字碰巧还是对的。",
      ui: "标出“数据截至第几个区块”；区块号比上次还旧，就换一个节点重读。",
    };
  }
  if (f === "tamper") {
    const fake = { wallet: w.wallet, mine: w.mine + 10 * ETH };
    steps.push({ from: "rpc", to: "page", text: `返回真实数字：罐子里 ${fmt(w.mine)}` }, { from: "page", to: "user", text: `显示编造的数字：罐子里 ${fmt(fake.mine)}`, bad: true });
    return { ...base, steps, world: { ...w, page: fake }, status: "warn", title: "页面多写了 10 ETH：网页上的数字，想写什么就能写什么。", ui: "用户能做的是换一个来源核对：在区块浏览器里直接查合约的 balanceOf。" };
  }
  steps.push({ from: "rpc", to: "page", text: "在节点自己保存的账本上试算，返回结果；不广播、不收费" }, { from: "page", to: "user", text: `显示：钱包 ${fmt(w.wallet)}，罐子里 ${fmt(w.mine)}` });
  return { ...base, steps, world: { ...w, page: real(w) }, status: "ok", title: "读到了：不用签名，不花钱。", ui: "把 wei 换算成 ETH 再显示，并记下这是第几个区块的数字。" };
}

function write(w: World, a: "deposit" | "withdraw", amount: number, f: Fault, careful: boolean): Draft {
  const dep = a === "deposit";
  const verb = dep ? "存入" : "取回";
  const click: Step = { from: "user", to: "page", text: `填 ${fmt(amount)}，点“${verb}”` };
  const base = { paid: 0, lost: 0, note: "" };

  if (f === "tamper") {
    const steps: Step[] = [
      click,
      { from: "page", to: "wallet", text: `页面写着“${verb} ${fmt(amount)}”，请求的却是另一笔：把钱包里的 ETH 转给陌生地址`, bad: true },
      { from: "wallet", to: "user", text: `弹窗显示真实内容：转出 ${fmt(stealable(w))}，收款方是陌生地址`, bad: true },
    ];
    if (careful) {
      steps.push({ from: "user", to: "wallet", text: "发现收款方和金额都不对，点“拒绝”" });
      return { ...base, steps, world: w, status: "ok", title: "你看出弹窗和页面写的不一样，拒绝了：一分没丢。", ui: "页面已经不可信。对用户来说，钱包弹窗里的收款方、金额和函数名才算数。" };
    }
    const lost = stealable(w);
    if (lost === 0) return { ...base, steps, world: w, status: "warn", title: "钱包里的 ETH 连手续费都不够，这笔恶意转账也发不出去。", ui: "这是运气，不是防护。" };
    steps.push(
      { from: "user", to: "wallet", text: "没看弹窗，点了“确认”", sign: "tx", bad: true },
      { from: "wallet", to: "rpc", text: "广播已签名的交易", bad: true },
      { from: "rpc", to: "chain", text: `上链：${fmt(lost)} 转给陌生地址。存钱罐合约根本没有被调用`, gas: FEE.steal, chain: true, bad: true },
      { from: "page", to: "user", text: `页面照样显示“${verb}成功”`, bad: true },
    );
    const d = dep ? -amount : amount;
    return {
      ...base, steps, status: "lost", paid: FEE.steal, lost,
      world: { ...w, wallet: 0, prev: real(w), page: { wallet: Math.max(0, w.wallet + d), mine: Math.max(0, w.mine - d) } },
      title: `没看弹窗就点了确认：钱包里的 ${fmt(lost)} 转给了陌生地址。存钱罐里的 ${fmt(w.mine)} 还在。`,
      ui: "合约只认“谁名下的钱”，篡改网页动不了它；网页能骗走的，是你亲手签出去的那部分。",
    };
  }

  // 正常前端：先模拟
  const steps: Step[] = [click, { from: "page", to: "rpc", text: `先模拟：用 eth_call 试跑一遍 ${a}，再估计要多少 gas` }];
  const stop = (reason: string, ui = "把合约的错误翻译成人话，直接写在输入框旁边。"): Draft => {
    steps.push({ from: "rpc", to: "page", text: "模拟结果：会失败", bad: true }, { from: "page", to: "user", text: "按钮旁边显示原因，不弹钱包" });
    return { ...base, steps, world: w, status: "blocked", title: `${reason}没有弹窗，没有花钱。`, ui };
  };
  const fee = dep ? FEE.deposit : FEE.withdraw;
  const need = fee + (f === "revert" ? FEE.revert : 0);
  if (amount === 0) return stop("模拟就失败了：合约会用 ZeroAmount 拒绝金额 0。");
  if (dep && amount + need > w.wallet) return stop(`钱包里的 ETH 不够：除了 ${fmt(amount)} 本金，还要留出手续费。`, "提前算好本金加手续费，不够就把按钮变灰并说明。");
  if (!dep && amount > w.mine) return stop(`模拟就失败了：你名下只有 ${fmt(w.mine)}，合约会用 NotEnough 拒绝。`);
  if (!dep && need > w.wallet) return stop("钱包里的 ETH 不够付手续费：取回自己的钱也要付 gas。", "提前算好手续费，不够就把按钮变灰并说明。");

  steps.push(
    { from: "rpc", to: "page", text: `模拟结果：会成功，大约 ${(fee).toLocaleString("en-US")} gas` },
    { from: "page", to: "wallet", text: `请求 eth_sendTransaction：调用存钱罐的 ${a}${dep ? `，附带 ${fmt(amount)}` : `，参数 ${fmt(amount)}`}` },
    { from: "wallet", to: "user", text: "弹窗：合约地址、函数、金额、预计手续费" },
  );
  if (f === "reject") {
    steps.push({ from: "user", to: "wallet", text: "点“拒绝”", bad: true }, { from: "wallet", to: "page", text: "返回错误码 4001（用户拒绝）", bad: true });
    return { ...base, steps, world: w, status: "warn", title: "你在钱包里点了拒绝：什么都没发出去，也没花钱。", ui: "这不是错误。恢复按钮，写一句“已取消”，保留填好的金额。" };
  }
  steps.push(
    { from: "user", to: "wallet", text: f === "gas" ? "把 gas 上限改成 30,000，点“确认”" : "点“确认”，钱包用私钥签名", sign: "tx", bad: f === "gas" },
    { from: "wallet", to: "rpc", text: "把签好的交易交给节点广播" },
  );

  if (f === "gas") {
    steps.push(
      { from: "rpc", to: "chain", text: "合约执行到一半，gas 用光，改动全部撤销", gas: FEE.outOfGas, chain: true, bad: true },
      { from: "chain", to: "rpc", text: "回执：status = 0，没有事件", bad: true },
      { from: "rpc", to: "page", text: "页面读到失败的回执，重新读余额" },
    );
    const world = { ...w, wallet: w.wallet - FEE.outOfGas, prev: real(w) };
    return { ...base, steps, paid: FEE.outOfGas, status: "fail", world: { ...world, page: real(world) }, title: `上链了，但失败：gas 上限太低，中途用光。改动全部撤销，${fmt(FEE.outOfGas)} 手续费照扣。`, ui: "写清楚“交易失败，存款没有变，手续费已扣”，并建议用钱包估的上限重试。" };
  }
  if (f === "revert") {
    steps.push(
      { from: "wallet", to: "chain", text: `你的另一台设备早一步发出的取款先执行了：${fmt(w.mine)} 全部取走`, bad: true },
      { from: "rpc", to: "chain", text: "轮到这一笔：名下已经是 0，合约用 NotEnough 回滚", gas: FEE.revert, chain: true, bad: true },
      { from: "chain", to: "rpc", text: "回执：status = 0，没有事件", bad: true },
      { from: "rpc", to: "page", text: "页面读到失败的回执，重新读余额" },
    );
    const world = { ...w, wallet: w.wallet + w.mine - FEE.withdraw - FEE.revert, mine: 0, prev: real(w) };
    return { ...base, steps, paid: FEE.revert, status: "fail", world: { ...world, page: real(world) }, title: `上链了，但被合约回滚（NotEnough）：模拟之后，另一台设备先把 ${fmt(w.mine)} 取走了。这一笔白付 ${fmt(FEE.revert)} 手续费。`, ui: "模拟成功不等于上链成功。以回执为准，把回滚原因翻译出来，再刷新余额。" };
  }

  const d = dep ? amount : -amount;
  const world: World = { ...w, wallet: w.wallet - d - fee, mine: w.mine + d, prev: real(w) };
  steps.push(
    { from: "rpc", to: "chain", text: `进入区块，全网执行 ${a}：你名下变成 ${fmt(world.mine)}`, gas: fee, chain: true },
    { from: "chain", to: "rpc", text: `回执：status = 1，事件 ${dep ? "Deposited" : "Withdrawn"}` },
    { from: "chain", to: "indexer", text: "索引器读到事件，记进历史" },
  );
  if (f === "reorg") {
    steps.push(
      { from: "rpc", to: "page", text: "页面显示“成功（1 个确认）”" },
      { from: "chain", to: "rpc", text: "那个区块被另一条分支取代，交易退回排队", bad: true },
      { from: "chain", to: "indexer", text: "索引器撤销刚才那一条历史", bad: true },
      { from: "rpc", to: "page", text: "回执查不到了，页面改回“等待确认”", bad: true },
      { from: "rpc", to: "chain", text: "同一笔交易在新分支上重新进块（不用再签名，也只付一次手续费）", chain: true },
      { from: "chain", to: "indexer", text: "索引器重新记上" },
    );
  }
  if (f === "stale") {
    steps.push({ from: "rpc", to: "page", text: "页面重新读余额，这次碰到落后的节点，返回旧数字", bad: true }, { from: "page", to: "user", text: `仍然显示：罐子里 ${fmt(w.mine)}`, bad: true });
    return { ...base, steps, paid: fee, status: "warn", world: { ...world, page: real(w) }, title: "链上已经成功，页面却还是旧数字：重新读余额时碰到了落后的节点。", ui: "回执里有区块号。读余额时指定“至少这个区块”，读不到就等一等，不要让人以为没成功而再点一次。" };
  }
  steps.push({ from: "rpc", to: "page", text: "读到回执后，重新读余额" }, { from: "page", to: "user", text: `显示：${verb}成功，罐子里 ${fmt(world.mine)}` });
  const done = `${verb} ${fmt(amount)}，另付手续费 ${fmt(fee)}。`;
  return {
    ...base, steps, paid: fee, status: f === "reorg" ? "warn" : "ok", world: { ...world, page: real(world) },
    title: f === "reorg" ? `绕了一圈，最后还是成功：${done}` : `成功：${done}`,
    ui: f === "reorg" ? "1 个确认先写“已打包，等待最终确认”；大额或要放行别的东西时，等到最终确认再当真。" : "先写“已打包”，最终确认后再写“完成”，并给出区块浏览器链接。",
  };
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };
export function parseAmount(text: string): Parsed {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "") return { ok: false, error: "请填金额，例如 0.5。" };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: "金额要填一个不小于 0 的数，例如 0.5。" };
  const [a, b = ""] = t.split(".");
  if (b.length > 6) return { ok: false, error: "这里最多支持 6 位小数。" };
  const v = Number(a) * ETH + Number(b.padEnd(9, "0"));
  if (v > 1000 * ETH) return { ok: false, error: "太大了，请填 1000 以内的数。" };
  return { ok: true, value: v };
}
