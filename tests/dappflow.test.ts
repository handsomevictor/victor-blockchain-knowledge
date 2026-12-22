import { describe, it, expect } from "vitest";
import {
  start, run, fmt, parseAmount, applies, ACTIONS, FAULTS, NODES, FEE, ETH, stealable,
  type Action, type Fault, type World, type Run,
} from "../src/widgets/dappflow/dappflow";

const half = ETH / 2;
const connected = () => run(start(), "connect", 0, "none", true).world;
const loaded = () => run(connected(), "read", 0, "none", true).world;
const withDeposit = (n = ETH) => run(loaded(), "deposit", n, "none", true).world;
const real = (w: World) => ({ wallet: w.wallet, mine: w.mine });
const path = (r: Run) => r.steps.map((s) => `${s.from}>${s.to}`).join(" ");
const signs = (r: Run) => r.steps.filter((s) => s.sign === "tx").length;

describe("happy path", () => {
  it("connect reveals the address only: no signature, no fee, no balances yet", () => {
    const r = run(start(), "connect", 0, "none", true);
    expect(path(r)).toBe("user>page page>wallet wallet>user user>wallet wallet>page");
    expect(r.world.connected).toBe(true);
    expect(signs(r)).toBe(0);
    expect(r.paid).toBe(0);
    expect(r.world.page).toEqual({ wallet: null, mine: null });
    expect(r.title).toBe("已连接：页面多知道的只有你的地址，连接本身动不了你的钱。");
  });
  it("read is free and touches only page and RPC", () => {
    const r = run(connected(), "read", 0, "none", true);
    expect(path(r)).toBe("user>page page>rpc rpc>page page>user");
    expect(r.world.page).toEqual(real(r.world));
    expect([signs(r), r.paid]).toEqual([0, 0]);
  });
  it("deposit moves exactly amount + fee and needs one signature", () => {
    const w0 = loaded();
    const r = run(w0, "deposit", half, "none", true);
    expect(r.world.wallet).toBe(w0.wallet - half - FEE.deposit);
    expect(r.world.mine).toBe(half);
    expect(r.paid).toBe(FEE.deposit);
    expect(signs(r)).toBe(1);
    expect(r.world.page).toEqual(real(r.world));
    expect(path(r)).toBe("user>page page>rpc rpc>page page>wallet wallet>user user>wallet wallet>rpc rpc>chain chain>rpc chain>indexer rpc>page page>user");
    expect(r.title).toBe("成功：存入 0.5 ETH，另付手续费 0.000067 ETH。");
  });
  it("withdraw is the mirror image", () => {
    const w0 = withDeposit();
    const r = run(w0, "withdraw", half, "none", true);
    expect(r.world.mine).toBe(ETH - half);
    expect(r.world.wallet).toBe(w0.wallet + half - FEE.withdraw);
    expect(r.title).toBe("成功：取回 0.5 ETH，另付手续费 0.00004 ETH。");
  });
});

describe("guards before anything is sent", () => {
  it("nothing works before connecting", () => {
    for (const a of ["read", "deposit", "withdraw"] as Action[]) {
      const r = run(start(), a, half, "none", true);
      expect(r.steps).toEqual([]);
      expect(r.title).toBe("请先连接钱包：页面还不知道你的地址。");
      expect(r.world).toEqual(start());
    }
  });
  it("connecting twice does nothing", () => {
    expect(run(connected(), "connect", 0, "none", true).title).toBe("已经连接过了。");
  });
  it("simulation catches zero, too much, and no money for gas: no popup, no fee, nothing changes", () => {
    const w = withDeposit();
    const cases: [Action, number, string][] = [
      ["deposit", 0, "模拟就失败了：合约会用 ZeroAmount 拒绝金额 0。没有弹窗，没有花钱。"],
      ["withdraw", 0, "模拟就失败了：合约会用 ZeroAmount 拒绝金额 0。没有弹窗，没有花钱。"],
      ["withdraw", w.mine + 1, "模拟就失败了：你名下只有 1 ETH，合约会用 NotEnough 拒绝。没有弹窗，没有花钱。"],
      ["deposit", w.wallet, "钱包里的 ETH 不够：除了 0.999933 ETH 本金，还要留出手续费。没有弹窗，没有花钱。"],
    ];
    for (const [a, n, title] of cases) {
      const r = run(w, a, n, "none", true);
      expect(r.title).toBe(title);
      expect(path(r)).toBe("user>page page>rpc rpc>page page>user");
      expect(r.paid).toBe(0);
      expect(r.world).toEqual(w);
    }
  });
  it("withdrawing also needs gas money: one gwei short is refused before the popup", () => {
    const w = { ...withDeposit(), wallet: FEE.withdraw - 1 };
    const r = run(w, "withdraw", half, "none", true);
    expect(r.title).toBe("钱包里的 ETH 不够付手续费：取回自己的钱也要付 gas。没有弹窗，没有花钱。");
    expect(r.world).toEqual(w);
    expect(run({ ...w, wallet: FEE.withdraw }, "withdraw", half, "none", true).status).toBe("ok");
  });
  it("amount + fee exactly equal to the wallet is accepted", () => {
    const w = loaded();
    const r = run(w, "deposit", w.wallet - FEE.deposit, "none", true);
    expect(r.world.wallet).toBe(0);
    expect(run(w, "deposit", w.wallet - FEE.deposit + 1, "none", true).paid).toBe(0);
  });
});

