// 第 31 章的整句锁定。上半部分由快照算出数字再拼成句子；下半部分是外部事实，2026-12-24 逐条打开来源核对过。
// 改正文前先核实来源（或重算），再同步这里。
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import snap from "../src/data/overview-snapshot.json";
import { GRAVES } from "../src/data/graveyard";
import { diffText } from "../src/widgets/thennow/thennow";

const raw = (n: string) => readFileSync(`src/content/docs/protocols/31-industry-overview/${n}.mdx`, "utf8");
const P = { now: raw("01-now"), split: raw("02-price-vs-quantity"), rank: raw("03-rankings"), life: raw("04-survival"), cycle: raw("05-cycles"), etf: raw("06-etf-treasuries"), grave: raw("07-graveyard"), alive: raw("08-survivors-newcomers"), hype: raw("09-hype-sectors"), cex: raw("10-exchanges-funding-rules"), end: raw("11-lessons") };
const has = (k: keyof typeof P, s: string) => expect(P[k].includes(s), `${k} 里找不到：${s}`).toBe(true);
const f = (x: number, d = 1) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const drop = (a: number, b: number) => `${Math.round((1 - b / a) * 100)}%`;
const M = snap.macro, mix = snap.decomp.total.mix;
const top = (n: string) => snap.topTvl.find((r) => r.name === n)!;
type Dec = Record<"all" | "y1" | "y2", { price: number; qty: number; noPrice: number }>;
const dec = (n: string) => (top(n) as unknown as { decomp: Dec }).decomp;
/** 有明细的部分折成万枚 ETH：稳定币、稳定币以外。 */
const stab = mix.map((m, k) => (m.stable * 100) / M.price.eth[k]), core = mix.map((m, k) => ((m.eth + m.btc + m.sol + m.other) * 100) / M.price.eth[k]);

describe("主结论：TVL 折成 ETH 变多，是稳定币造成的", () => {
  it("手算：稳定币 346 → 1,043 万枚，其余 2,538 → 2,295 万枚，少约 10%", () => {
    expect([stab[0], stab[2], core[0], core[1], core[2]].map((x) => f(x, 0))).toEqual(["346", "1,043", "2,538", "2,533", "2,295"]);
    expect(drop(core[0], core[2])).toBe("10%");
  });
  it("31.1", () => {
    has("now", `| 同上，去掉稳定币，只算有明细的（万枚） | ${core.map((x) => f(x, 0)).join(" | ")} | ${diffText(core[0], core[2])} |`);
    has("now", `**TVL 折成 ETH 多了 17%，别当真。** 稳定币不跟着跌，折成 ETH 会虚增。下面一行把稳定币拿掉（只算查得到币种的部分，约占八成多）：从 ${f(core[0], 0)} 万枚到 ${f(core[2], 0)} 万枚，少了约 ${drop(core[0], core[2])}。所以准确的说法是：大半是币跌价，币也走了一些。`);
    has("now", "**从 2024 年底到 2026 年底，币价跌了一半多，链上存款的美元数跟着少了近一半，其中约七成是币跌价，币的数量只少了一小部分；炒币的成交少了近六成，稳定币多了三分之一以上。**");
    has("now", "从 3,419 万枚到 3,990 万枚，多了 17%（里面有稳定币造成的虚增）。");
    has("now", "链上存款用美元算少了 48%、其中约七成是币跌价，");
  });
  it("31.2 与 31.11", () => {
    has("split", `把稳定币拿掉重算，有明细的部分从 ${f(core[0], 0)} 万枚降到 ${f(core[2], 0)} 万枚，少了约 ${drop(core[0], core[2])}，和上面“数量也在减少”的方向一致。`);
    has("split", `第一年进来的大头是稳定币：它在有明细的部分里多了约 ${f((mix[1].stable - mix[0].stable) / 100, 0)} 亿。`);
    const t = snap.decomp.total.all, d = M.tvl.at[2] - M.tvl.at[0];
    has("end", `两年里 TVL 少了 48%，约 ${Math.round((t.price / d) * 100)}% 是币跌价；真正少掉的币约占 ${Math.floor((t.qty / d) * 100 + 0.5)}%，另有约 ${Math.round((t.rest / d) * 100)}% 说不清`);
    has("end", 'sub: "只当粗略：稳定币多时会虚增"');
  });
  it("整章没有一处把 +17% 当成“币变多了”", () => {
    for (const [k, t] of Object.entries(P)) for (const w of ["折成 ETH 不减反增", "折成 ETH 却多了", "折成 ETH 还多了", "折成 ETH 反而多了"]) expect(t.includes(w), `${k}：${w}`).toBe(false);
    expect(readFileSync("src/content/docs/protocols/32-two-years/index.mdx", "utf8")).not.toMatch(/折成 ETH|多了 17%/);
  });
});

