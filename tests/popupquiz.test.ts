import { describe, it, expect } from "vitest";
import { CARDS, CHOICES, grade, summary, type Choice } from "../src/widgets/popupquiz/popupquiz";

// 每题的标准答案、关键一行、完整解释：手写，改题目时必须一起改。
const KEY: [string, Choice, string, string][] = [
  ["connect", "sign", "请求", "“连接”只把你的地址告诉网页，让它能查余额、向你发起请求；这一步动不了资产。前提是网址没错，而且后面每一个弹窗都另外再看。"],
  ["limited", "sign", "数量", "授权的数量正好等于这次要换的数量，被授权的合约也和官方文档写的一致。用完额度就归零，之后它想再拉币，得重新问你。"],
  ["poison", "reject", "收款地址", "开头和结尾一样，中间不一样：这很像“地址投毒”。有人造了一个相似地址，给你转一点零钱，让它混进你的转账记录。取消，回到交易所页面重新复制，再逐位核对整个地址。"],
  ["login", "sign", "消息里的网站", "这是登录签名：证明“这个地址是我的”，不付 gas，也不是授权。消息里写的网站和地址栏一致，内容也看得懂，可以签。"],
  ["permit", "reject", "被授权者", "页面说是“新版服务条款”，弹窗却是一份代币授权：把全部 USDC 的动用权交给一个没见过的地址，十年有效。这种签名不花 gas，签完你的记录里也看不到，但对方可以拿去上链拉走币。官方网站被劫持时，也会出现这种弹窗。"],
  ["unlimited", "stop", "数量", "合约地址是对的，但授权是“无限”：以后你收到的 USDC，它也能动。先停下，把数量改成这次要存的 500，再继续。万一这个合约将来出漏洞，损失会小很多。"],
  ["simulate", "reject", "模拟结果", "页面说你会收到约 1,500 USDC，模拟却说你会再付出 3,000 USDC、什么也收不到。两边对不上时，以弹窗为准，拒绝。可能是网页被改过，也可能是网页出错，哪一种都不该签。"],
  ["wrongsite", "reject", "消息里的网站", "地址栏是一个网站，消息里写的却是另一个：有人想拿你的签名去别的网站冒充你登录。拒绝，关掉页面。"],
  ["pay", "sign", "收款地址", "代币、数量、完整地址都和你独立核对过的一样，可以签。转账发出后通常撤不回来，所以核对要在这一步做完。"],
  ["nft", "reject", "函数", "“免费铸造”不需要动你已有的 NFT。setApprovalForAll 是把这个系列的全部 NFT 交给对方处置，一次签名，整个系列都可能被转走。"],
  ["opaque", "stop", "数据", "弹窗没能翻译出内容，模拟也失败了：你不知道自己在同意什么，这叫盲签。先停下，换一个能解析、能模拟的钱包再看，或者去官方渠道问清楚；弄不明白就不签。"],
  ["delegate", "reject", "委托给", "这是 EIP-7702 委托：让一份代码接管你这个地址的行为，它可以一次转走多种代币。正规的升级由钱包自己提示，委托给钱包公布过的合约；陌生网页要你委托给一份没名字的代码，拒绝。"],
];

const right = (id: string) => KEY.find((k) => k[0] === id)![1];
const all = (f: (id: string) => Choice) => Object.fromEntries(CARDS.map((c) => [c.id, f(c.id)]));

