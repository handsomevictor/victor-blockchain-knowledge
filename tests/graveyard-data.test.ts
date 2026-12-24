// 项目墓地的数据核对：逐条人工对照来源（2026-12-24）。改 src/data/graveyard.ts 前先核实来源，再改这里。
import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { GRAVES, CAUSES, CATS, STATES, FUNDS } from "../src/data/graveyard";
import { INCIDENTS } from "../src/data/incidents";

// id: [倒下日期, 最高规模（亿美元）, 主因, 次因, 状态, 用户的钱]
const LOCK: Record<string, [string, number | null, string, string, string, string]> = {
  mtgox: ["2014-02-28", null, "hack", "fraud", "closed", "part"],
  eos: ["2018-07", null, "team", "replaced", "shrunk", "price"],
  bitconnect: ["2018-01-16", null, "fraud", "run", "closed", "lost"],
  quadriga: ["2019-01", null, "fraud", "", "bankrupt", "part"],
  sushi: ["2021-12", 70.7, "team", "replaced incentive", "shrunk", "price"],
  iron: ["2021-06-16", 22.9, "run", "", "zombie", "part"],
  beanstalk: ["2022-04-17", 0.394, "hack", "run", "zombie", "lost"],
  axie: ["2022-02", 14.9, "incentive", "hack", "shrunk", "price"],
  opensea: ["2022-07", null, "replaced", "incentive", "pivot", "price"],
  decentraland: ["2022-01", null, "incentive", "revenue", "shrunk", "price"],
  stepn: ["2022-06", null, "incentive", "run", "shrunk", "price"],
  looksrare: ["2022-07", null, "incentive", "replaced", "zombie", "price"],
  "3ac": ["2022-06-27", null, "run", "fraud", "bankrupt", "part"],
  celsius: ["2022-06-12", null, "fraud", "run", "bankrupt", "part"],
  voyager: ["2022-07-01", null, "run", "fraud", "bankrupt", "part"],
  blockfi: ["2022-11-10", null, "run", "reg", "bankrupt", "back"],
  ftx: ["2022-11-11", null, "fraud", "run", "bankrupt", "back"],
  fantom: ["2022-03", 79.3, "incentive", "team hack", "shrunk", "price"],
  diem: ["2022-01-31", null, "reg", "", "closed", "back"],
  terra: ["2022-05-09", 203.8, "run", "fraud", "zombie", "lost"],
  wonderland: ["2022-01-29", 7.35, "run", "team fraud", "zombie", "price"],
  neutrino: ["2022-04-04", 33, "run", "fraud", "zombie", "lost"],
  bittrex: ["2023-12-04", null, "reg", "replaced", "closed", "back"],
  multichain: ["2023-07-14", 104.6, "team", "fraud hack", "closed", "lost"],
  busd: ["2023-02-13", 234.9, "reg", "", "closed", "back"],
  friendtech: ["2024-09-08", 0.52, "incentive", "team", "zombie", "price"],
  dmm: ["2024-12-01", null, "hack", "", "closed", "back"],
  mode: ["2024-05", 5.82, "incentive", "", "zombie", "back"],
  zklend: ["2025-06-25", 0.559, "hack", "", "closed", "part"],
  bunni: ["2025-10-22", 0.798, "hack", "revenue", "closed", "part"],
  mango: ["2025-01-13", 2.11, "team", "hack reg", "closed", "back"],
  perp: ["2025-12-25", 0.579, "replaced", "revenue", "closed", "back"],
  x2y2: ["2025-04-30", null, "replaced", "incentive", "closed", "price"],
  kinto: ["2025-09-30", 0.231, "hack", "revenue", "closed", "part"],
  berachain: ["2025-09", 33.1, "incentive", "revenue", "shrunk", "price"],
  letsbonk: ["2025-08", null, "incentive", "replaced", "shrunk", "price"],
  karak: ["2025-11-17", 10.5, "incentive", "replaced", "pivot", "back"],
  stream: ["2025-11-04", 2.04, "run", "fraud", "closed", "part"],
  elixir: ["2025-11-06", 3.43, "run", "", "closed", "part"],
  loopring: ["2026-06-28", 7.87, "replaced", "revenue", "closed", "back"],
  balancer: ["2026-09-29", 33.15, "hack", "revenue", "closing", "part"],
  drift: ["2026-12-31", 11.1, "hack", "revenue", "closing", "part"],
  radiant: ["2026-06-01", 3.87, "hack", "incentive", "zombie", "part"],
  step: ["2026-02-23", null, "hack", "revenue", "closed", "back"],
  goldfinch: ["2026-06-23", 0.535, "revenue", "run", "zombie", "part"],
  zerolend: ["2026-02-16", 3.59, "incentive", "revenue", "closing", "part"],
  notional: ["2026-12-21", 9.76, "revenue", "hack", "closing", "part"],
  odos: ["2026-07-30", null, "replaced", "incentive", "closed", "back"],
  blur: ["2026-11-12", null, "incentive", "replaced", "closing", "price"],
  nifty: ["2026-02-23", null, "revenue", "", "closed", "back"],
  foundation: ["2026-04-15", null, "revenue", "team", "closed", "back"],
  magiceden: ["2026-03-09", null, "revenue", "replaced", "pivot", "price"],
  bitmex: ["2026-09-23", null, "replaced", "reg", "closed", "back"],
  coinex: ["2026-12-22", null, "revenue", "reg", "closed", "back"],
  bitmart: ["2026-08-26", null, "revenue", "team hack", "bankrupt", "part"],
  ascendex: ["2026-07-01", null, "revenue", "reg hack", "closed", "part"],
  blockfills: ["2026-02-11", null, "run", "fraud", "bankrupt", "part"],
  blast: ["2026-10-02", 22.6, "incentive", "revenue", "closed", "part"],
  abstract: ["2026-12-15", 0.578, "revenue", "incentive", "closing", "part"],
  sophon: ["2026-12-03", 0.201, "team", "revenue", "closed", "part"],
  polyzkevm: ["2026-07-01", 0.351, "replaced", "revenue", "closed", "back"],
  lisk: ["2026-11-02", 0.205, "replaced", "revenue", "closed", "part"],
  harmony: ["2026-09-10", 14.1, "hack", "team", "closed", "part"],
  movement: ["2026-07-15", 2.96, "team", "incentive", "bankrupt", "price"],
  moonbeam: ["2026-07-31", 2.76, "replaced", "revenue", "closed", "part"],
  stride: ["2026-10-12", 2.06, "revenue", "replaced", "closing", "back"],
  eigenda: ["2026-12-17", null, "revenue", "replaced", "closing", "back"],
  resolv: ["2026-03-22", 6.85, "hack", "run", "shrunk", "part"],
  zapper: ["2026-08-03", null, "revenue", "replaced", "closed", "back"],
  leap: ["2026-05-28", null, "revenue", "replaced", "closed", "back"],
};

