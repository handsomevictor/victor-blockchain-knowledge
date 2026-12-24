// 第 31 章 01–04、11 节正文里的数字，逐个由快照重算后再到正文里找。刷新快照后这里会报出哪些句子要改。
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import snap from "../src/data/overview-snapshot.json";
import { diffText } from "../src/widgets/thennow/thennow";
import { kaplanMeier } from "../src/widgets/survcurve/survcurve";
import { median } from "../scripts/stats.mjs";

const page = (f: string) => readFileSync(`src/content/docs/protocols/31-industry-overview/${f}.mdx`, "utf8").replace(/\*\*/g, "");
const P = { now: page("01-now"), split: page("02-price-vs-quantity"), rank: page("03-rankings"), life: page("04-survival"), end: page("11-lessons") };
const has = (k: keyof typeof P, s: string) => expect(P[k].includes(s), `${k} 里找不到：${s}`).toBe(true);
const f = (x: number, d = 1) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const yi = (m: number) => (m >= 100 || m === 0 ? f(m / 100, m === 0 ? 0 : 1) : f(m / 100, 2)); // 百万 → 亿
const sg = (m: number) => (Math.abs(m) < 5 ? "0" : `${m > 0 ? "+" : "−"}${f(Math.abs(m) / 100)}`);
const pc = (x: number) => `${Math.round(x * 100)}%`;
const M = snap.macro;
const chain = (n: string) => snap.chains.find((c) => c.name === n)!, prot = (n: string) => snap.topTvl.find((c) => c.name === n)!;
type Step = { price: number; qty: number; rest: number; noPrice: number };
type Dec = { all: Step; y1: Step; y2: Step };
const dec = (n: string) => (((prot(n) as unknown as { decomp?: Dec })?.decomp) ?? (snap.decomp.chains as unknown as Record<string, Dec>)[n])!;

describe("31.1", () => {
  const row = (label: string, v: number[], fmt: (x: number) => string) => has("now", `| ${label} | ${v.map(fmt).join(" | ")} | ${diffText(v[0], v[2])} |`);
  it("totals table", () => {
    row("比特币（美元）", M.price.btc, (x) => f(x, 0)); row("以太坊（美元）", M.price.eth, (x) => f(x, 0)); row("Solana（美元）", M.price.sol, (x) => f(x, 0));
    row("全部加密市值（万亿）", snap.manual.marketCap.points.map((p) => p.usd / 1e12), (x) => f(x, 2));
    row("链上协议 TVL（亿）", M.tvl.at, yi); row("TVL 折成 ETH（万枚）", M.tvl.at.map((v, i) => (v * 100) / M.price.eth[i]), (x) => f(x, 0));
    row("美元稳定币（亿）", M.stables.at, yi); row("DEX 30 天成交（亿）", M.dex30, yi); row("用户付的费用，30 天（亿）", M.fees30, yi);
    row("扣掉发行方利息（亿）", M.fees30.map((x, i) => x - M.issuerFees30[i]), yi); row("预测市场 30 天成交（亿）", snap.sectors.find((s) => s.name === "预测市场")!.vol30, yi);
  });
  it("chains table: the listed ten, sorted by today", () => {
    const rows: [string, string][] = [["Ethereum", "Ethereum"], ["Base", "Base"], ["Solana", "Solana"], ["TRON", "Tron"], ["BNB Chain", "BSC"], ["Hyperliquid", "Hyperliquid L1"], ["Arbitrum", "Arbitrum"], ["Robinhood Chain", "Robinhood Chain"], ["Monad", "Monad"], ["Bitcoin", "Bitcoin"]];
    for (const [label, n] of rows) { const v = chain(n).tvl; has("now", `| ${label} | ${v.map(yi).join(" | ")} | ${diffText(v[0], v[2])} |`); }
    const v = rows.map(([, n]) => chain(n).tvl[2]); expect([...v].sort((a, b) => b - a)).toEqual(v);
  });
  it("sentences", () => {
    expect(M.stables.peak.date).toBe("2026-05-17"); has("now", `到过 ${yi(M.stables.peak.m)} 亿`); has("now", `净减约 ${Math.round((M.stables.at[1] - M.stables.at[2]) / 100)} 亿`);
    has("now", `从每月 ${yi(M.issuerFees30[0])} 亿涨到 ${yi(M.issuerFees30[2])} 亿`);
    const at = (m: string) => M.monthly.months.indexOf(m);
    has("now", `DEX 整月成交只有约 ${f(M.monthly.dex[at("2024-09")] / 100, 0)} 亿`); expect(M.monthly.dex[at("2024-09")]).toBeLessThan(M.dex30[2]);
    has("now", `2025-10-01 的 TVL 约 ${f(M.monthly.tvl[at("2025-10")] / 100, 0)} 亿`); has("now", `在 12-01 读到的是 ${f(M.monthly.stables[at("2026-12")] / 100, 0)} 亿`);
    has("now", `占全部 TVL 的 ${pc(chain("Ethereum").tvl[2] / M.tvl.at[2])}，和两年前的 ${pc(chain("Ethereum").tvl[0] / M.tvl.at[0])}`);
    expect([chain("Base").rank[0], chain("Base").rank[2], prot("Hyperliquid").rank[2]]).toEqual([6, 2, 5]);
    const r = snap.sectors.find((s) => s.name === "再质押")!.tvl as number[]; has("now", `${yi(r[0])} 亿到 ${yi(r[2])} 亿`);
    const drop = snap.chains.map((c) => ({ n: c.name, d: c.tvl[2] - c.tvl[1] })).sort((a, b) => a.d - b.d).slice(0, 3).map((x) => x.n); expect(drop).toEqual(["Ethereum", "Bitcoin", "Solana"]);
    has("now", `从约 ${f(M.price.btc[0] / 1e4)} 万美元到约 ${f(M.price.btc[2] / 1e4)} 万`);
  });
});

