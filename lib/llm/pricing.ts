export interface ModelPricing {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export interface CacheTokenUsage {
  readTokens?: number;
  writeTokens?: number;
  /** True for providers (e.g. OpenAI/DeepSeek) whose `tokenIn` already includes `readTokens`. */
  readIncludedInInput?: boolean;
}

/** CNY per million tokens. Overrides use exact model names, with '*' as fallback. */
export function calculateModelCost(
  tokenIn: number,
  tokenOut: number,
  model: string,
  pricing?: ModelPricing,
  cacheUsage?: CacheTokenUsage,
): number {
  if (!pricing && process.env.LLM_PRICING_JSON) {
    const rates = JSON.parse(process.env.LLM_PRICING_JSON) as Record<string, ModelPricing>;
    pricing = rates[model] ?? rates["*"];
  }
  pricing ??= model.includes("reasoner") || model.includes("r1")
    ? { input: 4, output: 16 } : { input: 1, output: 2 };
  const extraRates = [pricing.cacheRead, pricing.cacheWrite].filter((n): n is number => n !== undefined);
  if (![pricing.input, pricing.output, ...extraRates].every(n => Number.isFinite(n) && n >= 0)) {
    throw new Error(`Invalid LLM pricing for ${model}`);
  }
  const readTokens = Math.max(0, cacheUsage?.readTokens ?? 0);
  const writeTokens = Math.max(0, cacheUsage?.writeTokens ?? 0);
  if (readTokens > 0 || writeTokens > 0) {
    const cacheReadRate = pricing.cacheRead ?? pricing.input * 0.1;
    const cacheWriteRate = pricing.cacheWrite ?? pricing.input * 1.25;
    const billableInput = cacheUsage?.readIncludedInInput ? Math.max(0, tokenIn - readTokens) : tokenIn;
    return (
      billableInput * pricing.input
      + readTokens * cacheReadRate
      + writeTokens * cacheWriteRate
      + tokenOut * pricing.output
    ) / 1_000_000;
  }
  return (tokenIn * pricing.input + tokenOut * pricing.output) / 1_000_000;
}
