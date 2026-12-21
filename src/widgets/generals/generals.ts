// 拜占庭将军问题：口头消息算法 OM(1)（Lamport、Shostak、Pease，1982）。
// 节点 0 是司令，1 … n−1 是副官；最多 1 个叛徒。
// 第 1 步：司令把命令发给每个副官。
// 第 2 步：每个副官把“司令跟我说了什么”转告其他每个副官。
// 第 3 步：每个副官对“司令发给我的 + 其他副官转告的”取多数；平票时按规则处理。
// 论文里平票（或没收到）时默认“撤退”。

export type V = "attack" | "retreat";
/** 平票时：默认撤退 / 默认进攻 / 听司令直接发给我的。 */
export type Tie = "retreat" | "attack" | "commander";

export type Scenario = {
  n: 3 | 4;
  /** 叛徒编号：0 = 司令，1..n−1 = 副官，null = 没有叛徒。 */
  traitor: number | null;
  /** 忠诚司令的命令（司令是叛徒时不用）。 */
  order: V;
  /** 叛徒发出的消息：司令叛徒时 lies[副官] = 发给他的命令；副官叛徒时 lies[收件副官] = 转告的内容。 */
  lies: Record<number, V>;
  tie: Tie;
};

export type Msg = { from: number; value: V; lie: boolean };

export type Result = {
  /** step1[L] = 司令发给副官 L 的命令。 */
  step1: Record<number, { value: V; lie: boolean }>;
  /** received[L] = 副官 L 收到的全部消息，第一条来自司令，其余是其他副官的转告（按编号）。 */
  received: Record<number, Msg[]>;
  /** decisions[i]：忠诚副官的决定；司令和叛徒为 null。 */
  decisions: (V | null)[];
  /** IC1：所有忠诚副官的决定相同。 */
  ic1: boolean;
  /** IC2：司令忠诚时，忠诚副官都服从他；司令是叛徒时为 null。 */
  ic2: boolean | null;
  messages: number;
};

const flip = (v: V): V => (v === "attack" ? "retreat" : "attack");

export function majority(values: V[], tie: Tie, fromCommander: V): V {
  const a = values.filter((v) => v === "attack").length;
  const r = values.length - a;
  if (a > r) return "attack";
  if (r > a) return "retreat";
  return tie === "commander" ? fromCommander : tie;
}

/** 叛徒的默认策略：司令叛徒交替发“进攻/撤退”；副官叛徒把听到的反着转告。 */
export function defaultLies(n: number, traitor: number | null, order: V): Record<number, V> {
  const out: Record<number, V> = {};
  if (traitor === null) return out;
  const lts = Array.from({ length: n - 1 }, (_, i) => i + 1);
  if (traitor === 0) {
    lts.forEach((L, i) => (out[L] = i % 2 === 0 ? "attack" : "retreat"));
  } else {
    for (const L of lts) if (L !== traitor) out[L] = flip(order);
  }
  return out;
}

export function runOM1(s: Scenario): Result {
  const { n, traitor, order, lies, tie } = s;
  const lts = Array.from({ length: n - 1 }, (_, i) => i + 1);
  const step1: Result["step1"] = {};
  for (const L of lts) {
    if (traitor === 0) {
      const v = lies[L] ?? "attack";
      step1[L] = { value: v, lie: v !== order };
    } else step1[L] = { value: order, lie: false };
  }
  // 司令是叛徒时，“说谎”标记没有意义：他发什么都算他的选择；用“和发给其他人的是否不同”来标记更直观。
  if (traitor === 0) {
    const vals = lts.map((L) => step1[L].value);
    const split = new Set(vals).size > 1;
    for (const L of lts) step1[L] = { value: step1[L].value, lie: split };
  }
  const received: Result["received"] = {};
  for (const L of lts) {
    const msgs: Msg[] = [{ from: 0, value: step1[L].value, lie: step1[L].lie }];
    for (const K of lts) {
      if (K === L) continue;
      const truth = step1[K].value;
      const v = K === traitor ? (lies[L] ?? flip(truth)) : truth;
      msgs.push({ from: K, value: v, lie: K === traitor && v !== truth });
    }
    received[L] = msgs;
  }
  const decisions: (V | null)[] = Array.from({ length: n }, () => null);
  for (const L of lts) {
    if (L === traitor) continue;
    decisions[L] = majority(received[L].map((m) => m.value), tie, step1[L].value);
  }
  const loyal = lts.filter((L) => L !== traitor).map((L) => decisions[L]!);
  const ic1 = loyal.every((v) => v === loyal[0]);
  const ic2 = traitor === 0 ? null : loyal.every((v) => v === order);
  return { step1, received, decisions, ic1, ic2, messages: messageCount(n, 1) };
}

/** OM(m) 发出的消息总数：(n−1) + (n−1)(n−2) + … + (n−1)(n−2)…(n−m−1)。 */
export function messageCount(n: number, m: number): number {
  let total = 0, term = 1;
  for (let k = 0; k <= m; k++) {
    term *= n - 1 - k;
    total += term;
  }
  return total;
}

/** 叛徒所有可能的发法（司令叛徒：发给每个副官的命令；副官叛徒：转告给每个其他副官的内容）。 */
export function allLies(n: number, traitor: number): Record<number, V>[] {
  const targets = Array.from({ length: n - 1 }, (_, i) => i + 1).filter((x) => x !== traitor);
  const out: Record<number, V>[] = [];
  for (let m = 0; m < 1 << targets.length; m++) {
    const r: Record<number, V> = {};
    targets.forEach((t, i) => (r[t] = (m >> i) & 1 ? "retreat" : "attack"));
    out.push(r);
  }
  return out;
}

/** 找一个让当前平票规则失败（违反 IC1 或 IC2）的叛徒安排；找不到返回 null。优先找副官叛徒的情形。 */
export function failingScenario(n: 3 | 4, tie: Tie): Scenario | null {
  const order: V[] = ["attack", "retreat"];
  const traitors = [...Array.from({ length: n - 1 }, (_, i) => n - 1 - i), 0];
  for (const t of traitors) {
    for (const o of order) {
      for (const lies of allLies(n, t)) {
        const s: Scenario = { n, traitor: t, order: o, lies, tie };
        const r = runOM1(s);
        if (!r.ic1 || r.ic2 === false) return s;
      }
    }
  }
  return null;
}