describe("由快照算出的叙述句", () => {
  it("31.1 的五条结论", () => {
    const r = (a: number[]) => drop(a[0], a[2]);
    has("now", `**存在链上协议里的钱，用美元算少了 ${r(M.tvl.at)}。** 但大半是因为币跌价，不是因为人走了`);
    has("now", `去中心化交易所的 30 天成交少了 ${r(M.dex30)}。`);
    has("now", `稳定币总量多了 ${Math.round((M.stables.at[2] / M.stables.at[0] - 1) * 100)}%，不过最近一年在往回缩。`);
    has("now", `长到一个月 ${f(snap.sectors.find((s) => s.name === "预测市场")!.vol30[2]! / 100, 0)} 亿美元的成交。`);
    expect(1 - M.price.eth[2] / M.price.eth[0]).toBeGreaterThan(1 - M.tvl.at[2] / M.tvl.at[0]);
    has("now", "同期 ETH 跌了 55%，比 TVL 跌得还多。");
    has("now", "用户为换币、借贷、开合约付的钱少了四成，而且第二年没有再往下掉。");
  });
  it("31.2 两年的方向、Morpho、币安质押 ETH、Aptos", () => {
    const t = snap.decomp.total;
    expect([t.y1.price < 0, t.y1.qty > 0, t.y2.price < 0, t.y2.qty < 0]).toEqual([true, true, true, true]);
    has("split", "**第一年：币价在跌，币在进来。第二年：币价在跌，币也在走。**");
    has("split", `币价帮了倒忙，数量却多了 ${f(dec("Morpho").all.qty / 100)} 亿。`);
    const b = dec("币安质押 ETH").all; has("split", `其实币价带走 ${f(-b.price / 100)} 亿，又存进来 ${f(b.qty / 100)} 亿。`);
    const a = (snap.decomp.chains as unknown as Record<string, Dec>).Aptos.all;
    has("split", `Aptos 的数量里有 ${f(-a.noPrice / 100)} 亿是后来查不到价格的币，按规则全记在数量上。本书按 APT 和比特币的跌幅补上价格重算，币价约 −3.4 亿、数量约 −6.3 亿：方向不变，比例差很多。`);
    has("split", `Pendle 也有约 ${f(-dec("Pendle").all.noPrice / 100)} 亿这样的币，影响不大。`);
  });
  it("31.3、31.4", () => {
    const [x, y] = [0, 2].map((k) => new Set(snap.chainTop[k].map((r) => r[0]))), out = [...x].filter((n) => !y.has(n)).length;
    has("rank", `30 条链里换掉了 ${out} 条。`); has("rank", "说它近 30 天有 964 亿；今天读同期只有约 265 亿");
    has("life", String.raw`满 18 个月的存活率：$\frac{4}{5}\times\frac{2}{3}=\frac{8}{15}\approx 53\%$。`);
    const k = snap.survival.km as unknown as Record<string, { curve: number[][] }>, at = (n: string, m: number) => `${Math.round(k[n].curve.find((c) => c[0] === m)![1] * 100)}%`;
    has("life", `曾到过 1,000 万美元的，三年后还有 ${at("over10m", 36)}，全体是 ${at("all", 36)}。`);
    const defs = ["relative99", "all", "dataEndCensored"].map((n) => at(n, 60));
    has("life", `同样满 5 年，三种“死”的定义给出 ${defs.join("、")}；再换一批项目（只看曾到 1,000 万美元的），又变成 ${at("over10m", 60)}。所以听到“X% 会死”，先问定义，再问是哪些项目。`);
    has("life", `换个“死”的定义，五年存活率从 ${defs[0]} 到 ${defs[2]}，只看做大过的则是 ${at("over10m", 60)}；`);
    has("life", "但曲线右端只由早年进来的项目撑着，个数也少，不能直接套到 2025 年后的新项目上，要小心看。");
    has("life", "有 336 个还存着 10 万美元以上。反过来，592 个存款已不到 1,000 美元的，却没有标记。");
    const m = snap.fate.filter((r) => r.from === "2024-12-24" && r.to === "2026-12-24").map((r) => `${Math.round(r.median * 100)}%`);
    has("end", `两年后的中位数分别剩 ${m.join("、")}（`); has("rank", `中位数只剩约 ${m[0]}。`);
  });
  it("31.7、31.8、31.11 引用的个数和数字", () => {
    const main = (c: string, y = "") => GRAVES.filter((g) => g.cause === c && g.died >= y).length, any = (c: string) => GRAVES.filter((g) => g.cause === c || g.also.includes(c as never)).length;
    has("grave", `连次要原因一起算，是 ${any("hack")} 比 ${any("reg")}，比例就变了。`);
    const n = GRAVES.filter((g) => g.died >= "2025").length;
    has("end", `2025 到 2026 年倒下的有 ${n} 个，主因排第一的是“没有收入或融资用完”（${main("revenue", "2025")} 个），然后才是被盗（${main("hack", "2025")} 个）。`);
    for (const c of ["incentive", "run", "replaced", "team", "fraud", "reg"]) expect(main(c, "2025"), c).toBeLessThan(main("revenue", "2025"));
    const v = top("Morpho").at; has("alive", `存款从 2024 年底的约 ${f(v[0] / 100, 0)} 亿美元涨到现在约 ${f(v[2] / 100, 0)} 亿，`);
  });
});

