// 大事年表的数据检查。数字已对照来源（2026-12-24）；改 src/data/events.ts 前先核实，再同步这里与正文。
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { EVENTS, CATS, SEE } from "../src/data/events";
import { incidentsById } from "./helpers/incidents-by-id";
import { EVENT_INDEX } from "./helpers/event-index";

const DOCS = "src/content/docs/";
// 第 31、32 章由几位作者并行写：文件名以大纲为准，合并前允许暂时不存在。
const byId = (id: string) => EVENTS.find((x) => x.id === id)!;
const page = (n: string) => readFileSync(`${DOCS}protocols/32-two-years/${n}.mdx`, "utf8");

describe("大事年表数据", () => {
  it("条数 253，最重要的 20–30 条，按日期从早到晚排", () => {
    expect(EVENTS.length).toBe(253);
    expect(EVENTS.map((x) => x.date)).toEqual(EVENTS.map((x) => x.date).sort());
    const top = EVENTS.filter((x) => x.w === 3).length;
    expect(top).toBeGreaterThanOrEqual(20); expect(top).toBeLessThanOrEqual(30);
  });
  it("id 唯一，标题也不重复", () => {
    expect(new Set(EVENTS.map((x) => x.id)).size).toBe(EVENTS.length);
    expect(new Set(EVENTS.map((x) => x.title)).size).toBe(EVENTS.length);
  });
  it("日期真实存在，且在 2024-11-01 至 2026-12-24 之内", () => {
    for (const x of EVENTS) {
      expect(x.date, x.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${x.date}T00:00:00Z`).toISOString().slice(0, 10), x.id).toBe(x.date);
      expect(x.date >= "2024-11-01" && x.date <= "2026-12-24", x.id).toBe(true);
      if (x.when) expect(x.when.slice(0, 7), x.id).toMatch(/^2026-0[56]$/);
    }
  });
  it("26 个月每个月都有内容", () => { expect(new Set(EVENTS.map((x) => x.date.slice(0, 7))).size).toBe(26); });
  it("类别合法、重要程度合法，每类都有条目", () => {
    const ids = CATS.map((c) => c.id);
    for (const x of EVENTS) { expect(ids, x.id).toContain(x.cat); expect([1, 2, 3], x.id).toContain(x.w); }
    for (const c of ids) expect(EVENTS.some((x) => x.cat === c), c).toBe(true);
  });
  it("每条 1–3 个来源，都是 https，都有名字，不重复", () => {
    for (const x of EVENTS) {
      expect(x.src.length, x.id).toBeGreaterThanOrEqual(1); expect(x.src.length, x.id).toBeLessThanOrEqual(3);
      for (const s of x.src) { expect(new URL(s.url).protocol, x.id).toBe("https:"); expect(s.label.length, x.id).toBeGreaterThan(1); expect(s.url, x.id).not.toMatch(/undefined|NaN|\s/); }
      expect(new Set(x.src.map((s) => s.url)).size, x.id).toBe(x.src.length);
    }
  });
  it("站内链接都指向真实小节（或大纲里的计划页），编号与路径一致", () => {
    for (const x of EVENTS) for (const n of x.see) expect(SEE[n], `${x.id} → ${n}`).toBeTruthy();
    for (const [n, p] of Object.entries(SEE)) {
      expect(p, n).toMatch(/\/$/);
      const [ch, k] = n.split(".");
      expect(p, n).toContain(`/${ch.padStart(2, "0")}-`); expect(p, n).toContain(`/${k.padStart(2, "0")}-`);
      expect(existsSync(`${DOCS}${p.slice(0, -1)}.mdx`), p).toBe(true);
    }
    const used = new Set(EVENTS.flatMap((x) => x.see));
    expect(Object.keys(SEE).filter((n) => !used.has(n))).toEqual([]);
  });
  it("每条都有完整的一句话：标题不带句号、说明以句号结尾，不太长", () => {
    for (const x of EVENTS) {
      expect(x.title, x.id).not.toMatch(/[。]$/); expect(x.why, x.id).toMatch(/[。？”]$/);
      expect([...x.title].length, x.id).toBeLessThanOrEqual(48); expect([...x.why].length, x.id).toBeLessThanOrEqual(80);
      expect(x.title + x.why, x.id).not.toMatch(/"/);
    }
  });
  it("没有地址、交易哈希一类的长十六进制串", () => {
    const raw = readFileSync("src/data/events.ts", "utf8");
    expect(raw).not.toMatch(/0x[0-9a-fA-F]{16,}/); expect(raw).not.toMatch(/\b(bc1|[13])[a-zA-Z0-9]{25,}\b/);
  });
  it("未定罪的人不写成有罪", () => {
    expect(byId("prince").why).toContain("他否认指控，尚未受审");
    expect(byId("garantex").why).toContain("未定罪"); expect(byId("heart").why).toContain("未定罪");
    expect(byId("om").why).toContain("没有法院认定"); expect(byId("blockfills").why).toContain("尚未裁决");
  });
  it("与第 29 章同一起案子：日期一致", () => {
    for (const [ev, inc] of Object.entries({ bybit: "bybit", cetus: "cetus", gmx: "gmx", balancer: "balancer", stream: "stream", poison: "poison", "trust-ext": "trust", step: "step", resolv: "resolv", drift: "drift", kelp: "kelp", bonkdao: "bonkdao", coldcard: "coldcard", tectonic: "tectonic", liquid: "liquid", bitget: "bitget", "ledger-hw": "ledger-hw", "binance-hack": "binance" }))
      expect(byId(ev).date, ev).toBe(incidentsById(inc).date);
  });
});

// [条目, 数字, 必须同样出现的页面]
const SAME: [string, string, string[]][] = [
  ["btc-100k", "90,500", ["02-crashes"]], ["tariff-1", "22.4 亿", ["02-crashes"]], ["tariff-1", "2,125", ["02-crashes"]], ["tariff-2", "74,508", ["02-crashes"]],
  ["btc-ath", "126,200", ["01-timeline", "02-crashes"]], ["1010", "191 亿", ["01-timeline", "02-crashes"]], ["1010", "102,000", ["02-crashes"]], ["btc-80k", "80,600", ["02-crashes"]],
  ["etf-nov25", "34.8 亿", ["02-crashes"]], ["etf-nov25", "45.7 亿", ["02-crashes"]], ["feb-crash", "60,000", ["01-timeline", "02-crashes"]], ["feb-crash", "38.7%", ["02-crashes"]],
  ["btc-sep", "87,396", ["02-crashes"]], ["btc-55k", "55,1", ["02-crashes"]], ["dec-crash", "40,833", ["01-timeline", "02-crashes"]], ["fed-dec", "4.00%–4.25%", ["02-crashes"]], ["aug-rally", "27 亿", ["02-crashes"]],
  ["prince", "127,271", ["03-policy"]], ["genius-fail", "48 比 49", ["03-policy"]], ["genius-senate", "68 比 30", ["03-policy"]], ["house-clarity", "308 比 122", ["03-policy"]], ["house-clarity", "294 比 134", ["03-policy"]],
  ["clarity-may", "15 比 9", ["03-policy"]], ["clarity-fail", "49 比 50", ["01-timeline", "03-policy"]], ["hr8957", "28 比 21", ["03-policy"]], ["okx-plea", "5.04 亿", ["03-policy"]], ["circle-ipo", "83.23", ["03-policy"]],
  ["four-comm", "50 比 47", ["03-policy"]], ["binance-hack", "63.4 亿", ["01-timeline"]], ["block-doj", "9.64 亿", ["03-policy"]], ["ripple-end", "1.25 亿", ["03-policy"]], ["storm", "2027-04-26", ["03-policy"]],
];
// 标题或说明里必须原样出现的句子：方向词、金额、案件走到哪一步。写反了会误导读者。
const EXACT: Record<string, string[]> = {
  "btc-100k": ["24 小时爆仓超过 11 亿美元", "首次突破 10 万美元"], "tariff-1": ["爆仓 22.4 亿美元，73 万人"], "tariff-2": ["ETH 跌到 2023 年 3 月以来最低", "爆仓超过 16 亿美元"],
  "eth-ath": ["创历史新高，约 4,950 美元"], "btc-ath": ["创历史最高：币安 126,200 美元"], "1010": ["7 分钟里从 113,000 跌到 102,000"], "feb-crash": ["没有大机构倒闭，也没有公认的单一元凶"],
  "etf-nov25": ["11 月净流出 34.8 亿美元", "是当时上市以来最差的两个月"], "etf-jun26": ["单月净流出约 45 亿美元，当时创纪录"], "etf-nov26": ["11 月净流出约 60 亿–62 亿美元"], "fed-sep": ["加息到 3.75%–4.00%"], "fed-dec": ["美联储再加息，到 4.00%–4.25%"],
  "dec-crash": ["三天跌约三成", "但只看了币安的数据"], "sec-coinbase": ["SEC 撤销对 Coinbase 的诉讼", "撤诉不是对案情对错的判断"], "sbr": ["承诺不卖"], "eo-14178": ["禁止推行央行数字货币"], "sec-cftc-interp": ["多数加密资产本身不是证券", "这是解释，不是法律"],
  "genius": ["发行方不得付息。2027-01-18 生效"], "clarity-fail": ["需要 60 票，没有民主党人赞成"], "trump-coin": ["最高 77.24 美元，到 2026-12 约 0.77 美元"], "libra": ["民事案也被驳回"], "circle-ipo": ["31 美元发行，首日收 83.23"],
  "bybit": ["被盗约 15 亿美元"], "drift": ["被盗约 2.8 亿美元"], "kelp": ["被盗约 2.9 亿美元"], "binance-hack": ["FBI 归因于朝鲜"], "nsa": ["不构成立即而广泛的威胁，没有点名比特币"], "hype": ["没有风投份额"],
  "bitmart": ["2021 年被盗曾掏走约 3.195 亿美元（按当时币价）", "任命临时清算人"], "bitmart-liq": ["清盘申请 2027-01-20 开庭"], "bitmex": ["9 月 23 日正式关门"], "coinex": ["12 月 22 日前可提现"],
  "storm": ["一项罪名成立", "无罪动议定于 2027-01-08 裁定"], "do-kwon": ["判 15 年"], "celsius": ["判 12 年"], "block-doj": ["实付约 7.64 亿"], "prince": ["申请没收 127,271 枚 BTC"], "chen-zhi": ["被捕并移交中国"],
  "taiwan-vasa": ["先拿到金管会许可"], "russia-retail": ["继续禁止境内支付", "9 月 1 日生效"], "bgd": ["维护 Aave V3 的核心团队 BGD Labs"], "liquid": ["出资的是 Blockstream"], "arb-freeze": ["归谁仍待裁决"], "hr8957": ["不强制购买。到年底还没有全院表决"],
  "ledger-sig": ["Solana 应用不在名单里", "只升级不够，要把钱搬走"], "arb-return": ["由 ARB 持币人投票放行；Binance 承诺，法院若另有裁定就照办"], "pm-soldier": ["一项电信欺诈成立", "另外四项不成立"], "pm-ban": ["等总统签字"], "wlfi-uae": ["据报道", "否认有任何不当"], "bip110": ["只挖出两个块", "约 2.5% 的区块"], "google-q": ["少约 20 倍", "这样的机器还不存在"], "uni-fee": ["销毁 1 亿枚 UNI"],
  "tornado-5th": ["越权"], "sv-btc": ["商家不再必须收比特币"], "btc-123k": ["123,218 美元"], "hk-ord": ["先领牌照"], "core30": ["不是共识规则"], "qian": ["判钱志敏 11 年 8 个月", "她已认罪"],
};
describe("年表的快照与关键句", () => {
  it("每条的日期、类别、重要程度与核对过的快照一致", () => {
    const now: Record<string, string[]> = {};
    for (const x of EVENTS) (now[x.date.slice(0, 7)] ??= []).push(`${x.id} ${x.date.slice(8)} ${x.cat} ${x.w}`);
    expect(Object.fromEntries(Object.entries(now).map(([m, a]) => [m, a.join(", ")]))).toEqual(EVENT_INDEX);
  });
  it.each(Object.entries(EXACT))("%s 的关键句", (id, lines) => { for (const l of lines) expect(byId(id).title + "｜" + byId(id).why).toContain(l); });
  it("最重要的 25 条每条都锁了至少一句", () => { expect(EVENTS.filter((x) => x.w === 3 && !EXACT[x.id] && !SAME.some(([id]) => id === x.id)).map((x) => x.id)).toEqual(["election"]); });
});
describe("年表与正文的关键数字一致", () => {
  it.each(SAME)("%s：%s", (id, num, pages) => {
    expect(byId(id).title + byId(id).why).toContain(num);
    for (const p of pages) expect(page(p), p).toContain(num);
  });
  it("概览与年表页写的条数等于实际条数", () => {
    const top = EVENTS.filter((x) => x.w === 3).length;
    expect(page("index")).toContain(`${EVENTS.length} 条`);
    expect(page("01-timeline")).toContain(`${EVENTS.length} 条`); expect(page("01-timeline")).toContain(`${top} 条`);
  });
});
