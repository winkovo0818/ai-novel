import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRun: vi.fn(),
  markNeedsReview: vi.fn(),
  novelFindUnique: vi.fn(),
  novelUpdate: vi.fn(),
  bibleUpsert: vi.fn(),
  runUpdateMany: vi.fn(),
  runFindUniqueOrThrow: vi.fn(),
  runUpdate: vi.fn(),
  jobCreate: vi.fn(),
  syncStoryMemory: vi.fn(),
  chatCompletionWithRetry: vi.fn(),
  moderateContent: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    novel: { findUnique: mocks.novelFindUnique },
    novelGenerationRun: { updateMany: mocks.runUpdateMany },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        novel: { update: mocks.novelUpdate },
        bibleDraft: { upsert: mocks.bibleUpsert },
        novelGenerationRun: {
          updateMany: mocks.runUpdateMany,
          findUniqueOrThrow: mocks.runFindUniqueOrThrow,
          update: mocks.runUpdate,
        },
        backgroundJob: { create: mocks.jobCreate },
      }),
  },
}));

vi.mock("@/lib/agent/generationRun", () => ({
  getRun: mocks.getRun,
  markNeedsReview: mocks.markNeedsReview,
}));

vi.mock("@/lib/agent/storyMemory", () => ({
  syncStoryMemory: mocks.syncStoryMemory,
}));

vi.mock("@/lib/llm/client", () => ({
  chatCompletionWithRetry: mocks.chatCompletionWithRetry,
}));

vi.mock("@/lib/moderation/moderate", () => ({
  moderateContent: mocks.moderateContent,
}));

import { handleBootstrapNovel } from "./bootstrapNovelHandler";

const validBible = {
  meta: { suggested_title: "逆魂纪", alternative_titles: ["剑魂歌", "柴门逆", "裁逆者"] },
  characters: [
    { role: "protagonist", name: "沈言", age: 16, appearance: "瘦削少年，腕有旧疤", personality: "冷静记仇", catchphrase: "别乱说", abilities: ["剑魂共振"], goals: "查清旧案", motivation: "洗清冤屈", secrets: ["体藏剑魂"], relations: [] },
    { role: "mentor", name: "几", age: "上古残魂", appearance: "青烟老者", personality: "毒舌护短", catchphrase: "头疼", abilities: ["剑识"], goals: "重塑本体", motivation: "弥补剑祸", secrets: ["认识沈父"], relations: [] },
    { role: "antagonist", name: "蒋阶", age: 42, appearance: "白袍温雅", personality: "外宽内狠", catchphrase: "同心", abilities: ["驭心术"], goals: "夺取剑魂", motivation: "复兴宗门", secrets: ["旧案主谋"], relations: [] },
  ],
  world: {
    setting_summary: "九州仙门衰落，剑魂为上古遗留核心力量，各大废柴宗门暗流涌动，少年修士在门规压迫下步步求生。",
    factions: [
      { name: "柴饦门", alignment: "中立", role: "主角所在宗门" },
      { name: "天代宗", alignment: "正道", role: "外部压力" },
    ],
    rules: ["剑魂认主不可逆", "三年不出师即逐出"],
    geography: ["柴饦峰", "后山裂井"],
  },
  outline: {
    volume_1: {
      name: "柴门起",
      theme: "反客为主",
      chapter_count_estimate: 10,
      chapters: Array.from({ length: 10 }, (_, idx) => ({
        index: idx + 1,
        title: `第${idx + 1}章`,
        summary: `沈言在宗门压力下逐步追查旧案线索，并完成第 ${idx + 1} 章的核心转折推进。`,
      })),
    },
  },
  first_chapter_beats: Array.from({ length: 5 }, (_, idx) => ({
    beat: idx + 1,
    scene: `场景${idx + 1}`,
    purpose: `推进节拍${idx + 1}`,
  })),
};

const profile = {
  genre_main: "web",
  genre_sub: "玄幻",
  description: "火房弟子觉醒剑魂查清父母旧案",
  audience: "general",
  length: "short",
  tone: "cool",
  pace: "fast",
  pov: "third_limited",
  chapter_word_count: 3000,
  ai_freedom: "mid",
};

