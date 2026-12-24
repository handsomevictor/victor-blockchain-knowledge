// 第 32 章正文的锁定：能算的就重算，不能算的用整句锁住（都在 2026-12-24 对照来源核过）。改正文前先核实，再改这里。
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { EVENTS } from "../src/data/events";
import { payout } from "../src/widgets/payoutrun/payoutrun";

const DIR = "src/content/docs/protocols/32-two-years/";
const raw = (f: string) => readFileSync(`${DIR}${f}.mdx`, "utf8");
const page = (f: string) => raw(f).replace(/\*\*/g, "");
const has = (f: string, s: string) => expect(page(f).includes(s), `${f} 里找不到：${s}`).toBe(true);
const num = (s: string) => Number(s.replace(/[,，]/g, ""));
const signed = (x: number, d: number) => `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(d)}%`;

describe("结构", () => {
  const files = readdirSync(DIR).filter((f) => f !== "index.mdx").sort().map((f) => f.replace(".mdx", ""));
  it("八节，文件名、标题编号、侧栏顺序一致，都在概览里列出", () => {
    expect(files).toEqual(["01-timeline", "02-crashes", "03-policy", "04-big-hacks-aftermath", "05-other-incidents", "06-narratives-1", "07-narratives-2", "08-closures"]);
    files.forEach((f, i) => {
      expect(raw(f)).toContain(`title: 32.${i + 1}　`); expect(raw(f)).toContain(`label: 32.${i + 1}　`); expect(raw(f)).toContain(`order: ${i + 1}\n`);
      expect(raw("index")).toContain(`](${f}/)`); expect(raw("index")).toContain(`label: "32.${i + 1} `);
    });
  });
  it("每节都有图、三道自测题、一句话总结、时效框和来源", () => {
    for (const f of files) {
      const t = raw(f), quiz = t.slice(t.indexOf("## 自测"));
      expect(/<Flow|<Widget/.test(t), f).toBe(true); expect((quiz.match(/^\*\*[123]\.\*\*/gm) ?? []).length, f).toBe(3); expect((quiz.match(/<Reveal>/g) ?? []).length, f).toBe(3);
      expect(t, f).toContain('<Box kind="summary">'); expect(t, f).toContain('<Box kind="asof" date="2026-12-24"'); expect(t, f).toContain("## 来源与延伸阅读");
    }
  });
  it("写“32.x 节”的链接都指向编号相同的文件", () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith(".mdx") ? [`${d}/${e.name}`] : []));
    let n = 0;
    for (const f of walk("src/content/docs")) {
      const t = readFileSync(f, "utf8");
      for (const m of t.matchAll(/\]\((?:\.\.\/)+(?:protocols\/)?32-two-years\/([^)/]+)\/\)/g)) expect(existsSync(`${DIR}${m[1]}.mdx`), `${f} → ${m[1]}`).toBe(true);
      for (const m of t.matchAll(/\[32\.(\d) 节\]\((?:\.\.\/)+(?:(?:protocols\/)?32-two-years\/)?(\d\d)-[^)]*\)/g)) { n++; expect(Number(m[2]), `${f}：32.${m[1]}`).toBe(Number(m[1])); }
    }
    expect(n).toBeGreaterThanOrEqual(16);
  });
});

