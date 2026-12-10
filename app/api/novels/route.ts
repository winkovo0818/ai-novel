import { prisma } from "@/lib/db";
import { getRequiredUserId } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    return Response.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Login required", retryable: false } },
      { status: 401 },
    );
  }

  const novels = await prisma.novel.findMany({
    where: { user_id: userId, deleted_at: null },
    include: {
      bible: { select: { id: true } },
      chapters: { select: { id: true, status: true } },
    },
    orderBy: { created_at: "desc" },
  });

  const novelIds = novels.map((n) => n.id);
  const latestRunByNovel = new Map<
    string,
    { status: string; current_chapter: number; total_chapters: number }
  >();
  if (novelIds.length > 0 && prisma.novelGenerationRun) {
    const runs = await prisma.novelGenerationRun.findMany({
      where: { novel_id: { in: novelIds }, status: { not: "cancelled" } },
      orderBy: { created_at: "desc" },
      select: { novel_id: true, status: true, current_chapter: true, total_chapters: true },
    });
    for (const run of runs) {
      if (!latestRunByNovel.has(run.novel_id)) {
        latestRunByNovel.set(run.novel_id, {
          status: run.status,
          current_chapter: run.current_chapter,
          total_chapters: run.total_chapters,
        });
      }
    }
  }

  const data = novels.map((novel) => {
    const profile = novel.profile as Record<string, unknown> | null;

    return {
      id: novel.id,
      title: novel.title,
      description: typeof profile?.description === "string" ? profile.description : "",
      created_at: novel.created_at.toISOString(),
      chapter_count: novel.chapters.length,
      done_count: novel.chapters.filter((c) => c.status === "done").length,
      has_bible: !!novel.bible,
      latest_run: latestRunByNovel.get(novel.id) ?? null,
    };
  });

  return Response.json({ ok: true, data });
}
