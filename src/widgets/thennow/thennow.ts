// 今昔对比：同一个数字在三个时间点的样子，用美元看、折成 ETH 看、拆成“价格”和“数量”看。
// 金额单位一律是百万美元（与 overview-snapshot.json 相同）；数据由 data.ts 在构建时裁好，这里不读文件。
export type Group = "chain" | "protocol" | "sector";
export type View = "usd" | "eth" | "split";
export type Span = "all" | "y1" | "y2";
export type SortKey = "now" | "then" | "up" | "down";
export type Parts = [price: number, qty: number, rest: number];
export type Row = { n: string; v: number[]; s?: Record<Span, Parts>; flag?: string };
/** core：全网有代币明细的部分里，稳定币以外的合计（百万美元）。 */
export type Data = { dates: string[]; eth: number[]; core: number[]; rows: Record<Group, Row[]> };

export const TOTAL = "全网合计";
const fix = (x: number, d: number) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** 百万美元 → “12.3 亿”或“940 万”。只管大小，不管正负号。 */
export function money(m: number): string {
  if (m === 0) return "0";
  if (m >= 10) return `${fix(m / 100, m >= 100 ? 1 : 2)} 亿`;
  return m * 100 < 1 ? "不到 1 万" : `${fix(m * 100, 0)} 万`;
}
const signed = (m: number) => (Math.abs(m) < 0.01 ? "0" : `${m > 0 ? "+" : "−"}${money(Math.abs(m))}`);

/** 表格里的裸数字；plus：正数也写出 + 号（用在增减上）。 */
export function num(x: number, plus = false): string {
  const a = Math.abs(x);
  if (a < 0.01) return x === 0 ? "0" : "≈0";
  return `${x < 0 ? "−" : plus ? "+" : ""}${fix(a, a >= 1 ? 1 : 2)}`;
}
export const cell = (m: number, plus = false) => num(m / 100, plus);
const ethText = (x: number) => (x === 0 ? "0" : x < 0.01 ? "不到 0.01" : fix(x, x >= 100 ? 0 : x >= 1 ? 1 : 2));

export const spanOf = (s: Span): [number, number] => (s === "all" ? [0, 2] : s === "y1" ? [0, 1] : [1, 2]);
export const partsOf = (r: Row, s: Span): Parts | null => r.s?.[s] ?? null;
/** 美元视图与分解视图：亿美元；ETH 视图：万枚 ETH（按当天 ETH 价折算）。 */
export const amount = (r: Row, k: number, view: View, d: Data) => (view === "eth" ? (r.v[k] * 1e6) / d.eth[k] / 1e4 : r.v[k] / 100);

export function diffText(a: number, b: number): string {
  if (a === 0) return b === 0 ? "—" : "新出现";
  if (b === 0) return "归零";
  const x = b / a - 1;
  if (Math.abs(x) <= 0.005) return "±0%";
  if (x >= 4) return `${fix(b / a, b / a < 10 ? 1 : 0)} 倍`;
  if (x <= -0.9999) return "−99.99% 以上";
  if (x <= -0.99) return `−${Number((-x * 100).toFixed(x <= -0.999 ? 2 : 1))}%`;
  return `${x > 0 ? "+" : "−"}${Math.round(Math.abs(x) * 100)}%`;
}

export const visible = (rows: Row[], view: View, span: Span): Row[] => {
  const [i, j] = spanOf(span);
  return rows.filter((r) => (r.v[i] > 0 || r.v[j] > 0) && (view !== "split" || partsOf(r, span)));
};

/** 合计永远在最上面。up / down：美元和 ETH 视图按增减的金额，分解视图按“数量”那一部分。 */
export function order(rows: Row[], view: View, span: Span, key: SortKey, d: Data): Row[] {
  const [i, j] = spanOf(span);
  const gain = (r: Row) => (view === "split" ? partsOf(r, span)![1] : amount(r, j, view, d) - amount(r, i, view, d));
  const score = (r: Row) => (key === "now" ? amount(r, j, view, d) : key === "then" ? amount(r, i, view, d) : key === "up" ? gain(r) : -gain(r));
  return [...rows].sort((a, b) => Number(b.n === TOTAL) - Number(a.n === TOTAL) || score(b) - score(a));
}

