import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  novelCreate: vi.fn(),
  runCreate: vi.fn(),
  jobCreate: vi.fn(),
  kickWorker: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        novel: { create: mocks.novelCreate },
        novelGenerationRun: { create: mocks.runCreate },
        backgroundJob: { create: mocks.jobCreate },
      }),
  },
}));

vi.mock("@/lib/jobs/inProcessWorker", () => ({
  kickInProcessWorker: mocks.kickWorker,
}));

import { AUTOPILOT_TIERS, AutopilotLaunchSchema, derivePlaceholderTitle, startAutopilotNovel } from "./autopilot";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.novelCreate.mockImplementation(async ({ data }) => ({
    id: "novel-auto-1",
    title: data.title,
    user_id: data.user_id,
    profile: data.profile,
  }));
  mocks.runCreate.mockImplementation(async ({ data }) => ({
    id: "run-auto-1",
    ...data,
  }));
  mocks.jobCreate.mockResolvedValue({ id: "job-boot-1" });
  mocks.kickWorker.mockReturnValue(true);
});

describe("derivePlaceholderTitle", () => {
  it("extracts the opening clause cleanly and falls back on short inputs", () => {
    expect(derivePlaceholderTitle("《废柴剑修》，在火房觉醒上古剑魂。")).toBe("废柴剑修");
    expect(derivePlaceholderTitle("一个装傻的厨子其实是绝世高手，开局面临宗门大劫。")).toBe("一个装傻的厨子其实是绝世高手");
    expect(derivePlaceholderTitle("  !?  ")).toBe("未命名创作");
  });
});

describe("startAutopilotNovel", () => {
  it("creates novel, autonomous short-tier run, and bootstrap_novel job atomically then kicks worker", async () => {
    const parsed = AutopilotLaunchSchema.parse({
      idea: "废柴宗门火房弟子沈言雨夜觉醒上古剑魂，逆袭查清父母旧案。",
      tier: "short",
    });

    const result = await startAutopilotNovel("user-1", parsed);

    expect(result).toEqual({
      novel_id: "novel-auto-1",
      run_id: "run-auto-1",
      title: "废柴宗门火房弟子沈言雨夜觉醒上古剑魂",
      tier: "short",
      target_total_chapters: 10,
      initial_horizon: 10,
      cost_cap_cny: AUTOPILOT_TIERS.short.defaultCostCapCny,
      estimated_cost_range_cny: AUTOPILOT_TIERS.short.estimatedCostRangeCny,
    });

    expect(mocks.novelCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        user_id: "user-1",
        profile: expect.objectContaining({
          genre_main: "web",
          genre_sub: "都市脑洞",
          length: "short",
        }),
      }),
    });

    expect(mocks.runCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        novel_id: "novel-auto-1",
        user_id: "user-1",
        status: "planning",
        total_chapters: 10,
        cost_cap_cny: 15,
        config: expect.objectContaining({
          source: "autopilot",
          autonomous_loop: true,
          tier: "short",
          custom_title: false,
          continuous: false,
          self_heal_count: 0,
          flagged_chapters: [],
        }),
      }),
    });

    expect(mocks.jobCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        novel_id: "novel-auto-1",
        type: "bootstrap_novel",
        status: "pending",
        payload: {
          novel_id: "novel-auto-1",
          run_id: "run-auto-1",
          target_chapters: 10,
        },
      }),
    });
    expect(mocks.kickWorker).toHaveBeenCalledTimes(1);
  });

  it("configures long tier as continuous with stop_after_chapter=100 and custom title/budget overrides", async () => {
    const parsed = AutopilotLaunchSchema.parse({
      idea: "高武都市里靠修钟表续命的守时人，追查十年前城市停摆真相。",
      tier: "long",
      title: "逆时表匠",
      cost_cap_cny: 180,
      genre_sub: "科幻悬疑",
    });

    const result = await startAutopilotNovel("user-2", parsed);

    expect(result.title).toBe("逆时表匠");
    expect(result.target_total_chapters).toBe(100);
    expect(result.initial_horizon).toBe(10);
    expect(result.cost_cap_cny).toBe(180);
    expect(mocks.runCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        total_chapters: 10,
        cost_cap_cny: 180,
        config: expect.objectContaining({
          autonomous_loop: true,
          tier: "long",
          custom_title: true,
          continuous: true,
          stop_after_chapter: 100,
          planning_window: 10,
        }),
      }),
    });
  });
});
