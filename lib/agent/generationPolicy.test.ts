import { describe, expect, it } from "vitest";
import { generationPolicy, nextPlanningTarget } from "./generationPolicy";
describe("rolling generation policy", () => {
  it("keeps legacy runs finite", () => { expect(generationPolicy(undefined)).toEqual({ continuous: false, planning_window: 10, max_state_changes: 30, judge_mode: "shadow" }); });
  it("does not accept a malformed policy", () => { expect(() => generationPolicy({ continuous: "true" })).toThrow(); });
  it("bounds the per-chapter state-change cap at 5..40 and defaults it to 30", () => {
    expect(generationPolicy({}).max_state_changes).toBe(30);
    expect(generationPolicy({ max_state_changes: 5 }).max_state_changes).toBe(5);
    expect(generationPolicy({ max_state_changes: 40 }).max_state_changes).toBe(40);
    expect(() => generationPolicy({ max_state_changes: 4 })).toThrow();
    expect(() => generationPolicy({ max_state_changes: 41 })).toThrow();
  });
  it("does not impose an 80 or 1000 chapter ceiling", () => { expect(nextPlanningTarget(1000, 10)).toBe(1010); });
  it("guards against database integer overflow", () => { expect(() => nextPlanningTarget(2_147_483_640, 10)).toThrow("数据库上限"); });
});

import { StartRequestSchema } from "./autoGeneration";
describe("explicit continuous budgets", () => {
  it("requires a chosen budget policy and quality checkpoint", () => {
    expect(StartRequestSchema.safeParse({continuous: true}).success).toBe(false);
    expect(StartRequestSchema.safeParse({continuous: true, unlimited_budget: true, checkpoint_mode: "none"}).success).toBe(false);
    expect(StartRequestSchema.safeParse({continuous: true, unlimited_budget: true, cost_cap_cny: 5}).success).toBe(false);
  });
  it("allows unlimited spend with an exact experimental stop and optional daily cap", () => {
    const config = StartRequestSchema.parse({continuous: true, unlimited_budget: true, stop_after_chapter: 100, daily_cost_cap_cny: 5});
    expect(config.stop_after_chapter).toBe(100); expect(config.cost_cap_cny).toBeUndefined();
  });
  it("validates optional per-agent model overrides", () => {
    const parsed = generationPolicy({
      model: "deepseek-chat",
      agent_models: { writer: "claude-sonnet", summarizer: "deepseek-fast" },
    });
    expect(parsed.agent_models).toEqual({ writer: "claude-sonnet", summarizer: "deepseek-fast" });
    expect(() => generationPolicy({ agent_models: { unknown_role: "x" } })).toThrow();
  });
  it("validates judge_macro_threshold and judge_max_revisions bounds", () => {
    const parsed = generationPolicy({ judge_mode: "enforce", judge_macro_threshold: 6.5, judge_max_revisions: 2 });
    expect(parsed.judge_macro_threshold).toBe(6.5);
    expect(parsed.judge_max_revisions).toBe(2);
    expect(() => generationPolicy({ judge_macro_threshold: 10.5 })).toThrow();
    expect(() => generationPolicy({ judge_max_revisions: 3 })).toThrow();
  });
});