/** 把“价格、数量、说不清”三个数读成一句话。小于规模 5% 的当作几乎没有影响。 */
export function verdict([p, q, r]: Parts, from: number, to: number): string {
  if (from === 0) return "起点时它还不存在（或没有数据），所以全部算作数量。";
  if (to === 0) return "已经归零：不管币价怎样，币都走光了。";
  const line = Math.max(from, to) * 0.05, small = (x: number) => Math.abs(x) < line;
  if (!small(r) && Math.abs(r) > Math.max(Math.abs(p), Math.abs(q))) return "说不清的部分最大，先别下结论。";
  if (small(p) && small(q)) return "币价和数量都几乎没有影响。";
  if (small(q)) {
    if (p > 0 === to > from) return `数量几乎没变，${p > 0 ? "多" : "少"}的主要是币价。`;
    return "几股力量互相抵消，看不出主因。";
  }
  if (small(p)) return `几乎全是数量：${q > 0 ? "存进来的币真的在增加" : "币真的走了"}。`;
  if (p < 0 && q > 0) return "币价在跌，数量在涨：存进来的币真的在增加。";
  if (p > 0 && q < 0) return "币价在涨，数量在减：有人取走了币。";
  if (p > 0) return "币价和数量都在涨。";
  const share = q / (p + q);
  if (share >= 2 / 3) return "主要是数量：币真的走了，币价只是小头。";
  return share <= 1 / 3 ? "主要是币价，数量也少了一些。" : "两边都有：币在跌价，也有人在走。";
}

function moved(a: number, b: number): string {
  const x = b / a - 1;
  if (Math.abs(x) <= 0.005) return "几乎没变";
  if (x >= 4) return `多了很多，是原来的 ${diffText(a, b)}`;
  return `${x > 0 ? "多了" : "少了"} ${diffText(a, b).replace(/^[+−]/, "")}`;
}

/** “折成 ETH”视图的提示：稳定币会让枚数虚增，去掉它再比一次。 */
export function ethNote(span: Span, d: Data): string {
  const [i, j] = spanOf(span), x = (k: number) => (d.core[k] * 1e6) / d.eth[k] / 1e4;
  return `稳定币多的，折成 ETH 会虚增，因为它不跟着币价跌。拿全网来说，只看查得到币种的部分（约占八成多），去掉稳定币，${d.dates[i]} 折合 ${ethText(x(i))} 万枚 ETH，${d.dates[j]} 折合 ${ethText(x(j))} 万枚，${moved(x(i), x(j))}。`;
}

/** 点一行时显示的完整句子。 */
export function sentence(r: Row, view: View, span: Span, d: Data): string {
  const [i, j] = spanOf(span), a = r.v[i], b = r.v[j], from = d.dates[i], to = d.dates[j];
  if (view === "split") {
    const p = partsOf(r, span);
    if (!p) return d.rows.sector.includes(r) ? `${r.n}：赛道没有做分解，请换成“链”或“协议”。` : `${r.n}：能查到可靠代币明细的部分不够，这里不给分解结果。`;
    const way = Math.abs(b - a) < 0.01 ? "几乎没变" : `${b > a ? "多了" : "少了"} ${money(Math.abs(b - a))}`;
    return `${r.n}：${from} 到 ${to}，从 ${money(a)}${a === 0 ? " " : ""}到 ${money(b)}${b === 0 ? "" : "美元"}，${way}。其中币价 ${signed(p[0])}，数量 ${signed(p[1])}，说不清 ${signed(p[2])}。${verdict(p, a, b)}`;
  }
  const eth = view === "eth", x = amount(r, i, view, d), y = amount(r, j, view, d);
  const say = (m: number, v: number) => (eth ? `折合 ${ethText(v)} 万枚 ETH` : `是 ${money(m)}美元`);
  const flag = r.flag ?? "";
  if (a === 0) return `${r.n}：${from} 还没有（或没有数据），${to} ${say(b, y)}。${flag}`;
  if (b === 0) return `${r.n}：${from} ${say(a, x)}，${to} 是 0，归零了。${flag}`;
  const p = d.eth[j] / d.eth[i] - 1;
  const tail = eth ? `同期 ETH 的美元价${p < 0 ? "跌" : "涨"}了 ${Math.round(Math.abs(p) * 100)}%。` : "这是美元数，里面混着币价。";
  return `${r.n}：${from} ${say(a, x)}，${to} ${say(b, y)}，${moved(x, y)}。${tail}${flag}`;
}
