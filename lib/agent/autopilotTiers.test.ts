import { describe, expect, it } from "vitest";
import {
  AUTOPILOT_GENRE_OPTIONS,
  AUTOPILOT_IDEA_EXAMPLES,
  AUTOPILOT_TIER_LIST,
  AUTOPILOT_TIERS,
} from "./autopilotTiers";

describe("autopilotTiers", () => {
  it("exposes three ordered tiers with increasing chapter counts and default caps", () => {
    expect(AUTOPILOT_TIER_LIST.map((t) => t.key)).toEqual(["short", "medium", "long"]);
    expect(AUTOPILOT_TIERS.short.chapters).toBe(10);
    expect(AUTOPILOT_TIERS.medium.chapters).toBe(30);
    expect(AUTOPILOT_TIERS.long.chapters).toBe(100);
    expect(AUTOPILOT_TIERS.long.continuous).toBe(true);
    for (const tier of AUTOPILOT_TIER_LIST) {
      expect(tier.defaultCostCapCny).toBeGreaterThan(0);
      expect(tier.label.length).toBeGreaterThan(0);
    }
  });

  it("provides curated starter examples that satisfy launch minimum idea length", () => {
    expect(AUTOPILOT_IDEA_EXAMPLES.length).toBeGreaterThanOrEqual(3);
    const validGenres = new Set(AUTOPILOT_GENRE_OPTIONS.map((g) => g.value));
    for (const example of AUTOPILOT_IDEA_EXAMPLES) {
      expect(example.idea.trim().length).toBeGreaterThanOrEqual(20);
      expect(validGenres.has(example.genre_main)).toBe(true);
      expect(example.genre_sub.length).toBeGreaterThan(0);
    }
  });
});