describe("能重算的数字", () => {
  it("32.2 总表的幅度由起止价算出", () => {
    const rows = [...page("02-crashes").matchAll(/^\| (20\d\d-[^|]+) \| ([\d,]+) → ([\d,]+) \| (−\d+%) \|/gm)];
    expect(rows).toHaveLength(7);
    for (const [, when, a, b, pct] of rows) expect(signed((num(b) / num(a) - 1) * 100, 0), when).toBe(pct);
  });
  it("32.2 七个低点全在休市时段的概率", () => {
    const p = 1 - (5 * 6.5) / 168; expect(p.toFixed(3)).toBe("0.807"); expect((p ** 7).toFixed(2)).toBe("0.22");
    has("02-crashes", "七次全中的可能性是 22%"); has("02-crashes", "$0.807^7 \\approx 0.22$");
    const lows = page("02-crashes").match(/2025-02-03 02:08.*都是 UTC。/)![0]; expect(lows.match(/\d\d:\d\d/g)).toHaveLength(7);
  });
  // 币安日线：季度第一天开盘、最后一天收盘（美元，取整）；最后一格是 2026-12-24 当天读到的价
  const Q: [string, number, number][] = [["2024 年 11–12 月", 70292, 93576], ["2025 年一季度", 93576, 82550], ["2025 年二季度", 82550, 107146], ["2025 年三季度", 107147, 114049], ["2025 年四季度", 114049, 87648], ["2026 年一季度", 87648, 68284], ["2026 年二季度", 68284, 58625], ["2026 年三季度", 58625, 83624], ["2026 年四季度（到 12-24）", 83624, 49768]];
  it.each(Q)("32.1 季度涨跌：%s", (name, a, b) => has("01-timeline", `| ${name} | ${signed((b / a - 1) * 100, 1)} |`));
  it("32.1 自测 3：先涨 42.6% 再跌 40.5%", () => { expect((1.426 * 0.595).toFixed(3)).toBe("0.848"); has("01-timeline", "1 × 1.426 × 0.595 ≈ 0.848"); });
  it("32.4 归还数是两笔之和，Drift 的赔付率", () => {
    expect(Math.round((2782 + 2051) / 100) * 100).toBe(4800); expect(((3.11 / 299.5) * 100).toFixed(2)).toBe("1.04");
    has("04-big-hacks-aftermath", "12-01 的约 2,782 万（USD1）和 12-21 的约 2,051 万"); has("04-big-hacks-aftermath", "约合损失的 1.04%");
  });
  it("32.5 OM 跌幅", () => { expect(Math.round((1 - 0.37 / 5.25) * 100)).toBe(93); has("05-other-incidents", "从 18:25 到最低点，跌了约 93%"); });
  it("32.6 成交与仓位之比", () => {
    expect([Math.round(1980 / 14), Math.round(1660 / 73)]).toEqual([141, 23]);
    has("06-narratives-1", "| Lighter | 1,980 亿 | 14 亿 | 约 141 倍 |"); has("06-narratives-1", "| Hyperliquid | 1,660 亿 | 73 亿 | 约 23 倍 |");
  });
  it("32.7 持仓：两边相加等于单边乘 2（DeFiLlama 单边 55.35、90.60、52.80 亿）", () => {
    expect([55.35, 90.6, 52.8].map((x) => (2 * x).toFixed(1))).toEqual(["110.7", "181.2", "105.6"]);
    has("07-narratives-2", "07-13，Hyperliquid 全平台持仓到 110.7 亿美元（多空两边相加，下同），其中现实资产约 36 亿；09-23 升到约 181 亿的纪录，12-21 约 106 亿。");
  });
  it("32.8 扣费、USDS 跌幅、收入成本比、自测 2", () => {
    expect(100 / 5).toBe(20); has("08-closures", "按 5% 算，20 个月正好扣完");
    has("08-closures", "| 11-19 | 11-20 | 11-21 | 11-30 | 12-10 | 12-24 |"); has("08-closures", "| 52.4 | 32.1 | 31.1 | 31.1 | 40.5 | 45.0 |"); expect(Math.round((1 - 32.1 / 52.4) * 100)).toBe(39); expect(Math.round((45 / 52.4) * 100)).toBe(86); has("08-closures", "回到事发前的约 86%");
    expect(((30 * 365) / 3_000_000 * 100).toFixed(1)).toBe("0.4");
    expect(payout({ cash: 20, recover: 50, runners: 50 })).toMatchObject({ served: 20, leftEach: 50, prorata: 60, loss: 4000 }); has("08-closures", "总损失都是 4,000，先到先得让 20 个人不亏，其余 80 人多亏 10");
    expect(Math.round((522_780 / (522_780 + 175_310)) * 100)).toBe(75); has("08-closures", "522,780 比 175,310，约 75%");
  });
});

