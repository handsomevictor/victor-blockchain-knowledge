import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { INCIDENTS, LAYERS, KINDS, type Incident } from "../src/data/incidents";
import { filterIncidents, sortIncidents, years, fmtWan, countLine, sumLine, topLine, layerRows, type Query } from "../src/widgets/incidentlog/incidentlog";

import { solve, DEFAULTS } from "../src/widgets/spreadrisk/spreadrisk";

const all: Query = { layer: "all", year: "all", q: "" };
const ids = (a: Incident[]) => a.map((x) => x.id);
const byId = (id: string) => INCIDENTS.find((x) => x.id === id)!;

// 逐条人工对照各章与来源后写死：[日期, 金额（万美元）, 层级, 性质]
const LOCK: Record<string, [string, number | null, string, string]> = {
  mtgox: ["2014-02-07", 47_000, "key", "stolen"],
  dao: ["2016-06-17", 6_000, "code", "stolen"],
  parity: ["2017-11-06", 15_000, "code", "locked"],
  poly: ["2021-08-10", 61_000, "bridge", "stolen"],
  badger: ["2021-12-02", 12_000, "front", "stolen"],
  wormhole: ["2022-02-02", 32_600, "bridge", "stolen"],
  ronin: ["2022-03-23", 62_400, "bridge", "stolen"],
  beanstalk: ["2022-04-17", 18_200, "price", "stolen"],
  terra: ["2022-05-07", 4_000_000, "price", "collapse"],
  nomad: ["2022-08-01", 19_000, "bridge", "stolen"],
  bnb: ["2022-10-06", 57_000, "bridge", "stolen"],
  mango: ["2022-10-11", 11_000, "price", "stolen"],
  ftx: ["2022-11-11", 800_000, "key", "misused"],
  euler: ["2023-03-13", 19_700, "code", "stolen"],
  multichain: ["2023-07-06", 12_600, "bridge", "stolen"],
  vyper: ["2023-07-30", 7_000, "code", "stolen"],
  "ledger-kit": ["2023-12-14", 60, "front", "stolen"],
  "pump-staff": ["2024-05-16", 200, "key", "stolen"],
  dmm: ["2024-05-31", 30_800, "sign", "stolen"],
  wazirx: ["2024-07-18", 23_500, "sign", "stolen"],
  radiant: ["2024-10-16", 5_000, "sign", "stolen"],
  bybit: ["2025-02-21", 150_000, "sign", "stolen"],
  cetus: ["2025-05-22", 22_300, "code", "stolen"],
  gmx: ["2025-07-09", 4_200, "code", "stolen"],
  balancer: ["2025-11-03", 9_480, "code", "stolen"],
  stream: ["2025-11-04", 9_300, "price", "collapse"],
  poison: ["2025-12-19", 5_000, "user", "stolen"],
  trust: ["2025-12-24", 850, "front", "stolen"],
  step: ["2026-01-31", 4_000, "key", "stolen"],
  bonkfun: ["2026-03-11", null, "front", "stolen"],
  resolv: ["2026-03-22", 2_500, "key", "stolen"],
  drift: ["2026-04-01", 28_000, "sign", "stolen"],
  cow: ["2026-04-14", 120, "front", "stolen"],
  kelp: ["2026-04-18", 29_000, "bridge", "stolen"],
  "poly-jun": ["2026-06-25", 300, "front", "stolen"],
  bonkdao: ["2026-07-06", 2_000, "price", "stolen"],
  ostium: ["2026-07-15", 2_375, "key", "stolen"],
  coldcard: ["2026-07-30", 11_600, "user", "stolen"],
  tectonic: ["2026-08-30", 12_040, "price", "stolen"],
  liquid: ["2026-09-06", 32_000, "bridge", "stolen"],
  bitget: ["2026-09-24", 38_750, "sign", "stolen"],
  "ledger-hw": ["2026-10-09", 9_300, "user", "stolen"],
  binance: ["2026-10-29", 634_000, "sign", "stolen"],
  "poly-oct": ["2026-10-29", 270, "front", "stolen"],
  lighter: ["2026-11-16", 1_040, "key", "stolen"],
};