describe("faults", () => {
  it("rejection stops at the wallet: nothing sent, nothing paid", () => {
    const c = run(start(), "connect", 0, "reject", true);
    expect(c.world.connected).toBe(false);
    expect(c.title).toBe("你在钱包里点了拒绝：没有连接，也没花钱。");
    const w = withDeposit();
    for (const a of ["deposit", "withdraw"] as Action[]) {
      const r = run(w, a, half, "reject", true);
      expect(r.world).toEqual(w);
      expect([signs(r), r.paid]).toEqual([0, 0]);
      expect(r.steps.some((s) => s.to === "chain")).toBe(false);
      expect(r.title).toBe("你在钱包里点了拒绝：什么都没发出去，也没花钱。");
    }
  });
  it("too low a gas limit: on chain, failed, the whole limit is charged, balances otherwise unchanged", () => {
    const w = withDeposit();
    for (const a of ["deposit", "withdraw"] as Action[]) {
      const r = run(w, a, half, "gas", true);
      expect(r.paid).toBe(FEE.outOfGas);
      expect(r.world.mine).toBe(w.mine);
      expect(r.world.wallet).toBe(w.wallet - FEE.outOfGas);
      expect(r.title).toBe("上链了，但失败：gas 上限太低，中途用光。改动全部撤销，0.00003 ETH 手续费照扣。");
    }
  });
  it("revert: another device withdrew first, so this one fails and pays for the attempt", () => {
    const w = withDeposit();
    const r = run(w, "withdraw", half, "revert", true);
    expect(r.world.mine).toBe(0);
    expect(r.world.wallet).toBe(w.wallet + ETH - FEE.withdraw - FEE.revert);
    expect(r.paid).toBe(FEE.revert);
    expect(r.title).toBe("上链了，但被合约回滚（NotEnough）：模拟之后，另一台设备先把 1 ETH 取走了。这一笔白付 0.000024 ETH 手续费。");
  });
  it("reorg ends in the same place, after showing pending twice", () => {
    const w = withDeposit();
    for (const a of ["deposit", "withdraw"] as Action[]) {
      const ok = run(w, a, half, "none", true);
      const r = run(w, a, half, "reorg", true);
      expect(real(r.world)).toEqual(real(ok.world));
      expect(r.paid).toBe(ok.paid);
      expect(signs(r)).toBe(1);
      expect(r.steps.filter((s) => s.chain).length).toBe(2);
      expect(r.steps.length).toBeGreaterThan(ok.steps.length);
    }
  });
  it("stale RPC: the chain is right, the page shows the previous numbers", () => {
    const w = loaded();
    const r = run(w, "deposit", half, "stale", true);
    expect(real(r.world)).toEqual(real(run(w, "deposit", half, "none", true).world));
    expect(r.world.page).toEqual(real(w));
    expect(r.title).toBe("链上已经成功，页面却还是旧数字：重新读余额时碰到了落后的节点。");
    const again = run(r.world, "read", 0, "stale", true);
    expect(again.world.page).toEqual(real(w));
    expect(again.title).toBe("页面显示的是旧数字：这个节点落后了几个区块。");
    expect(run(r.world, "read", 0, "none", true).world.page).toEqual(real(r.world));
  });
  it("stale RPC without any history shows numbers that happen to be right, and says so", () => {
    const r = run(connected(), "read", 0, "stale", true);
    expect(r.world.page).toEqual(real(r.world));
    expect(r.title).toBe("节点落后了几个区块，但这期间你的余额没变过，数字碰巧还是对的。");
  });
});

