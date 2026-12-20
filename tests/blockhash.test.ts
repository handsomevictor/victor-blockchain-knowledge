import { describe, it, expect } from "vitest";
import { blockHash, chainHashes } from "../src/lib/blockhash";
import { chapters } from "../src/data/chapters";

describe("chapter hash chain", () => {
  it("starts from an all-zero prev hash", async () => {
    expect((await blockHash(1)).prev).toBe("0".repeat(64));
  });
  it("links each block to the previous block's hash", async () => {
    const one = await blockHash(1);
    const two = await blockHash(2);
    expect(two.prev).toBe(one.hash);
  });
  it("produces 64-char lowercase hex", async () => {
    expect((await blockHash(17)).hash).toMatch(/^[0-9a-f]{64}$/);
  });
  it("changes the tip when an early chapter changes", async () => {
    const tip = (await chainHashes(chapters))[29].hash;
    const edited = chapters.map((c) => (c.height === 1 ? { ...c, title: c.title + "!" } : c));
    const tip2 = (await chainHashes(edited))[29].hash;
    expect(tip2).not.toBe(tip);
  });
});