// 与已发布章节的口径一致：那一章里确实有这句话，本表也用同一个数。
const D = "src/content/docs/";
const SAME: [string, string, string][] = [
  ["dao", "chains/10-ethereum/07-upgrades.mdx", "约 360 万 ETH"],
  ["ronin", "chains/17-bridges-oracles/04-bridge-hacks.mdx", "约 6.24 亿"],
  ["wormhole", "chains/17-bridges-oracles/04-bridge-hacks.mdx", "约 3.26 亿美元"],
  ["nomad", "chains/17-bridges-oracles/04-bridge-hacks.mdx", "约 1.9 亿美元"],
  ["bnb", "chains/17-bridges-oracles/04-bridge-hacks.mdx", "约 5.7 亿美元"],
  ["multichain", "chains/17-bridges-oracles/04-bridge-hacks.mdx", "约 1.26 亿"],
  ["liquid", "chains/17-bridges-oracles/04-bridge-hacks.mdx", "约 3.2 亿美元"],
  ["kelp", "chains/17-bridges-oracles/04-bridge-hacks.mdx", "约 2.9 亿"],
  ["mango", "chains/17-bridges-oracles/06-oracle-manipulation.mdx", "约 1.1 亿美元"],
  ["euler", "protocols/18-chains-and-protocols/03-composability.mdx", "约 1.97 亿美元"],
  ["vyper", "protocols/18-chains-and-protocols/03-composability.mdx", "约 7,000 万美元"],
  ["stream", "protocols/18-chains-and-protocols/03-composability.mdx", "约 9,300 万美元"],
  ["balancer", "protocols/20-dex/05-stableswap.mdx", "约 9,480 万美元"],
  ["gmx", "protocols/21-perpetuals/08-landscape-risks.mdx", "约 4,200 万美元"],
  ["drift", "protocols/21-perpetuals/08-landscape-risks.mdx", "约 2.8 亿美元"],
  ["ostium", "protocols/21-perpetuals/08-landscape-risks.mdx", "2,375 万"],
  ["lighter", "protocols/21-perpetuals/08-landscape-risks.mdx", "约 1,040 万"],
  ["terra", "protocols/23-stablecoins/05-algorithmic.mdx", "约 **400 亿美元**"],
  ["poly-jun", "protocols/25-prediction-markets/08-risks-regulation.mdx", "约 290–310 万美元"],
  ["poly-oct", "protocols/25-prediction-markets/08-risks-regulation.mdx", "270 万美元"],
  ["pump-staff", "protocols/26-meme-launchpads/08-risks-regulation.mdx", "约 200 万美元"],
  ["cow", "protocols/27-protocol-atlas/02-atlas.mdx", "约 120 万美元"],
  ["bybit", "protocols/28-build-a-dapp/06-frontend-wallet.mdx", "约 15 亿美元"],
];