describe("31.2", () => {
  const T = snap.decomp.total as unknown as Dec;
  it("the toy example and self-test 1 add up", () => {
    const b = (p0: number, p1: number, q0: number, q1: number) => [((p1 - p0) * (q0 + q1)) / 2, ((q1 - q0) * (p0 + p1)) / 2];
    expect(b(3000, 1500, 10, 12)).toEqual([-16500, 4500]); expect(b(3000, 1500, 100, 80)).toEqual([-135000, -45000]);
    has("split", "币价的影响：−15,000 和 −18,000 的平均，−16,500"); has("split", "数量的影响：+3,000 和 +6,000 的平均，+4,500");
  });
  it("whole-market split", () => {
    const d = [M.tvl.at[1] - M.tvl.at[0], M.tvl.at[2] - M.tvl.at[1], M.tvl.at[2] - M.tvl.at[0]];
    ([["第一年（2024-12 → 2025-12）", d[0], T.y1], ["第二年（2025-12 → 2026-12）", d[1], T.y2]] as const).forEach(([l, x, s]) => has("split", `| ${l} | ${[x, s.price, s.qty, s.rest].map(sg).join(" | ")} |`));
    has("split", `TVL 少了 ${f(-d[2] / 100)} 亿`);
    for (const [w, x] of [["币价", T.all.price], ["数量", T.all.qty], ["说不清", T.all.rest]] as const) { has("split", `label: "${w} ${sg(x)} 亿"`); has("split", `约 ${Math.floor((x / d[2]) * 100 + 0.5)}%`); }
    has("split", `币价合计是 ${sg(T.y1.price + T.y2.price)} 亿`); has("split", `的 ${sg(T.all.price)} 亿也不一样`);
    has("split", snap.decomp.total.cover.map(pc).join("、"));
  });
  it("ten named rows", () => {
    for (const [l, n] of [["Lido", "Lido"], ["Avalanche 链", "Avalanche"], ["Babylon", "Babylon"], ["Pendle", "Pendle"], ["EigenCloud", "EigenCloud"], ["Aptos 链", "Aptos"], ["Morpho", "Morpho"], ["币安质押 ETH", "币安质押 ETH"], ["Hyperliquid 存款", "Hyperliquid"], ["Base 链", "Base"]]) {
      const v = l.endsWith("链") ? chain(n).tvl : prot(n).at, s = l.endsWith("链") ? (snap.decomp.chains as unknown as Record<string, Dec>)[n].all : dec(n).all;
      has("split", `| ${l} | ${[v[2] - v[0], s.price, s.qty].map(sg).join(" | ")} |`);
    }
  });
  it("sentences", () => {
    const l = prot("Lido").at, a = dec("Aave"), eth = (m: number, k: number) => Math.round((m * 100) / M.price.eth[k]);
    has("split", `从 ${yi(l[0])} 亿掉到 ${yi(l[2])} 亿`); has("split", `约 ${eth(l[0], 0)} 万枚到约 ${eth(l[2], 2)} 万枚`);
    has("split", `两年合计数量 ${sg(a.all.qty)} 亿`); has("split", `第一年 ${sg(a.y1.qty)} 亿，第二年 ${sg(a.y2.qty)} 亿`); expect(-a.y2.qty / a.y1.qty).toBeGreaterThan(0.5);
    has("split", `约 ${f(dec("Morpho").all.noPrice / 100)} 亿是只在一个时间点出现`);
    const s = chain("Solana").native!.units as number[]; has("split", `折成 SOL 两年多了 ${pc(s[2] / s[0] - 1)}`);
    const b = prot("币安质押 ETH").at; expect(eth(b[2], 2) / eth(b[0], 0)).toBeGreaterThan(2); // “多了一倍以上”
    has("split", "约 6.16 万枚降到约 1,800 枚"); expect(snap.remarks[0].text).toContain("约 6.16 万枚降到约 1,800 枚");
  });
});

