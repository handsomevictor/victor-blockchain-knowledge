import { describe, it, expect } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { SCENARIOS, trace, hash160Hex, itemLabel, type Item } from "../src/widgets/script/script";

// 脚本里的签名、公钥都是符号（⟨sig_Alice⟩、⟨pubKey_Alice⟩），不是任何真实的密钥或签名。
// 哈希是对占位文字真算的 HASH160，只用来演示“对得上 / 对不上”。

const last = <T,>(xs: T[]) => xs[xs.length - 1];
const byId = (id: string) => {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`no scenario ${id}`);
  return s;
};

describe("HASH160 of placeholders", () => {
  it("is RIPEMD-160(SHA-256(text)) and differs per person", () => {
    const t = "示意公钥：Alice";
    expect(hash160Hex(t)).toBe(bytesToHex(ripemd160(sha256(new TextEncoder().encode(t)))));
    expect(hash160Hex(t)).toHaveLength(40);
    expect(hash160Hex(t)).not.toBe(hash160Hex("示意公钥：Mallory"));
  });
});

describe("P2PKH", () => {
  it("Alice's own signature and public key: every step runs and the stack ends with TRUE", () => {
    const tr = trace(byId("p2pkh-ok"));
    const end = last(tr);
    expect(end.status).toBe("ok");
    // 2 次压栈（解锁）+ 5 条锁定脚本指令 = 7 步，加初始状态共 8 个快照
    expect(tr.length).toBe(8);
    expect(end.stack).toEqual([{ kind: "bool", v: true }]);
    // 第 3 步 OP_DUP 之后栈里有两份公钥
    const afterDup = tr[3];
    expect(afterDup.stack.map((i: Item) => i.kind)).toEqual(["sig", "pub", "pub"]);
  });
  it("Mallory's own key: the hash does not match, fails at OP_EQUALVERIFY", () => {
    const end = last(trace(byId("p2pkh-wrongkey")));
    expect(end.status).toBe("fail");
    expect(end.failedOp).toBe("OP_EQUALVERIFY");
  });
  it("Alice's public key with Mallory's signature: fails at OP_CHECKSIG (pushes FALSE)", () => {
    const end = last(trace(byId("p2pkh-wrongsig")));
    expect(end.status).toBe("fail");
    expect(end.failedOp).toBe("OP_CHECKSIG");
    expect(end.stack).toEqual([{ kind: "bool", v: false }]);
  });
});

describe("P2SH 2-of-3 multisig", () => {
  it("signatures from A and C in key order: passes both stages", () => {
    const tr = trace(byId("p2sh-ok"));
    const end = last(tr);
    expect(end.status).toBe("ok");
    expect(tr.some((s) => s.phase === "redeem")).toBe(true);
    expect(end.stack).toEqual([{ kind: "bool", v: true }]);
  });
  it("same two signatures in the wrong order: fails", () => {
    const end = last(trace(byId("p2sh-order")));
    expect(end.status).toBe("fail");
    expect(end.failedOp).toBe("OP_CHECKMULTISIG");
  });
  it("only one valid signature: fails", () => {
    const end = last(trace(byId("p2sh-onesig")));
    expect(end.status).toBe("fail");
    expect(end.failedOp).toBe("OP_CHECKMULTISIG");
  });
  it("a different redeem script: fails at stage 1 (hash mismatch at OP_EQUAL)", () => {
    const tr = trace(byId("p2sh-wrongscript"));
    const end = last(tr);
    expect(end.status).toBe("fail");
    expect(tr.some((s) => s.phase === "redeem")).toBe(false);
  });
});

describe("OP_RETURN", () => {
  it("fails immediately, whatever the unlocking data", () => {
    const tr = trace(byId("opreturn"));
    const end = last(tr);
    expect(end.status).toBe("fail");
    expect(end.failedOp).toBe("OP_RETURN");
  });
});

describe("every scenario", () => {
  it("terminates, has a Chinese message on every step, and matches its declared outcome", () => {
    for (const s of SCENARIOS) {
      const tr = trace(s);
      expect(tr.length).toBeLessThan(40);
      for (const st of tr) expect(st.msg).toMatch(/[\u4e00-\u9fff]/);
      expect(last(tr).status).toBe(s.expect);
      for (const st of tr.slice(0, -1)) expect(st.status).toBe("running");
    }
  });
  it("labels symbols with angle brackets", () => {
    expect(itemLabel({ kind: "sig", who: "Alice" })).toBe("⟨sig_Alice⟩");
    expect(itemLabel({ kind: "pub", who: "Alice" })).toBe("⟨pubKey_Alice⟩");
  });
});
