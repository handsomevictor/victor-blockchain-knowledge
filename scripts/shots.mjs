// 本地视觉检查：用本机 Chrome 截图。用法：node scripts/shots.mjs <outdir> <path> [<path>...]
import { chromium } from "playwright-core";
const [outdir, ...paths] = process.argv.slice(2);
const BASE = process.env.SHOT_BASE || "http://localhost:4321/victor-blockchain-knowledge";
const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const configs = [
  { tag: "desktop-light", viewport: { width: 1280, height: 900 }, scheme: "light" },
  { tag: "desktop-dark", viewport: { width: 1280, height: 900 }, scheme: "dark" },
  { tag: "mobile-light", viewport: { width: 390, height: 844 }, scheme: "light" },
];
for (const cfg of configs) {
  const page = await browser.newPage({ viewport: cfg.viewport, colorScheme: cfg.scheme, deviceScaleFactor: 1 });
  for (const p of paths) {
    await page.goto(BASE + p, { waitUntil: "networkidle" });
    const overflow = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const wide = [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > w + 1);
      return { scrollWidth: document.documentElement.scrollWidth, clientWidth: w, culprits: wide.slice(0, 5).map((e) => e.tagName + "." + (e.className?.baseVal ?? e.className)) };
    });
    const name = `${outdir}/${cfg.tag}${p.replace(/\//g, "_") || "_home"}.png`;
    await page.screenshot({ path: name, fullPage: true });
    console.log(cfg.tag, p, JSON.stringify(overflow));
  }
  await page.close();
}
await browser.close();
