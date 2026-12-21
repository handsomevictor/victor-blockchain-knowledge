// 跨链方式模拟器的纯逻辑。
// 两条链 A（源链）和 B（目标链），一种资产 X（例如 USDC）。四种跨链方式：
//   lockmint 锁定-铸造：A 链桥合约锁住真币，B 链铸出“包装币”（提货单）。
//   burnmint 销毁-铸造：发行方在两条链上都能原生发行；A 链销毁，B 链重新铸造（如 CCTP）。
//   pool     流动性池：两条链各有一个池子；A 池收钱，B 池付钱。
//   intent   意图/求解者：你把钱存进 A 链托管合约，求解者先用自己的钱在 B 链付给你，事后从托管合约拿回。
// 每一步记录两条链上每一方的余额、“在路上”的金额，以及两个检查量：
//   total    真实资产合计（守恒量，见各模式的说明）
//   unbacked 没有真资产支撑的凭证（包装币、超发的币、LP 份额里被掏空的部分）
// 正常路径：total 每一步不变、unbacked 恒为 0。出事路径：unbacked 等于凭空多出来的那部分。

export type Mode = "lockmint" | "burnmint" | "pool" | "intent";
export type ScenarioId = "normal" | "forge" | "stall" | "drain" | "nofill" | "nosettle";

export type Params = {
  amount: number; // 你要跨的数量 u
  existing: number; // 已有规模 E：其他人已经跨过去的量 / A 池深度 / 求解者在 B 链的库存
  forged: number; // 攻击者伪造的数量 F
  poolB: number; // B 池深度
  fee: number; // 流动性池或求解者收取的费率（如 0.001 = 0.1%）
};

export const DEFAULTS: Params = { amount: 100, existing: 1000, forged: 500, poolB: 1000, fee: 0.001 };

export type Balances = Record<string, number>;
export type Step = {
  title: string;
  desc: string;
  a: Balances; // A 链上各方余额（lockmint 时全是原生币）
  b: Balances; // B 链上各方余额（lockmint 时全是包装币）
  pending: number; // 已在源链付出、还没在目标链到账的数量
  msg?: string; // 链间传递的消息
  alert?: boolean; // 出事的一步
  total: number;
  unbacked: number;
};
export type Loss = { who: string; amount: number; note: string }; // amount < 0 表示赚了
export type Result = { steps: Step[]; losses: Loss[]; verdict: string; tokenA: string; tokenB: string };

export const MODES: { id: Mode; label: string; short: string }[] = [
  { id: "lockmint", label: "锁定-铸造", short: "包装币" },
  { id: "burnmint", label: "销毁-铸造", short: "如 CCTP" },
  { id: "pool", label: "流动性池", short: "两边各一个池" },
  { id: "intent", label: "意图 / 求解者", short: "先垫付后结算" },
];

export const SCENARIOS: Record<Mode, { id: ScenarioId; label: string }[]> = {
  lockmint: [
    { id: "normal", label: "正常" },
    { id: "forge", label: "签名者被攻破，伪造消息" },
    { id: "stall", label: "签名者离线，消息卡住" },
  ],
  burnmint: [
    { id: "normal", label: "正常" },
    { id: "forge", label: "证明密钥被盗，凭空铸币" },
    { id: "stall", label: "证明服务停摆" },
  ],
  pool: [
    { id: "normal", label: "正常" },
    { id: "forge", label: "伪造消息掏空目标池" },
    { id: "drain", label: "目标池余额不够" },
  ],
  intent: [
    { id: "normal", label: "正常" },
    { id: "nofill", label: "没有求解者接单" },
    { id: "nosettle", label: "垫付后结算失败" },
  ],
};

const sum = (r: Balances) => Object.values(r).reduce((x, y) => x + y, 0);
const clone = (r: Balances): Balances => ({ ...r });

/** 逐步记录器：每次 push 时按模式算 total / unbacked。 */
function recorder(measure: (a: Balances, b: Balances, pending: number) => { total: number; unbacked: number }) {
  const steps: Step[] = [];
  return {
    steps,
    push(s: Omit<Step, "total" | "unbacked">) {
      const a = clone(s.a), b = clone(s.b);
      steps.push({ ...s, a, b, ...measure(a, b, s.pending) });
    },
  };
}

const ZERO: Loss[] = [{ who: "你", amount: 0, note: "到账，没有损失（只付了 gas 或手续费）。" }];

