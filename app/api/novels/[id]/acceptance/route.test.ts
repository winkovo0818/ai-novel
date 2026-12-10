import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequiredUserId: vi.fn(),
  novelFindUnique: vi.fn(),
  runFindFirst: vi.fn(),
  runUpdate: vi.fn(),
  jobFindMany: vi.fn(),
  snapshotFindMany: vi.fn(),
  loadStoryMemory: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getRequiredUserId: mocks.getRequiredUserId,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    novel: { findUnique: mocks.novelFindUnique },
    novelGenerationRun: { findFirst: mocks.runFindFirst, update: mocks.runUpdate },
    backgroundJob: { findMany: mocks.jobFindMany },
    judgeSnapshot: { findMany: mocks.snapshotFindMany },
  },
}));

vi.mock("@/lib/agent/storyMemory", () => ({
  loadStoryMemory: mocks.loadStoryMemory,
}));

import { GET, PATCH } from "./route";

const validBible = {
  meta: { suggested_title: "逆魂纪", alternative_titles: ["逆魂", "剑魂歌", "柴门"] },
  characters: [
    { role: "protagonist", name: "沈言", age: 16, appearance: "瘦削", personality: "冷静", catchphrase: "别乱说", abilities: ["剑魂"], goals: "查案", motivation: "复仇", secrets: ["剑鞘"], relations: [] },
    { role: "mentor", name: "几", age: "上古", appearance: "虚影", personality: "毒舌", catchphrase: "头疼", abilities: ["剑识"], goals: "复原", motivation: "赎罪", secrets: ["认识沈父"], relations: [] },
    { role: "antagonist", name: "蒋阶", age: 42, appearance: "白袍", personality: "伪善", catchphrase: "同心", abilities: ["驭心"], goals: "夺魂", motivation: "野心", secrets: ["主谋"], relations: [] },
  ],
  world: {
    setting_summary: "九州仙门衰落，剑魂为上古遗留核心力量，各大废柴宗门暗流涌动，少年修士在门规压迫下步步求生。",
    factions: [
      { name: "柴饦门", alignment: "中立", role: "主角宗门" },
      { name: "天代宗", alignment: "正道", role: "强敌" },
    ],
    rules: ["剑魂认主不可逆", "三年不出师即逐出"],
    geography: ["柴饦峰", "后山裂井"],
  },
  outline: {
    volume_1: {
      name: "柴门起",
      theme: "反击",
      chapter_count_estimate: 10,
      chapters: Array.from({ length: 10 }, (_, idx) => ({
        index: idx + 1,
        title: `第${idx + 1}章`,
        summary: `第${idx + 1}章大纲梗概，涵盖关键冲突、人物行动与伏笔推进。`,
      })),
    },
  },
  first_chapter_beats: Array.from({ length: 5 }, (_, idx) => ({
    beat: idx + 1,
    scene: `场景${idx + 1}`,
    purpose: `目的${idx + 1}`,
  })),
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getRequiredUserId.mockResolvedValue("user-1");
  mocks.jobFindMany.mockResolvedValue([]);
  mocks.snapshotFindMany.mockResolvedValue([
    { chapter_index: 1, heuristic_pct: 88.5, macro_score: 7.5, status: "ok" },
  ]);
  mocks.loadStoryMemory.mockResolvedValue({
    state: {
      plot_threads: [
        { title: "父母旧案", status: "resolved" },
        { title: "剑魂归源", status: "open", introduced_in: 1 },
      ],
      foreshadowing: [
        { clue: "黑木牌纹路", status: "planted", introduced_in: 1 },
      ],
    },
  });
});