/** 外部事实：整句锁定。 */
const FACTS: [keyof typeof P, string[]][] = [
  ["now", ["市值少约 31%，但预测市场、代币化在长", "代币化资产，Blockstories 说约 340 亿，Crypto.com 说约 416 亿。", "| The Block（12-23，每周数据简报） | 对山寨币的兴趣在减退，成交缩回比特币 | 比特币占上一周现货成交近四分之三，年初是一半 |"]],
  ["cycle", ["门槛 64%，得到 4 个高点，间隔 1,473、1,423、1,428 天，整整齐齐。改成 60%，多出一个 2019-06 的高点（它之后跌了 62.5%），间隔变成 1,473、557、866、1,428 天。", "以太坊的 ETH 同一天比 2025-08 的高点低约 68%",
    "这样造 8,000 条，再用同一把尺子量（涨回 3 倍算新一轮），只看至少有 3 个间隔的。", "**门槛 60%**：约 27% 的假历史有至少 3 个间隔；其中四成多，和真实数据一样整齐，甚至更整齐。", "**门槛 64%**：约 14% 有至少 3 个间隔；和真实数据一样整齐的，8,000 条里只有两条。"]],
  ["etf", ["| 2024 年底 | +352 | 352 | 1,054 |", "| 2025-12-24 | +217 | 569 | 1,138 |", "| 2026-12-18 | 约 −75 | 491 | 525 |",
    "2026 年有两段大流出：5 月中到 7 月初连续八周，约 83 亿；到 12-04 连续六周，约 78 亿，其中 11 月一个月约 62 亿，是单月纪录。12 月第二周短暂回流 5.7 亿，接下来一周又流出 9 亿。",
    "也有媒体把分母换成扣掉债和优先股之后的净值。", "- 约 **1.04**：公司官网的算法，2026-12-22", "- 约 **0.92**：媒体转述 CoinDesk 按每股比特币净值的算法，2026-12-10。", "不一定。分子和分母都有不同算法；日期差十几天，币价和股价也都变了。",
    "最大的 20 家囤币公司里，只有 4 家的 mNAV 大于 1。", "股价比币便宜时，同样的动作让每股含币**变少**，没有人会同意。"]],
  ["grave", ["| FTX | **已定罪**：创始人七项罪名成立，被判 25 年；2026-06 上诉被驳回，9 月又向最高法院申请复审，没有查到是否受理 |", "| Celsius | **已认罪**：创始人被判 12 年 |", "| BitConnect | 主要推广人**已认罪**，被判 38 个月；创始人**被起诉**、下落不明，依法推定无罪 |", "Terra 的创始人也已认罪、被判 15 年，",
    "FTX 的小额债权人拿到 118%–142%，但那是按 2022-11 的低价折成美元，之后的上涨没有份。Celsius 前后四次分配，到 2026 年初累计约 72.1%，也是按破产那天算。",
    "Polygon zkEVM 的余额可以申领到 2027-12-31，之后申领工具下线，官方说资产不会被没收，但可能很难再取出；", "官方说是“战略评估”，并称与法律、监管无关；被更灵活的对手和链上平台取代，是媒体和本书的判断。", "**搜“桥”或“空投”**"]],
  ["alive", ["给**所有**用户统一减记约 36%，", "11-26 宣布恢复完成（个别网络上的 USDC 仍暂停）。能这样做，主要因为它赚得足够多，这是本书判断；", "Kalshi 30 天成交约 200 亿美元；", "8 月费用约 5,100 万，12 月（至 23 日）约 1,200 万", "Flap 从 8 月到 12 月，日均费用少了约三分之二，",
    "Binance 被盗后，现货份额从 10 月的 26.4% 降到 11 月的 22.5%（CoinDesk Data 口径，见 [31.10 节](../10-exchanges-funding-rules/)）。", "Polymarket 2025-12 重返美国，月成交从 2025-11 的约 19 亿美元涨到 2026-11 的约 60 亿。"]],
  ["hype", ["2026-09 约 1.67 亿美元，少了约 97%。成交笔数从 1,370 万降到 290 万。", "Tiger Research 估计这类代币总市值最高约 160 亿美元", "CoinGecko 的“AI Agents”分类约 30 亿美元", "Tiger Research 的复盘（CoinGecko 转载）说，多数项目只是给 OpenAI 或 Anthropic 的模型套了一层壳", "[AI 代理币复盘](https://reports.tiger-research.com/p/ai-agent-market-2025-eng)", "Ronin 已在 2026-05-12 从独立的链改成以太坊 L2", "无线网络 Helium 的链上收入增加到约 8 倍，代币 HNT 却跌了 77%。",
    "friend.tech 2023-08 上线，第二个月手续费就有 2,568 万美元。",
    "| NFT | 月成交约 60 亿（2022-01） | 1.67 亿（2026-09） |", "| 链游 | Axie 月费 3.73 亿（2021-08） | 8.8 万 |", "| 社交代币 | friend.tech 月费 2,568 万（2023-09） | 约 835 美元 |", "| 铭文与符文 | 比特币月费 3.26 亿（2023-12） | 598 万 |", "| AI 代理币 | 市值约 160 亿（2025-01 前后） | 约 30 亿 |", "| DePIN | HNT 54.88 美元（2021-11） | 0.17 美元 |", "| 数据可用性 | TIA 20.85 美元（2024-02） | 0.25 美元 |", "| 比特币 L2 | Merlin 5.29 亿（2024-05） | 约 530 万 |", "| 隐私币 | ZEC 超过 1,600 美元（2026-09） | 约 780 美元 |", "| RWA | 还在高点附近 | 约 418 亿 |", "| 预测市场 | 月成交 261 亿（2026-11） | 仍在高点 |"]],
  ["cex", ["| 现货成交 | 3.73 万亿美元 | 1.47 万亿 | 0.97 万亿 |", "| 衍生品成交 | 7.58 万亿 | 4.33 万亿 | 4.20 万亿 |", "| 衍生品占比 | 67% | 75% | 81.3% |", "| Binance 的现货份额 | 约 25%（据报道） | 25.0% | 22.5% |",
    "| CoinDesk Data，整月现货 | 26.4%（10 月） | 22.5%（11 月） |", "| Kaiko，前十家，一周 | 约 48% | 约 42%；OKX 从约 11% 升到约 14% |", "| CryptoQuant，现货加期货 | 约 74%（9 月，由“其他约 26%”倒推） | 约 68%（11 月中） |", "只看衍生品，几乎没变：CoinGlass 的五家样本里，Binance 占成交从 51.3% 到 51.2%。",
    "SAFU 里的比特币先从约 15,000 枚降到约 7,500 枚；11-28 又公告换成 5 亿枚 USDC，是 10 亿美元目标的一半，没有给出补满的时间。", "| CoinEx | 2026-09-29 停止大部分服务；提款 12-22 截止 |",
    "CLARITY 法案 2026-09-15 在参议院的程序性投票以 49 比 50 没能推进（需要 60 票），", "制度 **2027-10-25** 生效。", "据金融市场管理局 AMF 的除名名单，没拿到 MiCA 牌照的，2026-07-02 起自动除名。",
    "登记册里法国有 39 家，仅次于德国的 144 家（德国有 136 家是银行等走通知程序；只数新发的牌照，法国有 31 家，是各国里最多的）。", "四套制度并行：联邦的资本市场管理局、迪拜的 VARA、迪拜国际金融中心的 DFSA、阿布扎比金融区 ADGM 的监管局。", "平均每笔从约 530 万升到约 1,200 万。"]],
];
describe("外部事实：整句锁定", () => {
  it.each(FACTS.flatMap(([k, a]) => a.map((s) => [k, s] as const)))("%s：%s", (k, s) => has(k, s));
});