function lockmint(sc: ScenarioId, p: Params): Result {
  const { amount: u, existing: E, forged: F } = p;
  // A 链原生币从不离开 A 链：total = A 链合计；B 链包装币 + 在路上的 = 对桥合约的提货权
  const rec = recorder((a, b, pending) => ({ total: sum(a), unbacked: sum(b) + pending - (a["桥合约"] ?? 0) }));
  const base = { tokenA: "X（原生）", tokenB: "wX（包装币）" };
  if (sc === "forge") {
    const a: Balances = { 你: 0, 桥合约: E + u, 攻击者: 0 };
    const b: Balances = { 其他持有人: E, 你: u, 攻击者: 0 };
    rec.push({ title: "起点", desc: `你已经跨过来了：B 链上共有 ${E + u} 枚包装币，A 链桥合约锁着 ${E + u} 枚真币，一一对应。`, a, b, pending: 0 });
    rec.push({ title: "① 伪造消息", desc: "攻击者控制了足够多的签名者（或找到验证漏洞），签出一条假消息。A 链上其实什么也没锁。", a, b, pending: 0, msg: `“A 链锁了 ${F}，请给攻击者铸 ${F}”`, alert: true });
    b["攻击者"] = F;
    rec.push({ title: "② B 链照单铸币", desc: `B 链桥合约只认签名，验签通过，铸出 ${F} 枚包装币。这些包装币背后没有任何真币。`, a, b, pending: 0, alert: true });
    const r = Math.min(F, E + u);
    b["攻击者"] = F - r;
    a["桥合约"] = E + u - r;
    a["攻击者"] = r;
    rec.push({ title: "③ 赎回真币", desc: `攻击者把包装币桥回 A 链，从桥合约里取走 ${r} 枚真币${F > E + u ? "（桥里只有这么多）" : ""}。`, a, b, pending: 0, alert: true });
    const honest = E + u;
    return {
      ...base,
      steps: rec.steps,
      losses: [
        { who: "你", amount: (u * r) / honest, note: `按比例分摊；现实中常是“先赎先得”，后来的人可能一分拿不回。` },
        { who: "其他持有人", amount: (E * r) / honest, note: "同上。" },
        { who: "攻击者", amount: -r, note: "拿走 A 链桥合约里的真币。" },
      ],
      verdict: `损失落在**所有包装币持有人**身上：B 链上的 ${honest} 枚诚实包装币，背后只剩 ${honest - r} 枚真币（每枚值 ${((honest - r) / honest).toFixed(3)}）。包装币会立刻脱锚。`,
    };
  }
  const a: Balances = { 你: u, 桥合约: E };
  const b: Balances = { 其他持有人: E, 你: 0 };
  rec.push({ title: "起点", desc: `A 链桥合约已锁着 ${E} 枚真币，对应 B 链上其他人手里的 ${E} 枚包装币。`, a, b, pending: 0 });
  a["你"] = 0;
  a["桥合约"] = E + u;
  rec.push({ title: "① 锁定", desc: `你把 ${u} 枚 X 存进 A 链桥合约。合约锁住它，并发出一条消息。`, a, b, pending: u, msg: `“A 链锁了 ${u}，请给你铸 ${u}”` });
  if (sc === "stall") {
    rec.push({ title: "② 签不出来", desc: "太多签名者离线，凑不够门槛。消息没人签，B 链不会铸币。", a, b, pending: u, alert: true });
    rec.push({ title: "③ 卡住", desc: "你的币锁在 A 链桥里，B 链上没到账；其他人想把包装币赎回 A 链也不行（两个方向都停）。", a, b, pending: u, alert: true });
    return {
      ...base,
      steps: rec.steps,
      losses: [{ who: "你", amount: 0, note: "钱没丢，但取不出来，要等签名者恢复。" }],
      verdict: "这是**活性**故障：没有人亏钱，但所有人都被卡住。门槛设得越高，越容易卡（见下面的多签计算器）。",
    };
  }
  rec.push({ title: "② 签名确认", desc: "验证者（多签、守护者网络或轻客户端）确认 A 链上真的锁了，签名放行。", a, b, pending: u, msg: "签名：属实" });
  b["你"] = u;
  rec.push({ title: "③ 铸出包装币", desc: `B 链桥合约验过签名，给你铸 ${u} 枚包装币。现在 A 链锁着 ${E + u}，B 链流通 ${E + u}，一一对应。`, a, b, pending: 0 });
  return { ...base, steps: rec.steps, losses: ZERO, verdict: "真币始终没离开 A 链，你手里的包装币是一张“提货单”：它值不值钱，全看 A 链桥合约里的币还在不在。" };
}

