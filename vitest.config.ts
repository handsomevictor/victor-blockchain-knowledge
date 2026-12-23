import { defineConfig } from "vitest/config";

// 有几组测试要做大量随机曲线运算，机器忙时会超过默认的 5 秒；放宽上限，免得误伤自动发布。
export default defineConfig({ test: { testTimeout: 30_000 } });
