import { describe, it, expect } from "vitest";
import { KINDS, assess, rows, hint, CHECKS, FOOT, DEFAULT_KIND, type KindId } from "../src/widgets/keyexposure/keyexposure";

const ids = KINDS.map((k) => k.id);
const NO = { shown: false, otherChain: false }, SHOWN = { shown: true, otherChain: false }, OTHER = { shown: false, otherChain: true }, BOTH = { shown: true, otherChain: true };

describe("list of address types", () => {
  it("labels, in order", () => {
    expect(KINDS.map((k) => [k.id, k.label])).toEqual([
      ["p2pk", "比特币：早期“直接付给公钥”（P2PK）"],
      ["p2pkh-fresh", "比特币：1… 或 3…，收过钱，从没花过"],
      ["p2pkh-used", "比特币：1… 或 3…，花过，里面还有钱"],
      ["p2wpkh-fresh", "比特币：bc1q…，收过钱，从没花过"],
      ["p2wpkh-used", "比特币：bc1q…，花过，里面还有钱"],
      ["p2tr", "比特币：bc1p…（Taproot）"],
      ["eth-fresh", "以太坊普通账户：只收过钱，什么都没签过"],
      ["eth-used", "以太坊普通账户：发过交易"],
      ["eth-contract", "以太坊合约钱包（例如多签）"],
      ["solana", "Solana 普通钱包"],
    ]);
  });
});

describe("classification (hand-written truth table, chapter 5.2 and BIP-360)", () => {
  const onchain: Record<KindId, "yes" | "no" | "depends"> = {
    p2pk: "yes", "p2pkh-fresh": "no", "p2pkh-used": "yes", "p2wpkh-fresh": "no", "p2wpkh-used": "yes",
    p2tr: "yes", "eth-fresh": "no", "eth-used": "yes", "eth-contract": "depends", solana: "yes",
  };
  it.each(ids)("%s", (id) => {
    const r = assess(id, NO);
    expect(r.exposed).toBe(onchain[id]);
    expect(r.long.level).toBe({ yes: "high", no: "low", depends: "mid" }[onchain[id]]);
  });
  it("sharing the key elsewhere only changes the hidden ones: from low to “some people know it”", () => {
    for (const id of ids) {
      const a = assess(id, NO), b = assess(id, SHOWN);
      if (onchain[id] === "no") { expect(b.exposed).toBe("shared"); expect(b.long.level).toBe("mid"); }
      else expect(b).toEqual(a);
    }
  });
  it("spent on another chain = the key is on a public ledger: same verdict as “already public”", () => {
    for (const id of ids) for (const f of [OTHER, BOTH]) {
      if (onchain[id] !== "no") { expect(assess(id, f)).toEqual(assess(id, NO)); continue; }
      expect(assess(id, f)).toEqual({
        exposed: "yes", badge: "公钥已经公开",
        when: "你用同一把钥匙在别的链上花过钱，公钥已经写在那条链上，谁都查得到。",
        long: { level: "high", text: "有。攻击者可以慢慢算，几天、几个月都行。" },
        short: { level: "mid", text: "也有，但攻击者用不着抢时间：公钥早就在另一条链上。" },
        todo: id === "eth-fresh"
          ? "和发过交易的账户一样：今天什么都不用做，等钱包支持抗量子签名后再换。同一把钥匙在各条 EVM 链上通用，这很正常。"
          : "把余额转到自己钱包里一个新的、没花过的地址。两条链不要共用同一把钥匙。",
      });
    }
  });
  it("no type is free of the short-range risk", () => { for (const id of ids) for (const s of [NO, SHOWN, OTHER, BOTH]) expect(assess(id, s).short.level).not.toBe("low"); });
});