function burnmint(sc: ScenarioId, p: Params): Result {
  const { amount: u, existing: E, forged: F } = p;
  const R = u + 2 * E; // 发行方的储备（链下），起点时等于两条链的总供应量
  const rec = recorder((a, b, pending) => {
    const total = sum(a) + sum(b) + pending;
    return { total, unbacked: total - R };
  });
  const base = { tokenA: "X（原生）", tokenB: "X（原生）" };
  if (sc === "forge") {
    const a: Balances = { 你: 0, 其他持有人: E };
    const b: Balances = { 其他持有人: E, 你: u, 攻击者: 0 };
    rec.push({ title: "起点", desc: `两条链上共 ${R} 枚 X，发行方的储备也是 ${R}，一一对应。`, a, b, pending: 0 });
    rec.push({ title: "① 伪造证明", desc: "攻击者偷到发行方的证明签名密钥（或找到验证漏洞），伪造一份“A 链销毁了”的证明。", a, b, pending: 0, msg: `“A 链销毁了 ${F}，请给攻击者铸 ${F}”`, alert: true });
    b["攻击者"] = F;
    rec.push({ title: "② 凭空铸币", desc: `B 链只认证明，铸出 ${F} 枚。它和真币长得一模一样，但储备里没有对应的钱。`, a, b, pending: 0, alert: true });
    rec.push({ title: "③ 后果", desc: `两条链上共 ${R + F} 枚，储备只有 ${R}。发行方若能及时冻结攻击者地址，可以止损；否则超发的币会被卖掉。`, a, b, pending: 0, alert: true });
    return {
      ...base,
      steps: rec.steps,
      losses: [
        { who: "发行方或全体持有人", amount: F, note: "发行方若照常 1:1 兑付，要自己补上；否则所有链上的持有人一起被稀释。" },
        { who: "攻击者", amount: -F, note: "凭空得到的币（若没被冻结）。" },
      ],
      verdict: `没有“包装币”可以脱锚，但整个币种被超发：每枚的储备支撑从 1 变成 ${(R / (R + F)).toFixed(3)}。风险不再局限于一座桥，而是落在**发行方**身上。`,
    };
  }
  const a: Balances = { 你: u, 其他持有人: E };
  const b: Balances = { 其他持有人: E, 你: 0 };
  rec.push({ title: "起点", desc: `两条链上共 ${R} 枚 X（都是发行方原生发行的），储备 ${R}。`, a, b, pending: 0 });
  a["你"] = 0;
  rec.push({ title: "① 销毁", desc: `你在 A 链把 ${u} 枚 X 交给发行方的合约**销毁**。A 链总供应量减少 ${u}。`, a, b, pending: u, msg: `“A 链销毁了 ${u}，请在 B 链给你铸 ${u}”` });
  if (sc === "stall") {
    rec.push({ title: "② 证明出不来", desc: "发行方的证明服务停摆，迟迟不签发证明。", a, b, pending: u, alert: true });
    rec.push({ title: "③ 等待", desc: "币已销毁、还没铸出。只要服务恢复，证明一出来就能在 B 链领取。", a, b, pending: u, alert: true });
    return {
      ...base,
      steps: rec.steps,
      losses: [{ who: "你", amount: 0, note: "钱没丢，但要等发行方恢复服务。" }],
      verdict: "活性完全依赖发行方：它不签，谁也跨不过去。好处是：它本来就是这个币的发行人，你持有这个币时已经在信任它。",
    };
  }
  rec.push({ title: "② 签发证明", desc: "发行方的证明服务看到销毁、等到足够的确认后，签发一份证明。", a, b, pending: u, msg: "证明：属实" });
  b["你"] = u;
  rec.push({ title: "③ 重新铸造", desc: `任何人把证明提交到 B 链，B 链合约验过后给你铸 ${u} 枚。两条链总供应量仍是 ${R}。`, a, b, pending: 0 });
  return { ...base, steps: rec.steps, losses: ZERO, verdict: "没有锁着的资金池，也就没有“包装币”：两边都是原生币。你信任的是发行方本身（它本来就能冻结、增发）。" };
}