// 改动一个字就会变成另一件事的句子：法律状态、方向、时刻、金额
const LOCK: Record<string, string[]> = {
  index: ["| 2026-12-05 | 最低约 4.1 万 | 三天跌掉约三成 |", "| 2025-10-06 | 最高约 12.6 万 |", "| 2026-02-06 | 最低 6 万 |", "起诉不等于定罪，民事状纸只是原告的说法"],
  "02-crashes": [
    "周六，ETF 休市。同日 Anthropic 与 OpenAI 发联合声明 | 13:09 最低 40,833 |", "CoinGlass 记录 12 月 4 日单日清算约 36.7 亿美元", "14:57（美东上午）那条帖子只是威胁，加征 100% 是 20:50（美东下午 4:50）才宣布的",
    "ETH 跌到 2023 年 3 月以来最低", "ETH 跌到这一轮最低 1,385 | 约 7.47 万 |", "6 月 5 日第一次跌破（当天最低 59,131），6 月 25 日最低到 58,115", "它 2 月 5 日净流出约 1.75 亿，流入 2.3 亿的是反弹的 2 月 6 日",
    "是当时上市（2024 年 1 月）以来最差的两个月", "从 21:20 到 21:35，它每一分钟都曾跌到约 0.90–0.94 美元", "本书没有查到执法机构的结论", "比特币用的那条曲线是否受影响，没有公开证明", "这是一家的分析，只用了币安的数据", "未平仓的合约反而多了 18%",
  ],
  "03-policy": [
    "| 2025-05-08 | 参议院程序性投票 | 48 比 49，受阻 |", "再次程序性投票 | 66 比 32，过关 |", "| Terra 创始人 Do Kwon | 2025-12-11 判 15 年 |", "| Celsius 创始人 Mashinsky | 2025-05-08 判 12 年 |", "还没有全院表决。它要求 20 年内不得出售，但不强制购买",
    "没有法院认定这些撤诉或赦免是某种交换", "撤诉是为了重做监管办法，不是对案情对错的判断", "总额 9.64 亿美元，抵扣此前付给监管机构的 2 亿，实付约 7.64 亿", "法官定于 2027-01-08 口头裁定", "至今没有受审，按无罪推定", "陈志 2026-07-06 在中国被正式逮捕",
    "它在这项动议上的回应原定 2027-01-15 提交", "9 月起允许受监管的零售交易，境内支付仍然禁止", "| 2026-09-15 | 程序性投票 49 比 50，需要 60 票，受阻 |", "其中公司新发 1,480 万股",
  ],
  "04-big-hacks-aftermath": [
    "约 28.5 亿被冻住，公开可见归还约 4,800 万 |", "| 02-28 00:52 | 19 比 18 要开 | 恢复", "这些是临时命令，不是判决", "| 2026-06（Bybit 诉状） | 9.8% | 90.2% |", "Arbitrum 把冻住的 8,426 枚 ETH 和约 7,456 万枚 ARB 还给 Binance，当时约值 2,051 万美元（冻结时约 3,025 万）",
    "没有查到任何人被捕", "驳回了 Circle 的撤案请求，并把州法问题提交该州最高法院。案子继续打，还没有判谁有责任", "但归属没有裁决", "归因没有证实，而且小偷不会因为偷了东西就成为主人", "关停时退回给伙伴，没有进赔付池", "美国法院授权扣押\\n或限制 12 亿以上", "谁在指挥这些钱包，没有查清",
  ],
  "05-other-incidents": ["20 分钟发现，40 分钟冻结，收回 618,212 枚（99.7%）", "但已经有 1,788 枚被卖掉", "99% 以上同意清盘", "下面都是原告一方的说法", "本书没有查到任何法院或监管机构认定谁操纵了价格", "没有证据，不等于能证明没有", "旧池子里过去有没有假币，单靠密码学证明不了", "任何人、以任何理由要你的助记词，都是骗子"],
  "06-narratives-1": ["| TRUMP | 77.24 美元（2025-01-19） | 约 0.77 美元，−99% |", "| 2026-06-29 至 07-05 | Strategy 再卖 3,588 枚，约 2.16 亿美元", "Strategy 卖出 32 枚 BTC", "梅拉尼娅·特朗普不是被告，指控没有被法院认定", "这是政治报告，不是判决", "主要理由是他们没有资格上诉；撤案因此维持", "法院没有认定谁对谁错", "可疑，但没有数据能证明造假", "全行业单月成交首次过 1 万亿美元", "| 2025-12-31 | 0.16 | 18.9 亿 |"],
  "07-narratives-2": ["| 02-06 | 这一轮回落的低点 | 最低 185 |", "| 09-26 | 本轮新高（", "| 最高 1,698 |", "2026-06-05 漏洞披露后又宣布全部卖出", "谁对谁错没有裁定", "其中一周成交 7.28 亿美元", "两家口径不同，不能直接相除", "重开时离芝商所只差约 0.35%", "该公司说不能据此认定意图", "核对了其中 10 次发币，9 次里创建者把", "它没有独立证实 1,843 万这个总数", "| 9 月 | 137.1 | 40.6 |", "| 11 月 | 4.6 | 0.9 |", "但没有投票权，美国、英国、加拿大、瑞士等地用户买不了"],
  "08-closures": ["| 截至 12-24 能提款吗 | 能，但要收费 | 12-22 截止，余额转托管 | 不能 |", "2027-01-01 起年费率升到 5%，每月最低仍是 50 美元", "掏掉约 3.195 亿美元（按 2021-12-04 的币价）", "这是当年的损失，不等于现在的缺口", "清盘申请 2027-01-20 才开庭，现在只是临时清算", "维护和升级 V3 的 BGD Labs", "没有证据说是人员离开造成了损失", "反对 55.29%，弃权 41.21%，赞成 3.5%", "2027-12-31 后视为放弃；锁在应用里的不会自动转"],
};
describe("整句锁定", () => { for (const [f, lines] of Object.entries(LOCK)) it.each(lines)(`${f}：%s`, (s) => has(f, s)); });