describe("tampered front end", () => {
  it("a careful user reads the popup and loses nothing", () => {
    const w = withDeposit();
    for (const a of ["deposit", "withdraw"] as Action[]) {
      const r = run(w, a, half, "tamper", true);
      expect(real(r.world)).toEqual(real(w));
      expect(r.paid).toBe(0);
      expect(r.title).toBe("你看出弹窗和页面写的不一样，拒绝了：一分没丢。");
    }
  });
  it("a careless user loses the wallet but not the share inside the contract, and the page lies", () => {
    const w = withDeposit();
    const r = run(w, "deposit", ETH / 10, "tamper", false);
    expect(r.world.wallet).toBe(0);
    expect(r.world.mine).toBe(w.mine);
    expect(r.lost).toBe(stealable(w));
    expect(r.lost + r.paid).toBe(w.wallet);
    expect(r.world.page).toEqual({ wallet: w.wallet - ETH / 10, mine: w.mine + ETH / 10 });
    expect(r.title).toBe("没看弹窗就点了确认：钱包里的 0.999912 ETH 转给了陌生地址。存钱罐里的 1 ETH 还在。");
    const x = run(w, "withdraw", ETH / 10, "tamper", false);
    expect(x.world.page).toEqual({ wallet: w.wallet + ETH / 10, mine: w.mine - ETH / 10 });
  });
  it("reading through a tampered page shows an invented number without touching anything", () => {
    const w = withDeposit();
    const r = run(w, "read", 0, "tamper", true);
    expect(real(r.world)).toEqual(real(w));
    expect(r.world.page.mine).toBe(w.mine + 10 * ETH);
    expect(r.paid).toBe(0);
  });
  it("connecting: the bad signature request is refused or signed", () => {
    const good = run(start(), "connect", 0, "tamper", true);
    const bad = run(start(), "connect", 0, "tamper", false);
    expect(good.world.connected && bad.world.connected).toBe(true);
    expect(good.steps.filter((s) => s.sign === "msg").length).toBe(0);
    expect(bad.steps.filter((s) => s.sign === "msg").length).toBe(1);
    expect(good.title).toBe("连接成功，紧跟着冒出来的签名请求被你拒绝了：没有损失。");
    expect(bad.title).toBe("连接本身没事，但你签了紧跟着的那条消息：它可能是代币授权，对方随时能拿去用。");
  });
  it("nothing left to steal still tells the truth", () => {
    const w = { ...withDeposit(), wallet: FEE.withdraw };
    const r = run(w, "withdraw", half, "tamper", false);
    expect(r.lost).toBe(FEE.withdraw - FEE.steal);
    expect(r.world.wallet).toBe(0);
  });
});

describe("every combination", () => {
  const worlds = [connected(), loaded(), withDeposit(), run(withDeposit(), "withdraw", half, "stale", true).world];
  it("conserves ETH, never goes negative, and an inapplicable fault behaves like none", () => {
    let seen = 0;
    for (const w of [start(), ...worlds])
      for (const a of ACTIONS) for (const f of FAULTS) for (const careful of [true, false]) for (const n of [0, 1, half, ETH, 5 * ETH]) {
        const r = run(w, a.id, n, f.id, careful);
        const extra = f.id === "revert" && a.id === "withdraw" && r.world.mine !== w.mine ? FEE.withdraw : 0; // 另一台设备那一笔的手续费
        expect(r.world.wallet + r.world.mine + r.paid + r.lost + extra).toBe(w.wallet + w.mine);
        expect(Math.min(r.world.wallet, r.world.mine)).toBeGreaterThanOrEqual(0);
        expect(r.title.length * r.ui.length).toBeGreaterThan(0);
        if (!applies(a.id, f.id)) {
          const base = run(w, a.id, n, "none", careful);
          expect({ ...r, note: "", uiLabel: "" }).toEqual({ ...base, note: "", uiLabel: "" });
          if (r.steps.length) expect(r.note).toMatch(/没有影响/);
        } else expect(r.note).toBe("");
        // 付钱 ⇔ 有一步标了 gas，而且一定签过名
        expect(r.paid > 0).toBe(r.steps.some((s) => (s.gas ?? 0) > 0));
        if (r.paid > 0) expect(signs(r)).toBe(1);
        for (const s of r.steps) { expect(s.from in NODES && s.to in NODES).toBe(true); expect(s.from).not.toBe(s.to); seen++; }
      }
    expect(seen).toBeGreaterThan(1000);
  });
});