describe("GET /api/novels/[id]/acceptance", () => {
  it("returns 401 when unauthenticated", async () => {
    mocks.getRequiredUserId.mockRejectedValue(new Error("Unauthorized"));
    const res = await GET(new Request("http://localhost/api/novels/n-1/acceptance"), {
      params: Promise.resolve({ id: "n-1" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 404 when novel belongs to another user or is deleted", async () => {
    mocks.novelFindUnique.mockResolvedValue({
      id: "n-1",
      user_id: "other-user",
      deleted_at: null,
      bible: null,
      chapters: [],
    });
    const res = await GET(new Request("http://localhost/api/novels/n-1/acceptance"), {
      params: Promise.resolve({ id: "n-1" }),
    });
    expect(res.status).toBe(404);
  });

  it("aggregates delivery metrics, story health, flagged chapters, and chapter summaries", async () => {
    const now = new Date("2026-12-10T02:00:00Z");
    mocks.novelFindUnique.mockResolvedValue({
      id: "n-1",
      user_id: "user-1",
      title: "逆魂纪",
      deleted_at: null,
      created_at: now,
      profile: { description: "少年觉醒剑魂" },
      bible: { id: "b-1", content: validBible, updated_at: now },
      chapters: [
        {
          id: "ch-1",
          chapter_index: 1,
          title: "雨夜火房",
          status: "done",
          content: "沈言 听见剑鸣",
          updated_at: now,
          summary: { summary: "火房觉醒剑魂" },
        },
        {
          id: "ch-2",
          chapter_index: 2,
          title: "木牌风波",
          status: "done",
          content: "执事发难",
          updated_at: now,
          summary: null,
        },
      ],
    });
    mocks.runFindFirst.mockResolvedValue({
      id: "run-1",
      novel_id: "n-1",
      status: "completed",
      current_chapter: 10,
      total_chapters: 10,
      pause_reason: null,
      last_error: null,
      cost_cny_spent: 1.25,
      cost_cap_cny: 15,
      cost_day: null,
      daily_cost_cny_spent: 0,
      last_progress_at: now,
      created_at: now,
      updated_at: now,
      config: {
        autonomous_loop: true,
        tier: "short",
        idea: "火房少年觉醒上古剑魂",
        self_heal_count: 1,
        flagged_chapters: [
          {
            chapter_index: 2,
            reason: "未达标",
            score_pct: 80,
            judge_macro: null,
            self_healed: true,
          },
        ],
      },
    });

    const res = await GET(new Request("http://localhost/api/novels/n-1/acceptance"), {
      params: Promise.resolve({ id: "n-1" }),
    });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data.stage.key).toBe("completed");
    expect(json.data.novel).toMatchObject({
      title: "逆魂纪",
      done_chapters: 2,
      target_total_chapters: 10,
      tier: "short",
    });
    expect(json.data.quality).toMatchObject({
      self_heal_count: 1,
      flagged_count: 1,
      avg_heuristic_pct: 84.3,
    });
    expect(json.data.story_health).toMatchObject({
      plot_threads: { total: 2, resolved: 1 },
      foreshadowing: { total: 1, resolved: 0 },
    });
    expect(json.data.chapters[1]).toMatchObject({
      chapter_index: 2,
      flagged: true,
      flag_reason: "未达标",
      self_healed: true,
    });
  });
});

describe("PATCH /api/novels/[id]/acceptance", () => {
  it("returns 401 when unauthenticated", async () => {
    mocks.getRequiredUserId.mockRejectedValue(new Error("Unauthorized"));
    const res = await PATCH(
      new Request("http://localhost/api/novels/n-1/acceptance", {
        method: "PATCH",
        body: JSON.stringify({ action: "dismiss_flag", chapter_index: 2 }),
      }),
      { params: Promise.resolve({ id: "n-1" }) },
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 on invalid payload", async () => {
    const res = await PATCH(
      new Request("http://localhost/api/novels/n-1/acceptance", {
        method: "PATCH",
        body: JSON.stringify({ action: "dismiss_flag", chapter_index: 0 }),
      }),
      { params: Promise.resolve({ id: "n-1" }) },
    );
    expect(res.status).toBe(400);
  });

  it("removes the targeted chapter from flagged_chapters and updates the latest run", async () => {
    mocks.novelFindUnique.mockResolvedValue({
      id: "n-1",
      user_id: "user-1",
      deleted_at: null,
    });
    mocks.runFindFirst.mockResolvedValue({
      id: "run-1",
      config: {
        autonomous_loop: true,
        flagged_chapters: [
          { chapter_index: 2, reason: "句首重复", score_pct: 80, self_healed: true },
          { chapter_index: 4, reason: "逻辑问题", score_pct: 84, self_healed: true },
        ],
      },
    });
    mocks.runUpdate.mockResolvedValue({ id: "run-1" });

    const res = await PATCH(
      new Request("http://localhost/api/novels/n-1/acceptance", {
        method: "PATCH",
        body: JSON.stringify({ action: "dismiss_flag", chapter_index: 2 }),
      }),
      { params: Promise.resolve({ id: "n-1" }) },
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({
      ok: true,
      data: {
        chapter_index: 2,
        dismissed: true,
        remaining_flagged_count: 1,
      },
    });
    expect(mocks.runUpdate).toHaveBeenCalledWith({
      where: { id: "run-1" },
      data: {
        config: {
          autonomous_loop: true,
          flagged_chapters: [
            { chapter_index: 4, reason: "逻辑问题", score_pct: 84, self_healed: true },
          ],
        },
      },
    });
  });
});
