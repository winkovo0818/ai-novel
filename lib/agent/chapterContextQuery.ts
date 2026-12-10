import { prisma } from "@/lib/db";

/** Max preceding chapters loaded for interactive chapter context assembly. */
export const RECENT_CONTEXT_CHAPTER_LIMIT = 20;

/**
 * Bounded Prisma `chapters` include for interactive writing routes.
 * Avoids loading full manuscript text for all chapters in long serial novels.
 */
export function recentChaptersInclude(chapterIndex: number) {
  return {
    where: {
      chapter_index: { lt: chapterIndex },
      content: { not: "" },
    },
    orderBy: { chapter_index: "desc" as const },
    take: RECENT_CONTEXT_CHAPTER_LIMIT,
    include: { summary: true },
  };
}

/**
 * Lightweight O(1) check for whether non-empty prose exists at or after `chapterIndex`.
 * Used to omit aggregate novel/volume summaries when rewriting an earlier chapter.
 */
export async function hasLaterChapterContent(
  novelId: string,
  chapterIndex: number,
): Promise<boolean> {
  const later = await prisma.chapterDraft.findFirst({
    where: {
      novel_id: novelId,
      chapter_index: { gte: chapterIndex },
      content: { not: "" },
    },
    select: { id: true },
  });
  return Boolean(later);
}