describe("numbers", () => {
  it("formats gwei as ETH without rounding", () => {
    expect(fmt(0)).toBe("0 ETH");
    expect(fmt(ETH)).toBe("1 ETH");
    expect(fmt(67_000)).toBe("0.000067 ETH");
    expect(fmt(1)).toBe("0.000000001 ETH");
    expect(fmt(1.5 * ETH)).toBe("1.5 ETH");
  });
  it("parses amounts", () => {
    expect(parseAmount("0.5")).toEqual({ ok: true, value: half });
    expect(parseAmount("0")).toEqual({ ok: true, value: 0 });
    expect(parseAmount("0.123456")).toEqual({ ok: true, value: 123_456_000 });
    expect(parseAmount("")).toEqual({ ok: false, error: "请填金额，例如 0.5。" });
    expect(parseAmount("-1")).toEqual({ ok: false, error: "金额要填一个不小于 0 的数，例如 0.5。" });
    expect(parseAmount("x")).toEqual({ ok: false, error: "金额要填一个不小于 0 的数，例如 0.5。" });
    expect(parseAmount("0.1234567")).toEqual({ ok: false, error: "这里最多支持 6 位小数。" });
    expect(parseAmount("1001")).toEqual({ ok: false, error: "太大了，请填 1000 以内的数。" });
  });
});

// ---------------------------------------------------------------------------
// 逐条写死的剧本。起点：连接 → 读余额 → 存 1 ETH 之后：
//   钱包 2 − 1 − 0.000067 = 0.999933 ETH，罐子里 1 ETH；上一笔之前是 钱包 2、罐子 0。金额一律 0.5 ETH。
// 每一步写成 “发送方>接收方 标记|文字”。标记：S 签交易，M 签消息，G数字 付的手续费（gwei），C 上链，B 异常。
// ---------------------------------------------------------------------------
type Script = { steps: string[]; status: string; title: string; ui: string; label: string; paid: number; world: [number, number]; page: [number | null, number | null] };
const line = (s: Run["steps"][number]) =>
  `${s.from}>${s.to}${s.sign || s.gas || s.chain || s.bad ? " " : ""}${s.sign === "tx" ? "S" : s.sign === "msg" ? "M" : ""}${s.gas ? "G" + s.gas : ""}${s.chain ? "C" : ""}${s.bad ? "B" : ""}|${s.text}`;
const UI = "界面该怎么做", REMEMBER = "记住";
const g = (eth: number) => Math.round(eth * 1e9);
const W = 0.999933, W0 = 2;

