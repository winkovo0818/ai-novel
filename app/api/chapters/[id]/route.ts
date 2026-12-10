import { jsonError, jsonOk } from "@/lib/http/json";
import { createHash } from "node:crypto";
import { runPendingJobsForNovel } from "@/lib/jobs/queue";

import { prisma } from "@/lib/db";
import { canAccessOwnerResource } from "@/lib/auth/ownership";
import { moderateContent, stringifyForModeration } from "@/lib/moderation/moderate";
import { UpdateChapterDraftRequestSchema } from "@/lib/validation/schemas";
import { getRequiredUserId } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** Maximum versions retained per chapter. Older rows are pruned on insert. */
const MAX_VERSIONS_PER_CHAPTER = 50;

function hashContent(content: string): string {
  return createHash("md5").update(content).digest("hex");
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;

  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    return jsonError("UNAUTHORIZED", "Login required", false, 401);
  }

  const chapter = await prisma.chapterDraft.findUnique({
    where: { id },
    include: { novel: { select: { user_id: true, deleted_at: true } } },
  });
  if (!chapter || chapter.novel.deleted_at || !canAccessOwnerResource(chapter.novel.user_id, userId)) {
    return jsonError("CHAPTER_NOT_FOUND", "Chapter draft not found", false, 404);
  }

  return jsonOk({
    id: chapter.id,
    novel_id: chapter.novel_id,
    chapter_index: chapter.chapter_index,
    title: chapter.title,
    content: chapter.content,
    status: chapter.status,
    version: chapter.version,
    updated_at: chapter.updated_at.toISOString(),
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = UpdateChapterDraftRequestSchema.safeParse(body);

  if (!parsed.success) {
    return jsonError("INVALID_INPUT", "Invalid chapter draft update", false, 400);
  }

  const { source = "autosave", expected_version, ...updateData } = parsed.data;

  try {
    const existing = await prisma.chapterDraft.findUnique({
      where: { id },
      include: { novel: { select: { user_id: true } } },
    });
    if (!existing) {
      return jsonError("CHAPTER_NOT_FOUND", "Chapter draft not found", false, 404);
    }

    let userId: string;
    try {
      userId = await getRequiredUserId();
    } catch {
      return jsonError("UNAUTHORIZED", "Login required", false, 401);
    }
    if (!canAccessOwnerResource(existing.novel.user_id, userId)) {
      return jsonError("CHAPTER_NOT_FOUND", "Chapter draft not found", false, 404);
    }

    // Optimistic lock: schema now requires expected_version (P0-3). If it no
    // longer matches the row's current version, refuse the write and hand
    // back the current row so the editor can show a conflict banner with
    // "load latest" / diff. Strip the joined novel before returning so we
    // don't leak owner ids.
    if (expected_version !== existing.version) {
      const { novel: _omit, ...latest } = existing;
      void _omit;
      return Response.json(
        {
          ok: false,
          error: {
            code: "CHAPTER_VERSION_CONFLICT",
            message: "章节已被另一处修改，请加载最新版本后再保存",
            retryable: false,
          },
          data: latest,
        },
        { status: 409 },
      );
    }

    // Moderate content when marking as done (publishing) or on manual saves with content.
    const isPublishing = updateData.status === "done" && existing.status !== "done";
    const hasContent = (updateData.content ?? existing.content).trim().length > 0;
    if ((isPublishing || source === "manual") && hasContent) {
      const text = stringifyForModeration({
        title: updateData.title ?? existing.title,
        content: updateData.content ?? existing.content,
      });
      const moderation = await moderateContent({
        route: "/api/chapters/:id",
        text,
        userId,
        novelId: existing.novel_id,
      });
      if (!moderation.allowed) {
        return jsonError(
          moderation.code ?? "MODERATION_BLOCKED",
          moderation.reason ?? "Content blocked by moderation",
          false,
          400,
        );
      }
    }

    // M3.1: flag the chapter dirty when its content actually changes so the
    // chapter management page can surface "needs refresh" without us paying
    // for summarize/index on every autosave keystroke. Hoisted outside the
    // transaction so the fire-and-forget job drain after the response can
    // read it.
    const contentChanged =
      updateData.content !== undefined && updateData.content !== existing.content;

    const chapter = await prisma.$transaction(async (tx) => {
      // Mark dirty when content changed OR when publishing (mark done) so
      // the fire-and-forget job drain picks up the chapter for summarization.
      const dirtyPatch = (contentChanged || isPublishing)
        ? { summary_dirty: true, index_dirty: true }
        : {};

      const updated = await tx.chapterDraft.update({
        where: { id, version: expected_version },
        data: { ...updateData, ...dirtyPatch, version: { increment: 1 } },
      });

      // Decide whether this PATCH should create a ChapterVersion.
      // - source=autosave by default does NOT create a version.
      // - manual / ai / status_change always create a version.
      // - autosave still creates a version when the status changed (e.g. mark done),
      //   so users never lose the boundary between draft and done.
      const statusChanged =
        updateData.status !== undefined && updateData.status !== existing.status;
      const shouldCreateVersion = source !== "autosave" || statusChanged;

      if (shouldCreateVersion) {
        const versionContent = existing.content;
        const versionHash = hashContent(versionContent);
        // Skip when the most recent version for this chapter already matches.
        const last = await tx.chapterVersion.findFirst({
          where: { chapter_id: id },
          orderBy: { created_at: "desc" },
          select: { content_hash: true },
        });
        if (last?.content_hash !== versionHash) {
          await tx.chapterVersion.create({
            data: {
              chapter_id: id,
              title: existing.title,
              content: versionContent,
              content_hash: versionHash,
              status: existing.status,
              source: statusChanged && source === "autosave" ? "status_change" : source,
            },
          });
          // Prune to MAX_VERSIONS_PER_CHAPTER newest entries.
          const overflow = await tx.chapterVersion.findMany({
            where: { chapter_id: id },
            orderBy: { created_at: "desc" },
            skip: MAX_VERSIONS_PER_CHAPTER,
            select: { id: true },
          });
          if (overflow.length > 0) {
            await tx.chapterVersion.deleteMany({
              where: { id: { in: overflow.map((v) => v.id) } },
            });
          }
        }
      }

      if ((contentChanged && source === "manual") || isPublishing) {
        for (const type of ["summarize_chapter", "index_chapter"]) await tx.backgroundJob.create({ data: {
          type, novel_id: existing.novel_id, status: "pending", payload: { novel_id: existing.novel_id, chapter_id: id },
        } });
      }
      return updated;
    });

    if (isPublishing) {
      // F1（2026-10 真实跑批发现）：批准（draft→done）可能意味着该章曾被质量门
      // 拦下而未应用 state-diff，状态层滞后会级联放大。入队回填任务；无 checkpoint
      // 或无滞后时任务静默空转，best-effort 入队失败不影响批准本身。
      await prisma.backgroundJob.create({ data: {
        type: "backfill_state", novel_id: existing.novel_id, status: "pending",
        payload: { novel_id: existing.novel_id },
      } }).catch(() => {});
    }

    if ((contentChanged && source === "manual") || isPublishing) {
      void runPendingJobsForNovel(existing.novel_id).catch(() => {});
    }

    return Response.json({ ok: true, data: chapter });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === "P2025") {
      const latest = await prisma.chapterDraft.findUnique({ where: { id } });
      return Response.json({ ok: false, error: {
        code: "CHAPTER_VERSION_CONFLICT",
        message: "章节已被另一处修改，请加载最新版本后再保存",
        retryable: false,
      }, data: latest }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : "unknown error";
    return jsonError("INTERNAL", message, true, 500);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;

  try {
    const existing = await prisma.chapterDraft.findUnique({
      where: { id },
      include: { novel: { select: { user_id: true } } },
    });
    if (!existing) {
      return jsonError("CHAPTER_NOT_FOUND", "Chapter draft not found", false, 404);
    }

    let userId: string;
    try {
      userId = await getRequiredUserId();
    } catch {
      return jsonError("UNAUTHORIZED", "Login required", false, 401);
    }
    if (!canAccessOwnerResource(existing.novel.user_id, userId)) {
      return jsonError("CHAPTER_NOT_FOUND", "Chapter draft not found", false, 404);
    }

    await prisma.chapterDraft.delete({ where: { id } });

    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return jsonError("INTERNAL", message, true, 500);
  }
}