describe("31.3", () => {
  const arrow = (r: (number | null)[]) => `${r[0] ?? "无"} → ${r[2]}`;
  it("nine out, nine in", () => {
    for (const [l, n] of [["Babylon", "Babylon"], ["Pendle", "Pendle"], ["Symbiotic", "Symbiotic"], ["Zircuit", "Zircuit Staking"], ["Kelp", "Kelp"], ["mETH", "mETH Protocol"], ["Solv", "Solv Protocol"], ["Magpie", "Magpie Ecosystem"], ["Avalon", "Avalon Labs"]]) {
      const x = prot(n), line = P.rank.split("\n").find((t) => t.startsWith(`| ${l} |`))!;
      expect(line).toContain(`| ${arrow(x.rank)} | ${yi(x.at[0])} → ${yi(x.at[2])} |`);
    }
    for (const [l, n] of [["Maple", "Maple"], ["Falcon Finance", "Falcon Finance"], ["Lista DAO", "Lista DAO"], ["USDD", "USDD"], ["Sanctum", "Sanctum"], ["Fluid", "Fluid"], ["Kinetiq", "Kinetiq"], ["StakeWise", "Stakewise"], ["Lighter", "Lighter"]]) {
      const x = prot(n), line = P.rank.split("\n").find((t) => t.startsWith(`| ${l} |`))!;
      expect(line).toContain(`| ${arrow(x.rank)} |`);
      const m = line.match(/(20\d\d-\d\d) 开始有数据/); if (m) expect(x.first!.slice(0, 7)).toBe(m[1]); else if (line.includes("反而少了")) expect(x.at[2]).toBeLessThan(x.at[0]); else expect(x.at[2]).toBeGreaterThan(x.at[0]);
    }
  });
  it("survivorship experiment", () => {
    const run = (k: number) => { const t = snap.topTvl.filter((r) => r.rank[k] !== null && r.rank[k]! <= 30); expect(t).toHaveLength(30); const q = t.filter((r) => r.at[0] > 0).map((r) => r.at[2] / r.at[0]); return { up: t.filter((r) => r.at[2] > r.at[0]).length, n: q.length, med: median(q)! }; };
    const now = run(2), then = run(0);
    has("rank", `| 从今天的前 30 名往回看 | ${now.up} 个 | 约 ${pc(now.med)} |`); has("rank", `| 从两年前的前 30 名往后看 | ${then.up} 个 | 约 ${pc(then.med)} |`); has("rank", `已有存款的 ${now.n} 个`);
    has("rank", `ETH 只剩两年前的 ${pc(M.price.eth[2] / M.price.eth[0])}`);
  });
  it("fee and DEX boards: top five of each date", () => {
    for (const [rows, fmt] of [[snap.topFees, yi], [snap.topDex, yi]] as const) for (let i = 1; i <= 5; i++)
      has("rank", `| ${i} | ${[0, 1, 2].map((k) => { const r = rows.find((x) => x.rank[k] === i)!; return `${r.name} ${fmt(r.at[k])}`; }).join(" | ")} |`);
    for (const n of ["Jito", "Raydium"]) expect(snap.topFees.find((r) => r.name === n)!.rank[2]).toBeGreaterThan(30);
    const d = (n: string) => snap.topDex.find((r) => r.name === n)!; expect([d("HumidiFi").rank[1], d("HumidiFi").rank[2], d("Lifinity").rank[0]]).toEqual([3, 30, 6]); expect(d("HumidiFi").first.slice(0, 7)).toBe("2025-06");
  });
  it("sentences", () => {
    const top5 = snap.chainTop.map((l, k) => pc(l.slice(0, 5).reduce((s, x) => s + (x[1] as number), 0) / M.tvl.at[k])); has("rank", `两年前 ${top5[0]}，一年前 ${top5[1]}，现在 ${top5[2]}`);
    for (const n of ["Sanctum", "PancakeSwap"]) { const x = prot(n); has("rank", `从第 ${x.rank[0]} 升到第 ${x.rank[2]}，存款${n === "Sanctum" ? "却" : ""}从 ${yi(x.at[0])} 亿掉到 ${yi(x.at[2])} 亿`); }
    has("rank", `存款却少了 ${pc(1 - prot("Lido").at[2] / prot("Lido").at[0])}`);
    for (const [n, a, b] of [["Aptos", 10, 42], ["CORE", 12, 144], ["Cardano", 16, 35]] as const) { expect(chain(n).rank).toEqual([a, expect.anything(), b]); has("rank", `${n}（${a} → ${b}）`); }
    expect([chain("Robinhood Chain").rank[2], chain("Monad").rank[2], chain("Arc").rank[2], chain("Bitcoin").rank[0], chain("Bitcoin").rank[2]]).toEqual([8, 9, 11, 4, 13]);
    expect([prot("Morpho").rank[0], prot("Morpho").rank[2], prot("Hyperliquid").rank[0], prot("Hyperliquid").rank[2]]).toEqual([13, 3, 21, 5]);
  });
});