const CONNECT_HEAD = ["user>page|点“连接钱包”", "page>wallet|请求 eth_requestAccounts：请告诉我用户的地址", "wallet>user|弹窗：允许这个网站看到你的地址吗？"];
const CONNECT_OK = [...CONNECT_HEAD, "user>wallet|点“同意”（不是签名）", "wallet>page|返回地址和当前是哪条链"];
const CONNECT_TRAP = [
  ...CONNECT_OK,
  "page>wallet B|紧接着请求签一条消息，页面上写“登录验证”，内容其实是代币授权",
  "wallet>user B|弹窗显示真实内容：Permit，被授权者是陌生地址",
];
const READ_HEAD = ["user>page|打开页面，或点“刷新”", "page>rpc|eth_getBalance 查钱包；eth_call 调 balanceOf(你的地址)"];
const DEP_HEAD = [
  "user>page|填 0.5 ETH，点“存入”",
  "page>rpc|先模拟：用 eth_call 试跑一遍 deposit，再估计要多少 gas",
  "rpc>page|模拟结果：会成功，大约 67,000 gas",
  "page>wallet|请求 eth_sendTransaction：调用存钱罐的 deposit，附带 0.5 ETH",
  "wallet>user|弹窗：合约地址、函数、金额、预计手续费",
];
const WD_HEAD = [
  "user>page|填 0.5 ETH，点“取回”",
  "page>rpc|先模拟：用 eth_call 试跑一遍 withdraw，再估计要多少 gas",
  "rpc>page|模拟结果：会成功，大约 40,000 gas",
  "page>wallet|请求 eth_sendTransaction：调用存钱罐的 withdraw，参数 0.5 ETH",
  "wallet>user|弹窗：合约地址、函数、金额、预计手续费",
];
const SIGN = ["user>wallet S|点“确认”，钱包用私钥签名", "wallet>rpc|把签好的交易交给节点广播"];
const REJECT = ["user>wallet B|点“拒绝”", "wallet>page B|返回错误码 4001（用户拒绝）"];
const LOW_GAS = [
  "user>wallet SB|把 gas 上限改成 30,000，点“确认”",
  "wallet>rpc|把签好的交易交给节点广播",
  "rpc>chain G30000CB|合约执行到一半，gas 用光，改动全部撤销",
  "chain>rpc B|回执：status = 0，没有事件",
  "rpc>page|页面读到失败的回执，重新读余额",
];
const DEP_MINED = ["rpc>chain G67000C|进入区块，全网执行 deposit：你名下变成 1.5 ETH", "chain>rpc|回执：status = 1，事件 Deposited", "chain>indexer|索引器读到事件，记进历史"];
const WD_MINED = ["rpc>chain G40000C|进入区块，全网执行 withdraw：你名下变成 0.5 ETH", "chain>rpc|回执：status = 1，事件 Withdrawn", "chain>indexer|索引器读到事件，记进历史"];
const REORG = [
  "rpc>page|页面显示“成功（1 个确认）”",
  "chain>rpc B|那个区块被另一条分支取代，交易退回排队",
  "chain>indexer B|索引器撤销刚才那一条历史",
  "rpc>page B|回执查不到了，页面改回“等待确认”",
  "rpc>chain C|同一笔交易在新分支上重新进块（不用再签名，也只付一次手续费）",
  "chain>indexer|索引器重新记上",
];
const STALE_AFTER = ["rpc>page B|页面重新读余额，这次碰到落后的节点，返回旧数字", "page>user B|仍然显示：罐子里 1 ETH"];
const trap = (verb: string) => [
  `user>page|填 0.5 ETH，点“${verb}”`,
  `page>wallet B|页面写着“${verb} 0.5 ETH”，请求的却是另一笔：把钱包里的 ETH 转给陌生地址`,
  "wallet>user B|弹窗显示真实内容：转出 0.999912 ETH，收款方是陌生地址", // 0.999933 − 0.000021
];
const trapFell = (verb: string) => [
  ...trap(verb),
  "user>wallet SB|没看弹窗，点了“确认”",
  "wallet>rpc B|广播已签名的交易",
  "rpc>chain G21000CB|上链：0.999912 ETH 转给陌生地址。存钱罐合约根本没有被调用",
  `page>user B|页面照样显示“${verb}成功”`,
];
const REJECT_UI = "这不是错误。恢复按钮，写一句“已取消”，保留填好的金额。";
const REJECT_TITLE = "你在钱包里点了拒绝：什么都没发出去，也没花钱。";
const GAS_TITLE = "上链了，但失败：gas 上限太低，中途用光。改动全部撤销，0.00003 ETH 手续费照扣。";
const GAS_UI = "写清楚“交易失败，存款没有变，手续费已扣”，并建议用钱包估的上限重试。";
const STALE_TITLE = "链上已经成功，页面却还是旧数字：重新读余额时碰到了落后的节点。";
const STALE_UI = "回执里有区块号。读余额时指定“至少这个区块”，读不到就等一等，不要让人以为没成功而再点一次。";
const OK_UI = "先写“已打包”，最终确认后再写“完成”，并给出区块浏览器链接。";
const REORG_UI = "1 个确认先写“已打包，等待最终确认”；大额或要放行别的东西时，等到最终确认再当真。";
const SAFE_TITLE = "你看出弹窗和页面写的不一样，拒绝了：一分没丢。";
const SAFE_UI = "页面已经不可信。对用户来说，钱包弹窗里的收款方、金额和函数名才算数。";
const LOST_TITLE = "没看弹窗就点了确认：钱包里的 0.999912 ETH 转给了陌生地址。存钱罐里的 1 ETH 还在。";
const LOST_UI = "合约只认“谁名下的钱”，篡改网页动不了它；网页能骗走的，是你亲手签出去的那部分。";
const DEP_W = 0.499866, WD_W = 1.499893; // 0.999933 − 0.5 − 0.000067；0.999933 + 0.5 − 0.00004

const S = (steps: string[], status: string, title: string, ui: string, paid: number, world: [number, number], page: [number | null, number | null], label = UI): Script => ({ steps, status, title, ui, label, paid, world, page });

