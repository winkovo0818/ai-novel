import { beforeEach, describe, expect, it, vi } from "vitest";

const findFirst = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  prisma: {
    chapterDraft: { findFirst },
  },
}));

import {
  RECENT_CONTEXT_CHAPTER_LIMIT,
  hasLaterChapterContent,
  recentChaptersInclude,
} from "./chapterContextQuery";

describe("lib/agent/chapterContextQuery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("builds a bounded preceding-chapter include query", () => {
    expect(recentChaptersInclude(25)).toEqual({
      where: {
        chapter_index: { lt: 25 },
        content: { not: "" },
      },
      orderBy: { chapter_index: "desc" },
      take: RECENT_CONTEXT_CHAPTER_LIMIT,
      include: { summary: true },
    });
  });

  it("checks whether non-empty prose exists at or after the target chapter", async () => {
    findFirst.mockResolvedValueOnce({ id: "ch-5" }).mockResolvedValueOnce(null);

    await expect(hasLaterChapterContent("novel-1", 4)).resolves.toBe(true);
    await expect(hasLaterChapterContent("novel-1", 4)).resolves.toBe(false);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        novel_id: "novel-1",
        chapter_index: { gte: 4 },
        content: { not: "" },
      },
      select: { id: true },
    });
  });
});