describe("incident data", () => {
  it("every row matches the hand-checked date, amount, layer and kind", () => {
    expect(Object.fromEntries(INCIDENTS.map((x) => [x.id, [x.date, x.usd, x.layer, x.kind]]))).toEqual(LOCK);
    expect(INCIDENTS).toHaveLength(45);
  });
  it("ids and names unique; dates real, ordered, inside 2014–2026-12-22", () => {
    expect(new Set(ids(INCIDENTS)).size).toBe(INCIDENTS.length);
    expect(new Set(INCIDENTS.map((x) => x.name)).size).toBe(INCIDENTS.length);
    for (const x of INCIDENTS) {
      expect(new Date(`${x.date}T00:00:00Z`).toISOString().slice(0, 10), x.id).toBe(x.date);
      expect(x.date >= "2014-01-01" && x.date <= "2026-12-22", x.id).toBe(true);
    }
    expect(INCIDENTS.map((x) => x.date)).toEqual(INCIDENTS.map((x) => x.date).sort());
  });
  it.each(INCIDENTS.map((x) => [x.id, x] as const))("%s: complete, sourced, no address, no key", (_, x) => {
    expect(x.usd === null || (Number.isFinite(x.usd) && x.usd > 0)).toBe(true);
    if (x.usd === null) expect(x.amount).toContain("没有公布");
    else expect(x.amount).toMatch(/\d/);
    expect(LAYERS.some((l) => l.id === x.layer)).toBe(true);
    expect(x.kind in KINDS).toBe(true);
    for (const t of [x.step, x.result]) { expect(t.endsWith("。")).toBe(true); expect(t.length).toBeLessThanOrEqual(95); }
    expect(x.step.length).toBeGreaterThan(14);
    expect(x.src.length).toBeGreaterThan(0);
    for (const s of x.src) { expect(s.url).toMatch(/^https:\/\/[a-z0-9.-]+\/\S+$/); expect(s.label.length).toBeGreaterThan(1); }
    expect(new Set(x.src.map((s) => s.url)).size).toBe(x.src.length);
    expect(x.see.length).toBeGreaterThan(0);
    for (const s of x.see) {
      const p = `${D}${s.path.replace(/\/$/, "")}.mdx`;
      expect(existsSync(p), s.path).toBe(true);
      const m = s.label.match(/^(\d+)\.(\d+) /)!;
      expect(s.path).toContain(`/${m[1].padStart(2, "0")}-`); expect(s.path).toContain(`/0${m[2]}-`);
    }
    const txt = JSON.stringify(x);
    expect(txt).not.toMatch(/0x[0-9a-fA-F]{8,}/); // 没有地址、没有交易哈希
    expect(txt).not.toMatch(/[1-9A-HJ-NP-Za-km-z]{32,}/);
    expect(txt.replace(/\\"/g, "")).not.toMatch(/[\u4e00-\u9fff]"[\u4e00-\u9fff]/);
  });
  it("amount text agrees with the number used for sorting", () => {
    for (const x of INCIDENTS) if (x.usd !== null) {
      const val = (s: string, u: string) => Number(s.replace(/,/g, "")) * (u === "亿" ? 10_000 : 1);
      const m = [...x.amount.matchAll(/([\d,.]+)(?:[–-]([\d,.]+))?\s*(亿|万)(?!\s*(?:枚|ETH|BTC))/g)];
      const ok = m.some(([, a, b, u]) => (b && val(a, u) <= x.usd! && x.usd! <= val(b, u)) || [a, b].filter(Boolean).some((s) => Math.abs(val(s, u) - x.usd!) <= x.usd! * 0.011));
      expect(ok, `${x.id}: ${x.amount}`).toBe(true);
    }
  });
  it.each(SAME)("%s uses the same figure as %s", (id, file, text) => {
    expect(readFileSync(D + file, "utf8")).toContain(text);
    const m = text.match(/([\d,.]+)(?:–([\d,.]+))?\s*(亿|万)/)!;
    if (/ETH/.test(text)) return expect(byId(id).amount).toContain("360 万 ETH");
    const v = [m[1], m[2]].filter(Boolean).map((s) => Number(s.replace(/,/g, "")) * (m[3] === "亿" ? 10_000 : 1));
    expect(v.some((n) => Math.abs(n - byId(id).usd!) <= n * 0.04)).toBe(true);
  });
  it("attribution and guilt are always put in somebody's mouth", () => {
    for (const x of INCIDENTS) {
      const t = x.step + x.result;
      if (/朝鲜/.test(t)) expect(t, x.id).toMatch(/(FBI|美日|美国|LayerZero|Drift|安全公司|TRM|Mandiant|官方)[^。]*朝鲜/);
    }
    expect(byId("mango").result).toContain("撤销");
    expect(byId("mtgox").step).toContain("起诉书");
    expect(byId("ledger-hw").amount).toContain("Ledger 没有确认");
  });
});

describe("filter, sort, totals", () => {
  it("fmtWan switches units at 1 亿", () => {
    expect([60, 850, 2_375, 9_999, 10_000, 12_600, 150_000, 634_000, 4_000_000].map(fmtWan)).toEqual(["60 万", "850 万", "2,375 万", "9,999 万", "1 亿", "1.26 亿", "15 亿", "63.4 亿", "400 亿"]);
    expect(fmtWan(null)).toBe("未公布");
  });
  it("filters by layer, year and Chinese text, and combines them", () => {
    expect(ids(filterIncidents(INCIDENTS, { ...all, layer: "user" }))).toEqual(["poison", "coldcard", "ledger-hw"]);
    expect(ids(filterIncidents(INCIDENTS, { ...all, year: "2023" }))).toEqual(["euler", "multichain", "vyper", "ledger-kit"]);
    expect(ids(filterIncidents(INCIDENTS, { ...all, q: " 域名 " }))).toEqual(["bonkfun", "cow"]);
    expect(ids(filterIncidents(INCIDENTS, { ...all, q: "BYBIT" }))).toEqual(["bybit"]);
    expect(ids(filterIncidents(INCIDENTS, { ...all, q: "\t bybit \n" }))).toEqual(["bybit"]); // 首尾空白不影响
    expect(ids(filterIncidents(INCIDENTS, { layer: "front", year: "2026", q: "polymarket" }))).toEqual(["poly-jun", "poly-oct"]);
    expect(ids(filterIncidents(INCIDENTS, { ...all, q: "签名流程" }))).toEqual(ids(INCIDENTS.filter((x) => x.layer === "sign"))); // 层级名也能搜
    expect(filterIncidents(INCIDENTS, { ...all, q: "不存在的东西" })).toEqual([]);
    expect(filterIncidents(INCIDENTS, all)).toHaveLength(45);
  });
  it("sorts by newest, oldest and amount; unknown amounts go last; input is not mutated", () => {
    const before = ids(INCIDENTS);
    expect(ids(sortIncidents(INCIDENTS, "new")).slice(0, 3)).toEqual(["lighter", "binance", "poly-oct"]);
    expect(ids(sortIncidents(INCIDENTS, "old")).slice(0, 2)).toEqual(["mtgox", "dao"]);
    const a = ids(sortIncidents(INCIDENTS, "usd"));
    expect(a.slice(0, 5)).toEqual(["terra", "ftx", "binance", "bybit", "ronin"]);
    expect(a.at(-1)).toBe("bonkfun");
    expect(ids(INCIDENTS)).toEqual(before);
  });
  it("years, newest first", () => expect(years(INCIDENTS)).toEqual(["2026", "2025", "2024", "2023", "2022", "2021", "2017", "2016", "2014"]));
  it("totals count theft only, and say what was left out", () => {
    // 独立手算：41 起被盗，其中 bonkfun 没有金额；其余 40 起相加
    const sum = Object.values(LOCK).filter((v) => v[3] === "stolen").reduce((s, v) => s + (v[1] ?? 0), 0);
    expect(sum).toBe(1_424_185);
    expect(sumLine(INCIDENTS)).toBe("其中直接被盗的 41 起，合计约 142.42 亿美元（1 起没有公布金额，没算进去）。另有 4 起是崩盘、挪用或冻结，不是被盗，也没有算进合计。");
    expect(sumLine([byId("cow")])).toBe("其中直接被盗的 1 起，合计约 120 万美元。");
    expect(sumLine([byId("terra"), byId("ftx")])).toBe("这几起都不是直接被盗（崩盘、挪用或冻结），所以没有合计。");
    expect(sumLine([byId("bonkfun")])).toBe("其中直接被盗的 1 起，都没有公布金额。");
    expect(sumLine([])).toBe("");
  });
  it("count line and top line", () => {
    expect(countLine(45, 45)).toBe("共 45 起。");
    expect(countLine(45, 7)).toBe("45 起里，符合条件的有 7 起。");
    expect(countLine(45, 0)).toBe("45 起里没有符合条件的。换个词，或者把筛选改回“全部”。");
    expect(topLine(INCIDENTS)).toBe("被盗金额最大的一起是 Binance 热钱包，约占合计的 45%。");
    expect(topLine([byId("cow")])).toBe("");
    expect(topLine([byId("bybit"), byId("cow")])).toBe("被盗金额最大的一起是 Bybit，约占合计的 99% 以上。");
    expect(topLine([byId("terra"), byId("cow"), byId("trust")])).toBe("被盗金额最大的一起是 Trust Wallet 浏览器扩展，约占合计的 88%。"); // 崩盘不参加比较
  });
  it("layer rows: counts add up to all rows, money to the theft total", () => {
    const r = layerRows(INCIDENTS);
    expect(Object.fromEntries(r.map((x) => [x.id, [x.n, x.usd]]))).toEqual({
      user: [3, 25_900], front: [7, 13_600], sign: [7, 910_050], code: [7, 68_680], price: [6, 43_240], bridge: [8, 305_600], key: [7, 57_115],
    });
    expect(r.reduce((s, x) => s + x.n, 0)).toBe(45);
    expect(r.reduce((s, x) => s + x.usd, 0)).toBe(1_424_185);
  });
});

describe("the chapter text quotes the same numbers", () => {
  const page = (f: string) => readFileSync(`${D}protocols/29-security-lessons/${f}.mdx`, "utf8");
  it("how many incidents", () => {
    for (const f of ["index", "08-timeline"]) {
      const said = [...page(f).matchAll(/(?<![\d,])(\d+) 起(?:大案|一表|，2014)/g)].map((m) => Number(m[1]));
      expect(said.length, f).toBeGreaterThan(0);
      expect([...new Set(said)], f).toEqual([INCIDENTS.length]);
    }
  });
  it("signing layer: 7 cases, about 91 亿, more than 60% but less than 70% of theft", () => {
    const r = layerRows(INCIDENTS), sign = r.find((x) => x.id === "sign")!, all = r.reduce((s, x) => s + x.usd, 0);
    expect(fmtWan(sign.usd)).toBe("91 亿");
    expect(sign.usd / all).toBeGreaterThan(0.6); expect(sign.usd / all).toBeLessThan(0.7);
    expect(page("08-timeline")).toContain("7 起，约 91 亿美元，占表中被盗总额的六成多");
  });
  it("the suggested searches in 29.8 find something, and give the promised answers", () => {
    const f = (q: string) => ids(filterIncidents(INCIDENTS, { ...all, q }));
    expect(f("升级")).toEqual(["nomad", "coldcard"]);
    expect(f("归还").length).toBeGreaterThan(5);
    expect(f("归还").filter((x) => f("朝鲜").includes(x))).toEqual([]);
    const y22 = sortIncidents(filterIncidents(INCIDENTS, { ...all, year: "2022" }).filter((x) => x.kind === "stolen"), "usd").slice(0, 4);
    expect(y22.map((x) => x.layer)).toEqual(["bridge", "bridge", "bridge", "bridge"]);
    expect(INCIDENTS.filter((x) => x.layer === "sign" && /私钥被偷/.test(x.step))).toEqual([]);
  });
  it("29.4: amounts in the seven-case table equal the data; the three largest since 2024 are the ones named", () => {
    const p4 = page("04-bridges-signing");
    const rows: [string, string][] = [["dmm", "DMM，2024-05，约 3.08 亿"], ["wazirx", "WazirX，2024-07，约 2.35 亿"], ["radiant", "Radiant，2024-10，约 5,000 万"], ["bybit", "Bybit，2025-02，约 15 亿"], ["drift", "Drift，2026-04，约 2.8 亿"], ["bitget", "Bitget，2026-09，约 3.875 亿"], ["binance", "Binance，2026-10，约 63.4 亿"]];
    expect(rows.map((r) => r[0])).toEqual(ids(INCIDENTS.filter((x) => x.layer === "sign")));
    for (const [id, text] of rows) {
      expect(p4, id).toContain(`| ${text} |`);
      const [, ym, n, u] = text.match(/，(\d{4}-\d{2})，约 ([\d.,]+) (亿|万)/)!;
      expect(byId(id).date.startsWith(ym), id).toBe(true);
      expect(Number(n.replace(/,/g, "")) * (u === "亿" ? 10_000 : 1), id).toBeCloseTo(byId(id).usd!, 6);
    }
    const top = sortIncidents(INCIDENTS.filter((x) => x.date >= "2024" && x.kind === "stolen"), "usd").slice(0, 3);
    expect(ids(top)).toEqual(["binance", "bybit", "bitget"]);
    expect(p4).toContain("金额最大的三起，Binance、Bybit、Bitget");
  });
  it("29.7: recovery table = (returned or frozen) ÷ stolen, and the summary range matches", () => {
    const p7 = page("07-defence");
    // [显示, 归还或冻结, 被盗]：单位各自一致，数字取自各案来源
    const R: [string, string, number, number][] = [
      ["Tectonic，2026", "约 92%", 111.2, 120.4], ["Euler，2023", "约 90%", 177, 197], ["Liquid，2026", "约 85%", 3400, 3996], ["Cetus，2025", "约 73%", 162, 223],
      ["Binance，2026", "约 45%", 28.5, 63.4], ["Bybit，2025", "约 5%", 48.4 + 30.5, 1500], ["Drift，2026", "约 3%", 9.2, 295.4],
    ];
    for (const [name, shown, got, lost] of R) {
      expect(`约 ${Math.round((got / lost) * 100)}%`, name).toBe(shown);
      expect(p7, name).toContain(`| ${name} | ${shown} |`);
    }
    expect(p7).toContain("Bybit 约 5%，Drift 约 3%");
    expect(p7).toContain("从几乎全部到约 3% 都有");
    expect(p7).toContain("2025-05 在以色列被捕，2026-10 才引渡到美国，离案发已四年多；他只是被起诉，依法推定无罪");
  });
  it("29.8: probabilities quoted in the text are the ones the widget computes", () => {
    const p8 = page("08-timeline"), w = (o: object) => solve({ ...DEFAULTS, ...o });
    expect(Math.round(w({}).any * 100)).toBe(40); expect(p8).toContain("至少一个出事的概率约 40%");
    expect((w({}).half * 100).toFixed(3)).toBe("0.006"); expect(p8).toContain("从 5% 降到约 0.006%");
    expect((w({ shared: 0.5 }).half * 100).toFixed(1)).toBe("2.5"); expect(p8).toContain("大亏的概率却回到约 2.5%");
    expect(w({ n: 2 }).half).toBeGreaterThan(0.05);
    expect(((1 - 0.97 ** 4) * 100).toFixed(1)).toBe("11.5"); expect(p8).toContain("\\approx 11.5\\%");
  });
  it("no address, no hash, no key material anywhere in the chapter", () => {
    for (const f of ["index", "01-where-money-is-lost", "02-contract-logic", "03-price-governance", "04-bridges-signing", "05-keys-insiders", "06-user-losses", "07-defence", "08-timeline"]) {
      const t = page(f).replace(/\]\(https?:[^)]*\)/g, "](链接)");
      expect(t, f).not.toMatch(/0x[0-9a-fA-F]{6,}/);
      expect(t, f).not.toMatch(/[A-Za-z0-9+/]{40,}/);
      expect(t, f).not.toMatch(/xprv|BEGIN [A-Z ]*KEY/);
    }
  });
});