describe("sentences", () => {
  it("P2PK", () => expect(assess("p2pk", NO)).toEqual({
    exposed: "yes", badge: "公钥已经公开",
    when: "收到钱的那一刻：锁里直接写着公钥。",
    long: { level: "high", text: "有。攻击者可以慢慢算，几天、几个月都行。" },
    short: { level: "mid", text: "也有，但攻击者用不着抢时间：公钥早就在链上。" },
    todo: "主人还在的话，可以把钱转到一个新的、只露哈希的地址。主人已经丢了钥匙的，谁也帮不上忙，这就是“旧币怎么办”的争论。",
  }));
  it("fresh bc1q", () => expect(assess("p2wpkh-fresh", NO)).toEqual({
    exposed: "no", badge: "公钥还藏着",
    when: "第一次花钱时，见证里会写出公钥。",
    long: { level: "low", text: "暂时没有。链上只有公钥的哈希，量子计算机也推不回去。" },
    short: { level: "mid", text: "有。花钱的那几分钟，公钥已经公开、交易还没进块，足够快的机器可以抢跑。" },
    todo: "现在什么都不用做。花过一次以后，别再用这个地址收钱。",
  }));
  it("fresh bc1q whose key was shared", () => {
    const r = assess("p2wpkh-fresh", SHOWN);
    expect(r.badge).toBe("链上藏着，但有人见过公钥");
    expect(r.long).toEqual({ level: "mid", text: "看见过公钥的人（或拿到他们数据的人）可以慢慢算。" });
    expect(r.todo).toBe("现在不用慌。以后换新地址时，别再把扩展公钥或签名交给不需要它的服务。");
  });
  it("used and Taproot say when the key came out", () => {
    expect(assess("p2pkh-used", NO).when).toBe("第一次花钱时就公开了，以后再也藏不回去。");
    expect(assess("p2wpkh-used", NO).when).toBe("第一次花钱时就公开了，以后再也藏不回去。");
    expect(assess("p2tr", NO).when).toBe("收到钱的那一刻：地址里装的就是（调整过的）公钥，不是哈希。");
    expect(assess("p2wpkh-used", NO).todo).toBe("停止重复使用：把余额转到自己钱包里一个新的、没花过的地址。");
    expect(assess("p2tr", NO).todo).toBe("不急。想把公钥藏起来，可以转到一个新的 bc1q… 地址；代价是手续费和 Taproot 的一些功能。");
  });
  it("Ethereum", () => {
    expect(assess("eth-fresh", NO).when).toBe("第一次发交易时。签 permit、签登录消息，也会让看到签名的人算出公钥。");
    expect(assess("eth-fresh", NO).todo).toBe("现在什么都不用做。这个状态也保不住多久：发一次交易就结束了。");
    expect(assess("eth-used", NO).when).toBe("第一次发交易时就公开了：任何人都能从签名算出公钥。");
    expect(assess("eth-used", NO).todo).toBe("以太坊基金会给大多数人的建议是：今天什么都不用做，等钱包支持抗量子签名后再换。");
    expect(assess("eth-contract", NO)).toEqual({
      exposed: "depends", badge: "要看是谁在控制它",
      when: "合约本身没有私钥。要看每个签名人的公钥有没有公开；发过交易的签名人，公钥都公开了。",
      long: { level: "mid", text: "凑够门槛需要几把钥匙，攻击者就要破解几把。" },
      short: { level: "mid", text: "有，但同样要在进块前凑够所有需要的签名。" },
      todo: "好处是可以换签名人而不换地址：将来能直接换成抗量子的签名方式。",
    });
  });
  it("fresh 1… and fresh Ethereum: exact wording of when and of the short window", () => {
    expect(assess("p2pkh-fresh", NO).when).toBe("第一次花钱时，解锁数据里会写出公钥（或含公钥的脚本）。");
    expect(assess("eth-fresh", NO).short).toEqual({ level: "mid", text: "有，但以太坊 12 秒一块，窗口比比特币短得多。" });
    expect(assess("eth-fresh", SHOWN).short).toEqual(assess("eth-fresh", NO).short);
  });
  it("Solana", () => {
    const r = assess("solana", NO);
    expect(r.when).toBe("从地址存在的那一刻起：地址就是公钥本身。");
    expect(r.todo).toBe("今天什么都不用做。Solana 的计划是让钱包登记一把备用的抗量子公钥，地址不变。");
  });
  it("never promises safety, never names a price or a purchase", () => {
    for (const id of ids) for (const s of [NO, SHOWN, OTHER, BOTH]) { const t = JSON.stringify(assess(id, s)); expect(t).not.toMatch(/绝对|永远安全|一定安全|买入|卖出|undefined/); }
  });
});

describe("what the panel shows", () => {
  it("rows: label, level word and text belong together", () => {
    expect(rows(assess("p2wpkh-fresh", NO))).toEqual([
      { label: "什么时候公开", level: null, word: "", text: "第一次花钱时，见证里会写出公钥。" },
      { label: "长程攻击", level: "low", word: "低", text: "暂时没有。链上只有公钥的哈希，量子计算机也推不回去。" },
      { label: "短程攻击", level: "mid", word: "中", text: "有。花钱的那几分钟，公钥已经公开、交易还没进块，足够快的机器可以抢跑。" },
      { label: "可以做什么", level: null, word: "", text: "现在什么都不用做。花过一次以后，别再用这个地址收钱。" },
    ]);
    expect(rows(assess("p2pk", NO)).map((r) => r.word)).toEqual(["", "高", "中", ""]);
    expect(rows(assess("eth-contract", NO)).map((r) => r.word)).toEqual(["", "中", "中", ""]);
  });
  it("check boxes, footnote, starting choice", () => {
    expect(CHECKS).toEqual([
      { id: "shown", label: "我把扩展公钥（xpub）导出给过别的服务，或用它签过登录消息" },
      { id: "otherChain", label: "我用同一把钥匙在别的链上花过钱（例如比特币分叉出的 BCH，或另一条 EVM 链）" },
    ]);
    expect(FOOT).toBe("高、中、低比较的是“如果有一天出现了能破解的机器，先轮到谁”，不是说今天有危险。这里不需要、也不要输入任何真实地址或钥匙。");
    expect(DEFAULT_KIND).toBe("p2wpkh-fresh");
  });
  it("hint appears only when a tick changes nothing", () => {
    for (const id of ids) {
      expect(hint(id, NO)).toBeNull();
      const want = onchainHidden(id) ? null : id === "eth-contract" ? "勾选不改变这种地址的结论：要看它的签名人。" : "勾选不改变这种地址的结论：公钥本来就公开了。";
      for (const f of [SHOWN, OTHER, BOTH]) expect(hint(id, f)).toBe(want);
    }
  });
});
const onchainHidden = (id: KindId) => ["p2pkh-fresh", "p2wpkh-fresh", "eth-fresh"].includes(id);