function pool(sc: ScenarioId, p: Params): Result {
  const { amount: u, existing: E, forged: F, fee: f } = p;
  let lp = 0; // 流动性提供者应得的总额（份额）
  const rec = recorder((a, b, pending) => ({
    total: sum(a) + sum(b),
    unbacked: lp + pending - ((a["A 池"] ?? 0) + (b["B 池"] ?? 0)),
  }));
  const base = { tokenA: "X", tokenB: "X" };
  if (sc === "forge") {
    const PB = p.poolB;
    lp = E + PB;
    const a: Balances = { 你: u, "A 池": E };
    const b: Balances = { "B 池": PB, 攻击者: 0 };
    rec.push({ title: "起点", desc: `A 池 ${E}、B 池 ${PB}，都属于流动性提供者（LP）。`, a, b, pending: 0 });
    rec.push({ title: "① 伪造消息", desc: "攻击者攻破消息层（或利用验证漏洞），声称自己在 A 池存了钱。其实一分没存。", a, b, pending: 0, msg: `“A 池收到 ${F}，请 B 池付给攻击者”`, alert: true });
    const r = Math.min(F, PB);
    b["B 池"] = PB - r;
    b["攻击者"] = r;
    rec.push({ title: "② B 池照付", desc: `B 池只认消息，付出 ${r}${F > PB ? "（池里只有这么多）" : ""}。`, a, b, pending: 0, alert: true });
    rec.push({ title: "③ 后果", desc: `LP 的份额本该值 ${E + PB}，池子里只剩 ${E + PB - r}。之后想跨到 B 链的人，B 池也付不出钱。`, a, b, pending: 0, alert: true });
    return {
      ...base,
      steps: rec.steps,
      losses: [
        { who: "流动性提供者", amount: r, note: "池子里的钱被直接拿走。" },
        { who: "你", amount: 0, note: "你手里没有“包装币”，不受影响；但之后用这座桥可能取不到钱。" },
        { who: "攻击者", amount: -r, note: "从 B 池拿走的真币。" },
      ],
      verdict: "损失落在**流动性提供者**身上。用户手里拿的是 B 链的原生币，不会因为这座桥出事而脱锚。",
    };
  }
  const PB = sc === "drain" ? Math.min(p.poolB, u * 0.4) : p.poolB;
  lp = E + PB;
  const a: Balances = { 你: u, "A 池": E };
  const b: Balances = { "B 池": PB, 你: 0 };
  const out = u * (1 - f);
  rec.push({ title: "起点", desc: sc === "drain" ? `A 池 ${E}；B 池刚被别人取走一大笔，只剩 ${fmt(PB)}。` : `A 池 ${E}、B 池 ${PB}，都属于流动性提供者（LP）。`, a, b, pending: 0 });
  a["你"] = 0;
  a["A 池"] = E + u;
  lp += u * f;
  rec.push({ title: "① 存入 A 池", desc: `你把 ${u} 存进 A 链的池子（其中 ${fmt(u * f)} 是手续费，归 LP）。`, a, b, pending: out, msg: `“A 池收到 ${u}，请 B 池付给你 ${fmt(out)}”` });
  rec.push({ title: "② 传递消息", desc: "消息协议（验证网络）把“A 池收到钱”这件事告诉 B 链。", a, b, pending: out, msg: "签名：属实" });
  if (out > PB) {
    rec.push({ title: "③ 付不出", desc: `B 池只有 ${fmt(PB)}，不够付 ${fmt(out)}。你的转账排队等待：等有人往 B 池补钱（或有人反向跨回来），或者申请退款。`, a, b, pending: out, alert: true });
    return {
      ...base,
      steps: rec.steps,
      losses: [{ who: "你", amount: 0, note: "钱没丢，但要等 B 池有钱。" }],
      verdict: "流动性池模式的活性取决于目标池够不够深。好的前端会在你下单前就检查目标池余额，并报出更高的价格或拒单。",
    };
  }
  b["B 池"] = PB - out;
  b["你"] = out;
  rec.push({ title: "③ B 池付款", desc: `B 池付给你 ${fmt(out)}。两个池子合计多了 ${fmt(u * f)} 的手续费；两链总量不变。`, a, b, pending: 0 });
  return { ...base, steps: rec.steps, losses: ZERO, verdict: "你拿到的是 B 链上本来就有的原生币，没有新铸任何东西。代价是两边都要有人放钱（LP），池子会被单向流动抽干，需要用费率调节。" };
}

