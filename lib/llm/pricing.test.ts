import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateModelCost } from "./pricing";
afterEach(() => vi.unstubAllEnvs());
describe("configurable model pricing", () => {
  it("uses model-specific rates", () => {
    vi.stubEnv("LLM_PRICING_JSON", JSON.stringify({ expensive: { input: 10, output: 30 }, "*": { input: 2, output: 4 } }));
    expect(calculateModelCost(1000, 500, "expensive")).toBe(0.025);
    expect(calculateModelCost(1000, 500, "other")).toBe(0.004);
  });
  it("rejects invalid rates", () => { expect(() => calculateModelCost(1, 1, "m", { input: -1, output: 1 })).toThrow(); });
  it("keeps the legacy estimate when no override exists", () => {
    vi.stubEnv("LLM_PRICING_JSON", ""); expect(calculateModelCost(1_000_000, 0, "deepseek-chat")).toBe(1);
    expect(calculateModelCost(0, 1_000_000, "deepseek-reasoner")).toBe(16);
  });
  it("prices cached reads and writes accurately for both inclusive and exclusive input counts", () => {
    // DeepSeek-style: tokenIn includes cached read tokens (default cacheRead = 0.1 * input)
    const inclusiveCost = calculateModelCost(
      1_000_000,
      0,
      "deepseek-chat",
      { input: 2, output: 8 },
      { readTokens: 800_000, readIncludedInInput: true },
    );
    expect(inclusiveCost).toBeCloseTo((200_000 * 2 + 800_000 * 0.2) / 1_000_000, 6);

    // Anthropic-style: input_tokens excludes cache_read and cache_creation tokens
    const exclusiveCost = calculateModelCost(
      100_000,
      50_000,
      "claude-sonnet",
      { input: 10, output: 30, cacheRead: 1, cacheWrite: 12.5 },
      { readTokens: 500_000, writeTokens: 200_000, readIncludedInInput: false },
    );
    expect(exclusiveCost).toBeCloseTo(
      (100_000 * 10 + 500_000 * 1 + 200_000 * 12.5 + 50_000 * 30) / 1_000_000,
      6,
    );
  });
  it("rejects invalid cache pricing rates", () => {
    expect(() => calculateModelCost(1, 1, "m", { input: 1, output: 1, cacheRead: -0.5 })).toThrow();
  });
});