describe("旧章节与第 32 章同一件事，说法一致", () => {
  const doc = (p: string) => readFileSync(`src/content/docs/${p}.mdx`, "utf8").replace(/\*\*/g, "");
  it("29.6：Ledger 签名缺陷的处置", () => {
    const t = doc("protocols/29-security-lessons/06-user-losses");
    for (const s of ["| 只用过 Solana | 不用为这件事搬家", "Solar 不是 Solana", "搬到同一个 Taproot 账户的下一个地址，不算搬", "只更新不够", "搬到另一个比特币账户或 `bc1q…` 地址", "比特币应用到 2.6.0 以上；老款 Nano S 到 2.2.10"]) expect(t.includes(s), s).toBe(true);
    for (const a of ["Kaspa", "Qtum", "Acre", "Babylon Vault", "Core", "Hashi", "Solar"]) expect(t.split("\n").find((l) => l.startsWith("| 用过 Kaspa"))).toContain(a);
  });
  it("29.4、21.8、23.8、26.8", () => {
    expect(doc("protocols/29-security-lessons/04-bridges-signing")).toContain("公开可见归还的只有约 4,800 万");
    const p = doc("protocols/21-perpetuals/08-landscape-risks"); expect(p).toContain("所以不能再加一遍"); expect(p).not.toContain("75.6 亿");
    expect(doc("protocols/23-stablecoins/08-landscape")).toContain("先慢慢降到 11 月中的约 52 亿，11-19 一天又被赎回 20 多亿");
    expect(doc("protocols/26-meme-launchpads/08-risks-regulation")).toContain("主要理由是它没有资格上诉");
  });
});

describe("第 2 轮验收点名：改一个字就会误导读者的句子", () => {
  const doc = (p: string) => readFileSync(`src/content/docs/${p}.mdx`, "utf8").replace(/\*\*/g, "");
  const L29 = "protocols/29-security-lessons/06-user-losses", H = "chains/15-hyperliquid/09-risks", Y = "protocols/32-two-years/";
  it.each([
    [L29, "用旧版比特币应用（低于 2.6.0；老款 Nano S 低于 2.2.10）转出过"],
    [L29, "账户只收过、没转出过 | 不受影响，更新即可 |"],
    [L29, "2. 有铭文（Ordinals）或符文（Runes）的，先用认得它们的钱包搬走"],
    [L29, "3. 再搬比特币。Ledger 建议搬到一套新的 24 个词；"],
    [L29, "12 月 11 日 Ledger 说看到约 1 BTC 的可疑转出"],
    [L29, "提醒留意 Decred，Ledger 的名单里没有它。"],
    [H, "= 103.8 亿美元（多空两边相加；只算一边约 52 亿） |"],
    [H, "| 57.3%（单边，已含 HIP-3） |"],
    [`${Y}04-big-hacks-aftermath`, "LayerZero 初步判断，这次攻击很可能是朝鲜的 Lazarus 做的"],
    [`${Y}04-big-hacks-aftermath`, "投票截止时参加的人不够，没有通过，还没归还。"],
    [`${Y}06-narratives-1`, "驳回买家的集体诉讼，不得再诉；"],
    [`${Y}07-narratives-2`, "联邦第三巡回上诉法院 2 比 1 支持 Kalshi"],
    [`${Y}03-policy`, "49 张赞成票全部来自共和党"],
    [`${Y}05-other-incidents`, "约 20 分钟内冻结了约 70 万美元，不到 0.3%。"],
    [`${Y}05-other-incidents`, "OM 90 分钟跌掉九成，原因至今没有定论；"],
  ])("%s：%s", (p, s) => expect(doc(p).includes(s), s).toBe(true));
  it("数字能重算；年表里“还给”的方向没写反", () => {
    expect(Math.round(103.8 / 2)).toBe(52); expect(70 / 28_200).toBeLessThan(0.003);
    const x = EVENTS.find((e) => e.id === "arb-return")!; expect(x.title).toBe("Arbitrum 把冻结的约 2,051 万美元资产还给 Binance");
  });
});