function intent(sc: ScenarioId, p: Params): Result {
  const { amount: u, existing: E, fee: f } = p;
  const rec = recorder((a, b) => ({ total: sum(a) + sum(b), unbacked: 0 }));
  const base = { tokenA: "X", tokenB: "X" };
  const out = u * (1 - f);
  const a: Balances = { 你: u, 托管合约: 0, 求解者: 0 };
  const b: Balances = { 求解者: E, 你: 0 };
  rec.push({ title: "起点", desc: `求解者（solver，也叫中继者）在 B 链上有 ${E} 的库存。`, a, b, pending: 0 });
  a["你"] = 0;
  a["托管合约"] = u;
  rec.push({ title: "① 下单并托管", desc: `你在 A 链把 ${u} 存进托管合约，写明“在 B 链给我 ${fmt(out)}，限时完成”。`, a, b, pending: 0, msg: `订单：“B 链给我 ${fmt(out)}”` });
  if (sc === "nofill" || out > E) {
    rec.push({ title: "② 没人接单", desc: out > E ? `求解者库存只有 ${E}，不够付 ${fmt(out)}。` : "报价太低、行情剧烈波动，求解者都不愿接。", a, b, pending: 0, alert: true });
    a["你"] = u;
    a["托管合约"] = 0;
    rec.push({ title: "③ 超时退款", desc: "过了期限，托管合约把钱退回给你（有的协议要你手动领取）。", a, b, pending: 0, alert: true });
    return {
      ...base,
      steps: rec.steps,
      losses: [{ who: "你", amount: 0, note: "钱退回 A 链，只损失了时间和 gas。" }],
      verdict: "意图模式最坏的“正常失败”是退款：你的钱一直在 A 链的托管合约里，没有交给任何中间人。",
    };
  }
  b["求解者"] = E - out;
  b["你"] = out;
  rec.push({ title: "② 求解者先垫付", desc: `求解者看到订单，在 B 链用**自己的钱**付给你 ${fmt(out)}。你几秒钟就到账了。`, a, b, pending: 0 });
  if (sc === "nosettle") {
    rec.push({ title: "③ 结算失败", desc: "结算层不认这笔垫付（证明出错、结算合约暂停或有漏洞），托管合约里的钱放不出来。", a, b, pending: 0, alert: true });
    rec.push({ title: "④ 求解者吃亏", desc: `你已经到账；求解者垫出的 ${fmt(out)} 暂时或永久拿不回。`, a, b, pending: 0, alert: true });
    return {
      ...base,
      steps: rec.steps,
      losses: [
        { who: "你", amount: 0, note: "你在第 ② 步就拿到了钱。" },
        { who: "求解者", amount: out, note: "结算风险由求解者承担。" },
      ],
      verdict: "意图模式把“结算要等多久、会不会出错”的风险从用户转给了求解者：求解者用自己的资本和对结算系统的判断换手续费。",
    };
  }
  rec.push({ title: "③ 证明已付款", desc: "结算层核实“求解者确实付了”（乐观验证加争议期，或消息协议），通常几分钟到几小时，批量进行。", a, b, pending: 0, msg: "证明：已付款" });
  a["托管合约"] = 0;
  a["求解者"] = u;
  rec.push({ title: "④ 还款给求解者", desc: `托管合约把 ${u} 付给求解者。求解者赚了 ${fmt(u * f)} 手续费。`, a, b, pending: 0 });
  return { ...base, steps: rec.steps, losses: ZERO, verdict: "你只在第 ①–② 步之间（几秒）承担风险；漫长的结算由求解者去等。代价是求解者要占用资本，手续费里包含这部分成本。" };
}

export function simulate(mode: Mode, sc: ScenarioId, p: Params): Result {
  if (mode === "lockmint") return lockmint(sc, p);
  if (mode === "burnmint") return burnmint(sc, p);
  if (mode === "pool") return pool(sc, p);
  return intent(sc, p);
}

export function fmt(v: number): string {
  return Number.isInteger(v) ? v.toLocaleString("en-US") : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function parseAmount(text: string, min: number, max: number, name: string): Parsed {
  const t = text.trim().replace(/[,，]/g, "");
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填一个正数（如 100）。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min.toLocaleString("en-US")} 到 ${max.toLocaleString("en-US")} 之间。` };
  return { ok: true, value: v };
}
