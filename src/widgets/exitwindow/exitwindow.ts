// “退出窗口”计算器与 Stage 0/1/2 对照表的纯逻辑。
// 退出窗口（L2BEAT / ETHBEAT 风险玫瑰图的口径）= 升级延迟 − 退出所需的时间。
// 退出所需时间 = 强制包含的最长等待（排序器不理你时，经 L1 把提款交易塞进去）+ 提款等待（挑战期或等证明）。
// 阶段门槛（ETHBEAT stages 页）：Stage 1 要求委员会以外的人发起的升级至少给 7 天；Stage 2 要求任何升级至少 30 天。

export type WindowInput = { upgradeDelayDays: number; forceHours: number; withdrawDays: number };

export function exitWindow(x: WindowInput): number {
  return x.upgradeDelayDays - (x.forceHours / 24 + x.withdrawDays);
}

export type Verdict = { level: "none" | "short" | "stage1" | "stage2"; text: string };

export function stageVerdict(days: number): Verdict {
  if (days < 0) return { level: "none", text: "升级生效时你还没走完退出流程：恶意升级来了，你来不及逃。" };
  if (days < 7) return { level: "short", text: "能逃，但时间太紧（不到 7 天），达不到 Stage 1 对普通升级的要求。" };
  if (days < 30) return { level: "stage1", text: "至少 7 天：满足 Stage 1 对“安全委员会以外的人发起的升级”的要求；不到 30 天，还不够 Stage 2。" };
  return { level: "stage2", text: "至少 30 天：满足 Stage 2 对任何升级的要求。" };
}

export type StageId = 0 | 1 | 2;
export type ScenarioId = "down" | "badroot" | "upgrade" | "council";
export type Level = "safe" | "delay" | "risk";

export const STAGES: { id: StageId; name: string; trust: string }[] = [
  { id: 0, name: "Stage 0", trust: "基本上要相信运营团队（多签）不作恶、不出错。" },
  { id: 1, name: "Stage 1", trust: "要相信安全委员会（至少 8 人，需 75% 以上同意）里不会有 3/4 的人串通或被盗。" },
  { id: 2, name: "Stage 2", trust: "只要相信代码和以太坊本身；有人想改规则，你至少有 30 天离开。" },
];

export const SCENARIOS: { id: ScenarioId; label: string }[] = [
  { id: "down", label: "排序器宕机或审查我" },
  { id: "badroot", label: "有人提交假的状态根" },
  { id: "upgrade", label: "项目方推一次恶意升级" },
  { id: "council", label: "安全委员会多数被攻破" },
];

const TABLE: Record<StageId, Record<ScenarioId, { level: Level; text: string }>> = {
  0: {
    down: { level: "risk", text: "不一定有逃生舱：有的项目支持经 L1 强制包含，有的只能等运营者恢复。Stage 0 对此不作保证。" },
    badroot: { level: "risk", text: "Stage 0 要求有一套能用的证明系统，但运营者往往能绕过它：合约可以被即时升级，或者只有白名单里的人能提交证明、发起挑战。拦不拦得住，最终看运营者。" },
    upgrade: { level: "risk", text: "团队多签可以即时升级合约，把桥里的逻辑换成任何东西，包括把钱转走。你没有时间离开。" },
    council: { level: "risk", text: "往往没有符合标准的安全委员会，权力直接在团队多签手里，结果同上。" },
  },
  1: {
    down: { level: "delay", text: "可以经 L1 强制包含自己的提款交易（要多等几小时到几天，各项目不同），钱仍然取得出来。" },
    badroot: { level: "safe", text: "证明系统对外开放：乐观型任何人都能挑战，ZK 型状态根必须附有效性证明。假状态根过不了关。" },
    upgrade: { level: "delay", text: "安全委员会以外的人发起的升级，至少给你 7 天退出窗口：不同意就先把钱提走。" },
    council: { level: "risk", text: "安全委员会 75% 以上的人串通或被盗，可以即时升级、拦住提款。这是 Stage 1 剩下的那一份信任。" },
  },
  2: {
    down: { level: "delay", text: "和 Stage 1 一样：经 L1 强制包含，多等一阵，钱取得出来。" },
    badroot: { level: "safe", text: "证明系统对任何人开放，假状态根过不了关。" },
    upgrade: { level: "delay", text: "任何升级（包括 DAO 投票通过的）都至少给 30 天退出窗口。" },
    council: { level: "safe", text: "安全委员会只能在“链上可证明的 bug”出现时介入，平时没有权力改规则、动你的钱。" },
  },
};

export function outcome(stage: StageId, scenario: ScenarioId): { level: Level; text: string } {
  return TABLE[stage][scenario];
}

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function parseDays(text: string, min: number, max: number, name: string): Parsed {
  const t = text.trim();
  if (t === "") return { ok: false, error: `请填写${name}。` };
  if (t.startsWith("-")) return { ok: false, error: `${name}不能是负数。` };
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: `${name}要填一个普通数字（如 7 或 0.5）。` };
  const v = Number(t);
  if (v < min || v > max) return { ok: false, error: `${name}要在 ${min} 到 ${max} 之间。` };
  return { ok: true, value: v };
}
