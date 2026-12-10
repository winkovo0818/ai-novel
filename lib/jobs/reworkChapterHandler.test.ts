import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  novelFindUnique: vi.fn(),
  runFindFirst: vi.fn(),
  runUpdate: vi.fn(),
  versionCreate: vi.fn(),
  chapterUpdate: vi.fn(),
  bibleUpdate: vi.fn(),
  jobCreate: vi.fn(),
  loadStoryMemory: vi.fn(),
  syncStoryMemory: vi.fn(),
  readVolumeArc: vi.fn(),
  chatCompletionWithRetry: vi.fn(),
  moderateContent: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    novel: { findUnique: mocks.novelFindUnique },
    novelGenerationRun: { findFirst: mocks.runFindFirst },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        chapterVersion: { create: mocks.versionCreate },
        chapterDraft: { update: mocks.chapterUpdate },
        bibleDraft: { update: mocks.bibleUpdate },
        novelGenerationRun: { update: mocks.runUpdate },
        backgroundJob: { create: mocks.jobCreate },
      }),
  },
}));

vi.mock("@/lib/agent/storyMemory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/agent/storyMemory")>()),
  loadStoryMemory: mocks.loadStoryMemory,
  syncStoryMemory: mocks.syncStoryMemory,
}));

vi.mock("@/lib/agent/volumePlanStore", () => ({
  readVolumeArc: mocks.readVolumeArc,
}));

vi.mock("@/lib/llm/client", () => ({
  chatCompletionWithRetry: mocks.chatCompletionWithRetry,
}));

vi.mock("@/lib/moderation/moderate", () => ({
  moderateContent: mocks.moderateContent,
}));

import { handleReworkChapter } from "./reworkChapterHandler";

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
      chapter_count_estimate: 8,
      chapters: Array.from({ length: 8 }, (_, idx) => ({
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
  mocks.novelFindUnique.mockResolvedValue({
    id: "novel-1",
    user_id: "user-1",
    deleted_at: null,
    bible: { content: validBible, updated_at: new Date("2026-12-10T00:00:00Z") },
    chapters: [
      {
        id: "ch-2",
        chapter_index: 2,
        title: "冷雨夜考",
        content: "原有第二章正文，冲突不够激烈。",
        status: "done",
        version: 3,
        summary: null,
      },
    ],
    novel_summary: { summary: "全书前情" },
  });
  mocks.runFindFirst.mockResolvedValue({
    id: "run-1",
    config: {
      autonomous_loop: true,
      flagged_chapters: [
        { chapter_index: 2, reason: "冲突偏弱", self_healed: false },
        { chapter_index: 3, reason: "待检查", self_healed: false },
      ],
    },
  });
  mocks.loadStoryMemory.mockResolvedValue({ state: {}, stale_records: 0 });
  mocks.moderateContent.mockResolvedValue({ allowed: true });
  mocks.chapterUpdate.mockResolvedValue({ id: "ch-2", version: 4 });
  mocks.bibleUpdate.mockResolvedValue({ updated_at: new Date("2026-12-10T01:00:00Z") });
  mocks.chatCompletionWithRetry
    .mockResolvedValueOnce({ content: "沈言反手将木牌拍碎在石阶上，执事瞳孔骤缩，场间杀意瞬间绷紧。" })
    .mockResolvedValueOnce({
      content: JSON.stringify({
        character_updates: [],
        timeline_events: [{ event: "沈言当众震碎木牌反制执事" }],
        plot_thread_updates: [],
        new_entities: [],
      }),
    });
});

describe("handleReworkChapter", () => {
  it("archives old version, saves reworked prose, syncs state on latest chapter, clears flag, and enqueues postprocessing", async () => {
    await handleReworkChapter({
      novel_id: "novel-1",
      chapter_index: 2,
      instruction: "让主角直接硬刚执事，把节奏改快",
    });

    expect(mocks.versionCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        chapter_id: "ch-2",
        content: "原有第二章正文，冲突不够激烈。",
        source: "ai",
      }),
    });
    expect(mocks.chapterUpdate).toHaveBeenCalledWith({
      where: { id: "ch-2", version: 3 },
      data: expect.objectContaining({
        content: expect.stringContaining("木牌拍碎"),
        status: "done",
        summary_dirty: true,
        index_dirty: true,
        version: { increment: 1 },
      }),
    });
    expect(mocks.bibleUpdate).toHaveBeenCalled();
    expect(mocks.syncStoryMemory).toHaveBeenCalledWith(
      expect.anything(),
      "novel-1",
      expect.anything(),
      expect.any(Date),
      expect.objectContaining({ chapterIndex: 2, chapterId: "ch-2", chapterVersion: 4 }),
    );
    expect(mocks.runUpdate).toHaveBeenCalledWith({
      where: { id: "run-1" },
      data: {
        config: expect.objectContaining({
          flagged_chapters: [{ chapter_index: 3, reason: "待检查", self_healed: false }],
        }),
      },
    });
    expect(mocks.jobCreate.mock.calls.map((c) => c[0].data.type)).toEqual([
      "summarize_chapter",
      "index_chapter",
      "refresh_summaries",
    ]);
  });

  it("aborts cleanly when rework instruction violates moderation", async () => {
    mocks.moderateContent.mockResolvedValueOnce({ allowed: false, reason: "unsafe" });

    await expect(
      handleReworkChapter({ novel_id: "novel-1", chapter_index: 2, instruction: "违规指令" }),
    ).rejects.toThrow("内容审核");

    expect(mocks.chatCompletionWithRetry).not.toHaveBeenCalled();
    expect(mocks.chapterUpdate).not.toHaveBeenCalled();
  });
});