/** 键：动作/故障，tamper 再分 细看 / 不看。 */
const SCRIPTS: Record<string, Script> = {
  "connect/none": S(CONNECT_OK, "ok", "已连接：页面多知道的只有你的地址，连接本身动不了你的钱。", "显示缩写的地址和所在的链；链不对，就提示切换网络。", 0, [2, 0], [null, null]),
  "connect/reject": S([...CONNECT_HEAD, ...REJECT], "warn", "你在钱包里点了拒绝：没有连接，也没花钱。", "安静地回到“未连接”，留着按钮让人再点。不要自动反复弹窗。", 0, [2, 0], [null, null]),
  "connect/tamper/细看": S([...CONNECT_TRAP, "user>wallet|看出不对，点“拒绝”"], "ok", "连接成功，紧跟着冒出来的签名请求被你拒绝了：没有损失。", "页面已经不可信，靠它提醒你没有用。真正的防线是钱包弹窗，和你自己。", 0, [2, 0], [null, null], REMEMBER),
  "connect/tamper/不看": S([...CONNECT_TRAP, "user>wallet MB|没细看，签了", "wallet>page B|把签名交给页面，页面转手交给攻击者"], "lost", "连接本身没事，但你签了紧跟着的那条消息：它可能是代币授权，对方随时能拿去用。", "签名不上链、不花手续费，所以钱包余额毫无变化，最容易被忽略。应当马上去撤销对应的授权。", 0, [2, 0], [null, null], REMEMBER),

  "read/none": S([...READ_HEAD, "rpc>page|在节点自己保存的账本上试算，返回结果；不广播、不收费", "page>user|显示：钱包 0.999933 ETH，罐子里 1 ETH"], "ok", "读到了：不用签名，不花钱。", "把 wei 换算成 ETH 再显示，并记下这是第几个区块的数字。", 0, [W, 1], [W, 1]),
  "read/stale": S([...READ_HEAD, "rpc>page B|返回几个区块之前的数字", "page>user B|显示：钱包 2 ETH，罐子里 0 ETH"], "warn", "页面显示的是旧数字：这个节点落后了几个区块。", "标出“数据截至第几个区块”；区块号比上次还旧，就换一个节点重读。", 0, [W, 1], [W0, 0]),
  "read/tamper": S([...READ_HEAD, "rpc>page|返回真实数字：罐子里 1 ETH", "page>user B|显示编造的数字：罐子里 11 ETH"], "warn", "页面多写了 10 ETH：网页上的数字，想写什么就能写什么。", "用户能做的是换一个来源核对：在区块浏览器里直接查合约的 balanceOf。", 0, [W, 1], [W, 11], REMEMBER),

  "deposit/none": S([...DEP_HEAD, ...SIGN, ...DEP_MINED, "rpc>page|读到回执后，重新读余额", "page>user|显示：存入成功，罐子里 1.5 ETH"], "ok", "成功：存入 0.5 ETH，另付手续费 0.000067 ETH。", OK_UI, 67_000, [DEP_W, 1.5], [DEP_W, 1.5]),
  "deposit/stale": S([...DEP_HEAD, ...SIGN, ...DEP_MINED, ...STALE_AFTER], "warn", STALE_TITLE, STALE_UI, 67_000, [DEP_W, 1.5], [W, 1]),
  "deposit/reject": S([...DEP_HEAD, ...REJECT], "warn", REJECT_TITLE, REJECT_UI, 0, [W, 1], [W, 1]),
  "deposit/gas": S([...DEP_HEAD, ...LOW_GAS], "fail", GAS_TITLE, GAS_UI, 30_000, [0.999903, 1], [0.999903, 1]),
  "deposit/reorg": S([...DEP_HEAD, ...SIGN, ...DEP_MINED, ...REORG, "rpc>page|读到回执后，重新读余额", "page>user|显示：存入成功，罐子里 1.5 ETH"], "warn", "绕了一圈，最后还是成功：存入 0.5 ETH，另付手续费 0.000067 ETH。", REORG_UI, 67_000, [DEP_W, 1.5], [DEP_W, 1.5]),
  "deposit/tamper/细看": S([...trap("存入"), "user>wallet|发现收款方和金额都不对，点“拒绝”"], "ok", SAFE_TITLE, SAFE_UI, 0, [W, 1], [W, 1], REMEMBER),
  "deposit/tamper/不看": S(trapFell("存入"), "lost", LOST_TITLE, LOST_UI, 21_000, [0, 1], [0.499933, 1.5], REMEMBER),

  "withdraw/none": S([...WD_HEAD, ...SIGN, ...WD_MINED, "rpc>page|读到回执后，重新读余额", "page>user|显示：取回成功，罐子里 0.5 ETH"], "ok", "成功：取回 0.5 ETH，另付手续费 0.00004 ETH。", OK_UI, 40_000, [WD_W, 0.5], [WD_W, 0.5]),
  "withdraw/stale": S([...WD_HEAD, ...SIGN, ...WD_MINED, ...STALE_AFTER], "warn", STALE_TITLE, STALE_UI, 40_000, [WD_W, 0.5], [W, 1]),
  "withdraw/reject": S([...WD_HEAD, ...REJECT], "warn", REJECT_TITLE, REJECT_UI, 0, [W, 1], [W, 1]),
  "withdraw/gas": S([...WD_HEAD, ...LOW_GAS], "fail", GAS_TITLE, GAS_UI, 30_000, [0.999903, 1], [0.999903, 1]),
  "withdraw/revert": S(
    [...WD_HEAD, ...SIGN,
      "wallet>chain B|你的另一台设备早一步发出的取款先执行了：1 ETH 全部取走",
      "rpc>chain G24000CB|轮到这一笔：名下已经是 0，合约用 NotEnough 回滚",
      "chain>rpc B|回执：status = 0，没有事件",
      "rpc>page|页面读到失败的回执，重新读余额"],
    "fail", "上链了，但被合约回滚（NotEnough）：模拟之后，另一台设备先把 1 ETH 取走了。这一笔白付 0.000024 ETH 手续费。",
    "模拟成功不等于上链成功。以回执为准，把回滚原因翻译出来，再刷新余额。", 24_000, [1.999869, 0], [1.999869, 0]), // 0.999933 + 1 − 0.00004 − 0.000024
  "withdraw/reorg": S([...WD_HEAD, ...SIGN, ...WD_MINED, ...REORG, "rpc>page|读到回执后，重新读余额", "page>user|显示：取回成功，罐子里 0.5 ETH"], "warn", "绕了一圈，最后还是成功：取回 0.5 ETH，另付手续费 0.00004 ETH。", REORG_UI, 40_000, [WD_W, 0.5], [WD_W, 0.5]),
  "withdraw/tamper/细看": S([...trap("取回"), "user>wallet|发现收款方和金额都不对，点“拒绝”"], "ok", SAFE_TITLE, SAFE_UI, 0, [W, 1], [W, 1], REMEMBER),
  "withdraw/tamper/不看": S(trapFell("取回"), "lost", LOST_TITLE, LOST_UI, 21_000, [0, 1], [1.499933, 0.5], REMEMBER),
};
const NOT_AFFECTED: Record<string, string> = {
  "connect/stale": "“RPC 返回旧数据”对“连接钱包”没有影响：连接只在前端和钱包之间进行，用不到节点。",
  "connect/gas": "“gas 不足”对“连接钱包”没有影响：这一步不发交易，用不到 gas。",
  "connect/revert": "“合约回滚”对“连接钱包”没有影响：这份合约里，只有“取回”会因为条件变了而被拒绝。",
  "connect/reorg": "“重组”对“连接钱包”没有影响：这一步没有交易上链，也就没有可重组的东西。",
  "read/reject": "“用户拒签”对“读余额”没有影响：读余额不用钱包同意，没有弹窗可拒。",
  "read/gas": "“gas 不足”对“读余额”没有影响：这一步不发交易，用不到 gas。",
  "read/revert": "“合约回滚”对“读余额”没有影响：这份合约里，只有“取回”会因为条件变了而被拒绝。",
  "read/reorg": "“重组”对“读余额”没有影响：这一步没有交易上链，也就没有可重组的东西。",
  "deposit/revert": "“合约回滚”对“存入”没有影响：这份合约里，只有“取回”会因为条件变了而被拒绝。",
};