describe("31.4", () => {
  const K = snap.survival.km as unknown as Record<string, { n: number; events: number; medianMonths: number; curve: number[][] }>, at = (k: { curve: number[][] }, m: number) => pc(k.curve.find((c) => c[0] === m)![1]);
  it("definition table and headline", () => {
    for (const [l, k] of [["跌破 10 万美元（基准）", "all"], ["同上，数据中断不算死", "dataEndCensored"], ["跌到自己高点的 1%", "relative99"], ["基准，只看曾到 1,000 万的", "over10m"]]) has("life", `| ${l} | ${[12, 24, 36, 60].map((m) => at(K[k], m)).join(" | ")} | 约 ${K[k].medianMonths} 个月 |`);
    has("life", `共 ${f(K.all.n, 0)} 个`); has("life", `${f(K.all.events, 0)} 个，寿命已知`); has("life", `${f(K.all.n - K.all.events, 0)} 个，只知道至少这么久`);
  });
  it("cohorts and sectors", () => {
    const Y = snap.survival.km.byEntry as unknown as Record<string, { curve: number[][] }>, C = snap.survival.km.byCat as unknown as Record<string, { curve: number[][] }>;
    for (const y of ["2021", "2022", "2023", "2024"]) expect(Math.abs(Y[y].curve.find((c) => c[0] === 12)![1] - 0.8)).toBeLessThan(0.02);
    has("life", `2025 年那批约 ${at(Y["2025"], 12)}`);
    has("life", `流动性质押 ${at(C["流动性质押"], 36)}、桥 ${at(C["桥与包装币"], 36)}、借贷 ${at(C["借贷"], 36)}、DEX ${at(C["DEX"], 36)}、收益与金库 ${at(C["收益与金库"], 36)}、永续与衍生品 ${at(C["永续与衍生品"], 36)}`);
    const e = Object.values(C).map((c) => c.curve.find((p) => p[0] === 36)![3]); expect([Math.round(Math.min(...e) * 100), Math.round(Math.max(...e) * 100)]).toEqual([3, 9]);
  });
  it("past leaders, flags, tokens", () => {
    for (const x of snap.fate.filter((r) => r.from === "2024-12-24" && r.to === "2026-12-24")) has("life", `| 前 ${x.top} 名 | ${pc(x.median)} | ${x.up} 个 | ${x.down90} 个 | ${x.down99} 个 |`);
    const t = snap.survival.total, d = snap.manual.deadUrlThen; has("life", `${f(t.n, 0)} 个条目里有 ${f(t.deadUrl, 0)} 个带着它，约 ${pc(t.deadUrl / t.n)}`);
    has("life", `${f(d.n, 0)} 个条目只有 ${d.dead} 个带标记；今天，同一批剩下的 ${f(d.n - d.gone, 0)} 个里有 ${f(d.deadNow, 0)} 个`);
    const k = snap.manual.deadTokens; has("life", `约有 ${f(k.failed / 1e4, 0)} 万种代币`); has("life", `其中 ${pc(k.years["2025"] / k.failed)} 在 2025 年`);
  });
  it("hand-worked examples", () => {
    const km = (o: [number, boolean][]) => kaplanMeier(o.map(([t, dead]) => ({ t, dead }))).at(-1)!.s;
    expect(km([[6, true], [12, false], [18, true], [24, false], [30, false]])).toBeCloseTo(8 / 15, 12); expect(km([[3, true], [5, false], [8, true], [9, false]])).toBeCloseTo(3 / 8, 12);
  });
});