describe("第 2 轮验收点名的叙述句", () => {
  const S: [keyof typeof P, string][] = [
    ["split", "规模跌得和币价差不多，多半没人走；跌得比币价多得多，才值得问“人去哪了”；跌得比币价少，说明还有钱在进来。"],
    ["split", "第一年 +149.3 亿，第二年 −78.9 亿。钱冲进来过，后来又走了一半多。"],
    ["cycle", "年增发率从 25% 降到 12.5%；2024 年只从 1.67% 降到 0.83%"],
    ["cycle", "2025 年是第一次在减半次年收跌（−6.3%）"],
    ["etf", "累计净流入约 105 亿，2026 年净流出约 18 亿，资产约 72 亿"],
    ["etf", "持有 855,000 枚 BTC，成本约 644 亿美元，平均每枚 75,340。按 12-23 的收盘价值约 402 亿，账面亏约 242 亿。"],
    ["etf", "上一周卖股票得到约 6.3 亿美元，只有约 0.68 亿用来买币，约 3.3 亿买回自己的优先股，其余约 2.3 亿留作现金。"],
    ["alive", "被盗的钱只追回约 3%。"],
    ["alive", "开发者 Roman Storm 有一项罪名成立，另外两项定于 2027-04 重审。"],
  ];
  it.each(S)("%s：%s", (k, s) => has(k, s));
  it("31.10 的监管与裁员", () => {
    const t = raw("10-exchanges-funding-rules");
    for (const s of ["最高刑期从 3 年提到 10 年", "2026-12-02 第四次推迟，改到 2029-01 开始", "草案 12-02 提交立法会，还没有通过。", "有 13 家持牌交易平台、2 家持牌稳定币发行人", "约 3,411 人，反而少于 2022 年的 3,810 人。"]) expect(t.includes(s), s).toBe(true);
  });
});