describe("scripts written out by hand: action × fault × careful", () => {
  for (const a of ACTIONS) for (const f of FAULTS) for (const careful of [true, false]) {
    const key = `${a.id}/${f.id}`;
    it(`${key} ${careful ? "细看" : "不看"}`, () => {
      const note = NOT_AFFECTED[key] ?? "";
      const want = note ? SCRIPTS[`${a.id}/none`] : SCRIPTS[key] ?? SCRIPTS[`${key}/${careful ? "细看" : "不看"}`];
      expect(want, `缺少剧本 ${key}`).toBeDefined();
      const w = a.id === "connect" ? start() : withDeposit();
      const r = run(w, a.id, half, f.id, careful);
      expect(r.steps.map(line)).toEqual(want.steps);
      expect({ status: r.status, title: r.title, ui: r.ui, label: r.uiLabel, paid: r.paid, note: r.note }).toEqual({ status: want.status, title: want.title, ui: want.ui, label: want.label, paid: want.paid, note });
      expect([r.world.wallet, r.world.mine]).toEqual(want.world.map(g));
      expect([r.world.page.wallet, r.world.page.mine]).toEqual(want.page.map((v) => (v === null ? null : g(v))));
      // 步骤里标出来的手续费加起来，就是结论里说付掉的
      expect(r.steps.reduce((t, s) => t + (s.gas ?? 0), 0)).toBe(r.paid);
      expect(r.steps.filter((s) => s.sign === "tx").length).toBe(want.paid > 0 ? 1 : 0);
    });
  }
  it("every script is used and every pair is either scripted or explained", () => {
    const used = new Set<string>();
    for (const a of ACTIONS) for (const f of FAULTS) {
      const k = `${a.id}/${f.id}`;
      const own = Object.keys(SCRIPTS).filter((x) => x === k || x.startsWith(k + "/"));
      own.forEach((x) => used.add(x));
      expect(own.length > 0).not.toBe(k in NOT_AFFECTED);
    }
    expect(used.size).toBe(Object.keys(SCRIPTS).length);
  });
});