describe("31.11", () => {
  it("peak table", () => {
    for (const n of ["Berachain", "Blast", "Linea", "Scroll", "Plasma"]) { const c = chain(n); has("end", `| ${n} | ${yi(c.peak.m)} | ${c.peak.date.slice(0, 7)} | ${yi(c.tvl[2])}`); if (n !== "Plasma") expect(c.tvl[2] / c.peak.m).toBeLessThan(0.01); }
  });
  it("sentences", () => {
    const h = prot("Hyperliquid").at; has("end", `从 ${yi(h[0])} 亿涨到 ${yi(h[2])} 亿`);
    const fee = (n: string) => snap.topFees.find((r) => r.name === n)!.at.map((x) => f(x * 100, 0)); has("end", `Photon 的 30 天收费从 ${fee("Photon")[0]} 万美元掉到 ${fee("Photon")[2]} 万`); has("end", `从 ${fee("Morpho")[0]} 万涨到 ${fee("Morpho")[2]} 万`);
    const g = chain("Ethereum").gas30!; has("end", `从 ${f(g[0] / 100, 2)} 亿掉到 ${f(g[2] * 100, 0)} 万`);
    const q = snap.sectors.find((s) => s.name === "质押服务")!; has("end", `从 ${yi(q.tvl[0]!)} 亿到 ${yi(q.tvl[2]!)} 亿，其中 ${yi((q.late[0] as [string, string, number])[2])} 亿`);
    has("end", `第二年单看数量也少了 ${f(-snap.decomp.total.y2.qty / 100)} 亿`); for (const n of ["Lido"]) expect([prot(n).rank[0], prot(n).rank[2]]).toEqual([1, 1]);
    has("end", "仍有 29 个比当时大");
  });
});