describe("cards", () => {
  it("answers, clue lines and explanations are exactly the hand-written ones", () => {
    expect(CARDS.map((c) => [c.id, c.answer, c.clue, c.why])).toEqual(KEY);
  });
  it("covers every topic asked for, with a mix of answers in no obvious pattern", () => {
    expect(new Set(CARDS.map((c) => c.topic)).size).toBe(12);
    const n = (a: Choice) => CARDS.filter((c) => c.answer === a).length;
    expect([n("sign"), n("stop"), n("reject")]).toEqual([4, 2, 6]);
    expect(CARDS.map((c) => c.answer).join()).not.toMatch(/(sign,?){3}|(reject,?){4}/);
  });
  it.each(CARDS.map((c) => [c.id, c] as const))("%s: clue is a real row; placeholders only; no absolute promises", (_, c) => {
    expect(c.rows.map((r) => r[0])).toContain(c.clue);
    expect(c.rows.length).toBeGreaterThanOrEqual(3);
    const t = JSON.stringify(c);
    expect(t).not.toMatch(/0x[0-9a-fA-F]{6,}/);
    expect(t).not.toMatch(/https?:|\.com|\.org|\.xyz/); // 不写真实或像真的网址
    expect(t).not.toMatch(/一定安全|绝对|百分之百|永远不会|保证/);
    for (const [k, v] of c.rows) if (/^(收款地址|被授权者|操作者|委托给)$/.test(k)) expect(v, k).toMatch(/#\d+/);
  });
  it("the poisoned address looks alike at both ends only", () => {
    const row = (id: string, k: string) => CARDS.find((c) => c.id === id)!.rows.find((r) => r[0] === k)![1];
    expect(row("poison", "收款地址")).toBe("地址 #12（开头 A7、结尾 9C，中间和交易所页面不同）");
    expect(CARDS.find((c) => c.id === "poison")!.page).toContain("地址 #11");
  });
});

describe("grading", () => {
  it("right choice", () => {
    expect(grade(CARDS[0], "sign")).toEqual({ ok: true, risky: false, head: "对，这一个可以签。" });
    expect(grade(CARDS[2], "reject")).toEqual({ ok: true, risky: false, head: "对，应该拒绝。" });
    expect(grade(CARDS[5], "stop")).toEqual({ ok: true, risky: false, head: "对，先停下查清楚。" });
  });
  it("wrong choices: signing something you should not is the only risky mistake", () => {
    expect(grade(CARDS[2], "sign")).toEqual({ ok: false, risky: true, head: "危险：这一个不该签。" });
    expect(grade(CARDS[5], "sign")).toEqual({ ok: false, risky: true, head: "危险：签之前应该先停下。" });
    expect(grade(CARDS[2], "stop")).toEqual({ ok: false, risky: false, head: "停下来没有坏处，不过这里的信息已经够你直接拒绝。" });
    expect(grade(CARDS[5], "reject")).toEqual({ ok: false, risky: false, head: "拒绝不会丢钱，不过这里改一下再继续就行。" });
    expect(grade(CARDS[0], "reject")).toEqual({ ok: false, risky: false, head: "不签不会丢钱，不过这一个是正常操作。" });
    expect(grade(CARDS[0], "stop")).toEqual({ ok: false, risky: false, head: "谨慎没有坏处，不过这一个是正常操作。" });
    for (const c of CARDS) for (const k of Object.keys(CHOICES) as Choice[]) {
      const g = grade(c, k);
      expect(g.ok).toBe(k === right(c.id));
      expect(g.risky).toBe(k === "sign" && right(c.id) !== "sign");
    }
  });
});

describe("summary", () => {
  it("nothing answered yet", () => expect(summary({})).toEqual({ done: false, score: 0, answered: 0, risky: [], over: [], text: "一共 12 题，还没有开始。" }));
  it("in progress", () => {
    const s = summary({ connect: "sign", limited: "reject", poison: "sign" });
    expect(s).toEqual({ done: false, score: 1, answered: 3, risky: ["地址投毒"], over: ["有限授权"], text: "做了 3 题，对 1 题，还剩 9 题。" });
  });
  it("all right", () => expect(summary(all(right))).toEqual({ done: true, score: 12, answered: 12, risky: [], over: [], text: "12 题全对。真实的弹窗会更乱、更急，慢下来看关键那一行，同样管用。" }));
  it("always signing: 4 right, 8 dangerous", () => {
    const s = summary(all(() => "sign"));
    expect([s.score, s.risky.length, s.over.length]).toEqual([4, 8, 0]);
    expect(s.text).toBe("12 题做完，对 4 题。其中 8 题你签了不该签的，这是最要紧的：地址投毒、permit 签名、无限授权、模拟结果不符、登录网站不符、NFT 全部授权、看不懂的数据、EIP-7702 委托。");
  });
  it("always rejecting loses no money but blocks normal use", () => {
    const s = summary(all(() => "reject"));
    expect([s.score, s.risky.length, s.over.length]).toEqual([6, 0, 6]);
    expect(s.text).toBe("12 题做完，对 6 题。没有一题签了不该签的；另有 6 题偏谨慎，不会丢钱：连接钱包、有限授权、登录签名、无限授权、普通转账、看不懂的数据。");
  });
  it("mixed mistakes list both kinds", () => {
    const s = summary({ ...all(right), nft: "sign", pay: "stop" });
    expect(s.text).toBe("12 题做完，对 10 题。其中 1 题你签了不该签的，这是最要紧的：NFT 全部授权。另有 1 题偏谨慎，不会丢钱：普通转账。");
  });
  it("ignores unknown ids", () => expect(summary({ nope: "sign" }).answered).toBe(0));
});