describe("blocked runs: advice fits the reason", () => {
  const w = withDeposit();
  const FAIL_TAIL = ["rpc>page B|模拟结果：会失败", "page>user|按钮旁边显示原因，不弹钱包"];
  it("contract errors are translated; missing money is computed in advance", () => {
    const zero = run(w, "deposit", 0, "none", true);
    expect(zero.steps.map(line)).toEqual(["user>page|填 0 ETH，点“存入”", "page>rpc|先模拟：用 eth_call 试跑一遍 deposit，再估计要多少 gas", ...FAIL_TAIL]);
    expect(zero.ui).toBe("把合约的错误翻译成人话，直接写在输入框旁边。");
    expect(run(w, "withdraw", 2 * ETH, "none", true).ui).toBe("把合约的错误翻译成人话，直接写在输入框旁边。");
    expect(run(w, "deposit", 2 * ETH, "none", true).ui).toBe("提前算好本金加手续费，不够就把按钮变灰并说明。");
    expect(run({ ...w, wallet: 0 }, "withdraw", half, "none", true).ui).toBe("提前算好手续费，不够就把按钮变灰并说明。");
    expect(zero.status).toBe("blocked");
  });
  it("the revert script needs gas for two transactions: 64,000 gwei is enough, one less is not", () => {
    expect(run({ ...w, wallet: 64_000 }, "withdraw", half, "revert", true).status).toBe("fail");
    const r = run({ ...w, wallet: 63_999 }, "withdraw", half, "revert", true);
    expect([r.status, r.paid]).toEqual(["blocked", 0]);
  });
  it("nothing to steal: 21,000 gwei cannot even pay the thief's fee; 21,001 can", () => {
    const r = run({ ...w, wallet: 21_000 }, "deposit", half, "tamper", false);
    expect({ title: r.title, ui: r.ui, status: r.status, paid: r.paid, lost: r.lost }).toEqual({ title: "钱包里的 ETH 连手续费都不够，这笔恶意转账也发不出去。", ui: "这是运气，不是防护。", status: "warn", paid: 0, lost: 0 });
    expect(r.steps.map(line)).toEqual(["user>page|填 0.5 ETH，点“存入”", "page>wallet B|页面写着“存入 0.5 ETH”，请求的却是另一笔：把钱包里的 ETH 转给陌生地址", "wallet>user B|弹窗显示真实内容：转出 0 ETH，收款方是陌生地址"]);
    expect(run({ ...w, wallet: 21_001 }, "deposit", half, "tamper", false).lost).toBe(1);
  });
  it("not connected yet: advice is about the interface even when the page is tampered with", () => {
    const r = run(start(), "deposit", half, "tamper", true);
    expect([r.status, r.uiLabel, r.ui]).toEqual(["blocked", UI, "没连接时，“存入”“取回”按钮应当是灰的。"]);
    expect(run(connected(), "connect", 0, "none", true).ui).toBe("显示缩写的地址和“断开”按钮。断开只是页面忘掉你，不会撤销任何代币授权。");
  });
  it("after the theft, a lagging node still shows the wallet as it was before", () => {
    const after = run(w, "deposit", half, "tamper", false).world;
    const r = run(after, "read", 0, "stale", true);
    expect(r.world.page).toEqual({ wallet: 999_933_000, mine: ETH });
    expect(r.world.wallet).toBe(0);
  });
  it("stale read without history repeats the current numbers", () => {
    const r = run(connected(), "read", 0, "stale", true);
    expect(r.steps.map(line).slice(2)).toEqual(["rpc>page B|返回几个区块之前的数字", "page>user|显示：钱包 2 ETH，罐子里 0 ETH"]);
  });
});