const by = (id: string) => GRAVES.find((x) => x.id === id)!;
const all = (id: string) => { const x = by(id); return [x.peak, x.now, x.why, x.story, x.funds, x.dispute ?? ""].join("\n"); };

describe("结构", () => {
  it("70 条、编号和名称唯一", () => {
    expect(GRAVES).toHaveLength(70);
    expect(new Set(GRAVES.map((x) => x.id)).size).toBe(70);
    expect(new Set(GRAVES.map((x) => x.name)).size).toBe(70);
  });
  it.each(GRAVES.map((x) => [x.id, x] as const))("%s：字段合法、来源是 https、章节存在", (_, x) => {
    expect(x.died).toMatch(/^20\d\d-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/);
    if (x.died.length === 10) expect(new Date(`${x.died}T00:00:00Z`).toISOString().slice(0, 10)).toBe(x.died);
    expect(x.died <= "2026-12-31").toBe(true);
    expect(x.start).toBeGreaterThanOrEqual(2010);
    expect(x.start).toBeLessThanOrEqual(Number(x.died.slice(0, 4)));
    expect(x.diedText).toContain(x.died.slice(0, 4));
    expect(CAUSES.map((c) => c.id)).toContain(x.cause);
    expect(x.also).not.toContain(x.cause);
    for (const a of x.also) expect(CAUSES.map((c) => c.id)).toContain(a);
    expect([CATS[x.cat], STATES[x.state], FUNDS[x.fundsKind]].every(Boolean)).toBe(true);
    if (x.peakYi !== null) expect(x.peakYi).toBeGreaterThan(0);
    for (const t of [x.peak, x.now, x.why, x.story, x.funds, x.lesson, ...(x.dispute ? [x.dispute] : [])]) {
      expect(t.length).toBeGreaterThan(3);
      expect(t).toMatch(/[。？！]”?$/);
      expect(t).not.toMatch(/未打开|未核|通行说法|本文|DefiLlama|"/);
    }
    expect(x.src.length).toBeGreaterThan(0);
    expect(new Set(x.src.map((s) => s.url)).size).toBe(x.src.length);
    for (const s of x.src) { expect(s.url).toMatch(/^https:\/\/[a-z]/); expect(s.label.length).toBeGreaterThan(0); }
    for (const l of x.see) expect(existsSync(`src/content/docs/${l.path.replace(/\/$/, "")}.mdx`), l.path).toBe(true);
  });
  it("不放倒闭项目的旧官网，不出现地址或交易哈希", () => {
    const t = JSON.stringify(GRAVES);
    expect(t).not.toMatch(/0x[0-9a-fA-F]{8,}|[0-9a-fA-F]{40}/);
    expect(t).not.toMatch(/https:\/\/(www\.)?(perp|coinex|bitmex|bitmart|ascendex|blur|looksrare|x2y2|blast|terra|harmony|sophon|abs|loopring|odos|zapper|leapwallet|friend)\.[a-z]+/);
  });
  it("不只靠一张数据页：每条至少有一篇文字来源，例外写死", () => {
    const only = GRAVES.filter((x) => x.src.every((s) => s.url.includes("defillama.com"))).map((x) => x.id);
    expect(only).toEqual(["perp"]);
  });
});

describe("锁定表", () => {
  it("日期、规模、归类", () => {
    const now = Object.fromEntries(GRAVES.map((x) => [x.id, [x.died, x.peakYi, x.cause, x.also.join(" "), x.state, x.fundsKind]]));
    expect(now).toEqual(LOCK);
  });
  it("高峰数字和文字一致", () => {
    for (const x of GRAVES) if (x.peakYi !== null) {
      const s = x.peakYi < 1 ? `${Math.round(x.peakYi * 10_000).toLocaleString("en-US")} 万` : `${x.peakYi.toFixed(1)} 亿`;
      const alt = `${x.peakYi} 亿`;
      expect(x.peak.includes(s) || x.peak.includes(alt), `${x.id} ${s}`).toBe(true);
    }
  });
});

describe("和第 29 章同一口径", () => {
  const same: [string, string, string][] = [
    ["axie", "ronin", "约 6.24 亿美元"], ["multichain", "multichain", "约 1.26 亿"], ["mango", "mango", "约 1.1 亿美元"], ["drift", "drift", "约 2.8 亿美元"],
    ["balancer", "balancer", "约 9,480 万美元"], ["stream", "stream", "约 9,300 万美元"], ["resolv", "resolv", "约 2,500 万美元"], ["radiant", "radiant", "约 5,000 万美元"],
    ["dmm", "dmm", "约 3.08 亿美元"], ["beanstalk", "beanstalk", "约 1.82 亿美元"], ["beanstalk", "beanstalk", "约 7,600 万"], ["ftx", "ftx", "约 80 亿美元"], ["terra", "terra", "约 400 亿美元"],
  ];
  it.each(same)("%s ↔ %s：%s", (g, i, s) => {
    const n = INCIDENTS.find((x) => x.id === i)!;
    expect(all(g)).toContain(s);
    expect([n.amount, n.step, n.result].join("\n")).toContain(s);
  });
});

describe("判决、清算和关停的关键事实", () => {
  it.each([
    ["ftx", "2024-03 被判 25 年；2026-06-12 上诉被驳回，9 月又向最高法院申请复审，没有查到是否受理。"], ["ftx", "小额债权人拿到 118%–142%"], ["terra", "2025-12-11 被判 15 年"], ["celsius", "2025-05-08 被判 12 年"], ["celsius", "前后四次分配，到 2026 年初累计约 72.1%"],
    ["bitconnect", "没有受审，依法推定无罪"], ["quadriga", "不是法庭判决"], ["3ac", "民事主张，没有判决"], ["multichain", "2025-05-09 新加坡高等法院下令清盘"],
    ["blockfills", "2026-07-13 法院批准破产方案：按方案，业务以最多 325 万美元卖给 Keyrock"], ["blockfills", "（约 1.74 亿美元）只能拿回 12%–14%。这是预测，不是最终数字。"], ["blast", "11-04 起桥暂停"], ["abstract", "还没有公布最终关停日"], ["sophon", "12-03 彻底关闭"], ["lisk", "2026-11-02 关停"],
    ["harmony", "2026-10-28 说已按 1:1"], ["blur", "没有查到 11-12 之后的报道"], ["looksrare", "没有查到官方关停公告"], ["mode", "没有查到关停公告"], ["stride", "没有查到链已完全停下"],
    ["mtgox", "推迟到 2027-10-31"], ["balancer", "99.2% 的投票同意清盘"], ["notional", "支持到 2027-03-01"], ["neutrino", "都没有经过司法认定"], ["ascendex", "没有经过司法认定"], ["movement", "是否构成违法没有判决"], ["movement", "11 月提交清算方案，12-16 开庭审议，没有查到结果"],
    ["bitconnect", "不到涉案金额的 1%"], ["bitconnect", "再靠拉人头扩张"], ["mtgox", "美国起诉书称，黑客从 2011 年起陆续偷币"],
    ["bitmart", "2026-12-08 开曼法院任命三人，董事会停权；是否正式清盘，2027-01-20 开庭。"], ["bitmart", "提币已暂停。清算人说，现在无法判断能拿回多少、什么时候拿回。"], ["bitmart", "让储备少了 3.195 亿美元"],
    ["voyager", "两次合计约 70%（按法院认可的债权额）"], ["voyager", "前 CEO 2025 年也分别与联邦贸易委员会（280 万美元）和商品期货交易委员会（75 万美元，不承认也不否认）了结。这些是民事案，不是定罪。"],
    ["resolv", "攻击后才买入的按 1:0.5 换 USDC。领取期 2026-05-26 至 08-26，已经截止。"], ["stream", "2026-05 宣布清算，由新设的控股公司分配，6 月底开始登记债权，比例未定。"], ["loopring", "总额不到 10 美元的账户不退；是否全部发完，没有查到。"],
    ["polyzkevm", "官方说资产不会被没收，但可能很难再取出"], ["bitmex", "官方说是战略评估，并称与法律、监管无关；"], ["notional", "第一版合约又被盗约 170 万美元"], ["zerolend", "毛收入 311 万美元"], ["perp", "没有复核原文"], ["coinex", "公司自称储备率超过 100%"],
  ])("%s：%s", (id, s) => expect(all(id)).toContain(s));
});