const baseRun = (extra: Record<string, unknown> = {}) => ({
  id: "run-1",
  novel_id: "novel-1",
  user_id: "user-1",
  status: "planning",
  current_chapter: 0,
  total_chapters: 10,
  revision_rounds: 2,
  quality_floor: 85,
  checkpoint_mode: "on_fail",
  cost_cap_cny: 15,
  cost_cny_spent: 0,
  cost_day: null,
  daily_cost_cny_spent: 0,
  pause_reason: null,
  resume_after: null,
  config: {
    autonomous_loop: true,
    idea: "火房弟子觉醒剑魂查清父母旧案",
    tier: "short",
    custom_title: false,
  },
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getRun.mockResolvedValue(baseRun());
  mocks.runFindUniqueOrThrow.mockResolvedValue(baseRun());
  mocks.runUpdateMany.mockResolvedValue({ count: 1 });
  mocks.novelFindUnique.mockResolvedValue({
    id: "novel-1",
    user_id: "user-1",
    title: "火房弟子觉醒",
    deleted_at: null,
    profile,
    bible: null,
  });
  mocks.bibleUpsert.mockResolvedValue({ updated_at: new Date("2026-12-10T00:00:00Z") });
  mocks.moderateContent.mockResolvedValue({ allowed: true });
  mocks.chatCompletionWithRetry.mockResolvedValue({ content: JSON.stringify(validBible) });
});

describe("handleBootstrapNovel", () => {
  it("generates Bible, renames novel to suggested title, syncs memory, and transitions to generate_chapter when outline covers target", async () => {
    await handleBootstrapNovel({ novel_id: "novel-1", run_id: "run-1", target_chapters: 10 });

    expect(mocks.novelUpdate).toHaveBeenCalledWith({
      where: { id: "novel-1" },
      data: { title: "逆魂纪" },
    });
    expect(mocks.bibleUpsert).toHaveBeenCalled();
    expect(mocks.syncStoryMemory).toHaveBeenCalledWith(
      expect.anything(),
      "novel-1",
      expect.objectContaining({ meta: expect.objectContaining({ suggested_title: "逆魂纪" }) }),
      expect.any(Date),
      { kind: "baseline", chapterIndex: 0 },
    );
    expect(mocks.runUpdate).toHaveBeenCalledWith({
      where: { id: "run-1" },
      data: expect.objectContaining({ status: "running" }),
    });
    expect(mocks.jobCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        novel_id: "novel-1",
        type: "generate_chapter",
        payload: { novel_id: "novel-1", run_id: "run-1", chapter_index: 1 },
      }),
    });
  });

  it("enqueues plan_outline when initial Bible covers fewer chapters than target", async () => {
    mocks.getRun.mockResolvedValue(baseRun({ total_chapters: 30 }));
    mocks.runFindUniqueOrThrow.mockResolvedValue(baseRun({ total_chapters: 30 }));

    await handleBootstrapNovel({ novel_id: "novel-1", run_id: "run-1", target_chapters: 30 });

    expect(mocks.runUpdate).toHaveBeenCalledWith({
      where: { id: "run-1" },
      data: expect.objectContaining({ status: "planning" }),
    });
    expect(mocks.jobCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: "plan_outline",
        payload: { novel_id: "novel-1", run_id: "run-1", target_chapters: 30 },
      }),
    });
  });

  it("halts with needs_review when idea triggers moderation", async () => {
    mocks.moderateContent.mockResolvedValueOnce({ allowed: false, reason: "policy" });

    await handleBootstrapNovel({ novel_id: "novel-1", run_id: "run-1", target_chapters: 10 });

    expect(mocks.markNeedsReview).toHaveBeenCalledWith("run-1", expect.stringContaining("内容审核"));
    expect(mocks.chatCompletionWithRetry).not.toHaveBeenCalled();
    expect(mocks.bibleUpsert).not.toHaveBeenCalled();
  });

  it("retries once when the first Bible JSON fails schema validation", async () => {
    mocks.chatCompletionWithRetry
      .mockResolvedValueOnce({ content: JSON.stringify({ meta: { suggested_title: "坏稿" } }) })
      .mockResolvedValueOnce({ content: JSON.stringify(validBible) });

    await handleBootstrapNovel({ novel_id: "novel-1", run_id: "run-1", target_chapters: 10 });

    expect(mocks.chatCompletionWithRetry).toHaveBeenCalledTimes(2);
    expect(mocks.bibleUpsert).toHaveBeenCalledTimes(1);
  });

  it("skips LLM call idempotently when Bible already exists", async () => {
    mocks.novelFindUnique.mockResolvedValue({
      id: "novel-1",
      user_id: "user-1",
      title: "逆魂纪",
      deleted_at: null,
      profile,
      bible: { content: validBible, updated_at: new Date("2026-12-10T00:00:00Z") },
    });

    await handleBootstrapNovel({ novel_id: "novel-1", run_id: "run-1", target_chapters: 10 });

    expect(mocks.chatCompletionWithRetry).not.toHaveBeenCalled();
    expect(mocks.jobCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: "generate_chapter" }),
    });
  });
});
