import { z } from "zod";
import { canAccessOwnerResource } from "@/lib/auth/ownership";
import { isRateLimited } from "@/lib/auth/rateLimit";
import { getRequiredUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http/json";
import { kickInProcessWorker } from "@/lib/jobs/inProcessWorker";
import { getJobTypeConfig } from "@/lib/jobs/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ROUTE = "/api/novels/:id/chapters/:chapterIndex/rework";

const ReworkRequestSchema = z.object({
  instruction: z.string().trim().min(2, "返工意见请至少输入 2 个字").max(1000, "返工意见请控制在 1000 字以内"),
  model: z.string().trim().min(1).max(120).optional(),
});

interface RouteContext {
  params: Promise<{ id: string; chapterIndex: string }>;
}

function parseChapterIndex(raw: string): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1) return null;
  return num;
}

export async function GET(request: Request, context: RouteContext) {
  const { id, chapterIndex: rawIndex } = await context.params;
  const chapterIndex = parseChapterIndex(rawIndex);
  if (chapterIndex == null) {
    return jsonError("INVALID_INPUT", "Invalid chapter index", false, 400);
  }

  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    return jsonError("UNAUTHORIZED", "Login required", false, 401);
  }

  const novel = await prisma.novel.findUnique({
    where: { id },
    select: { id: true, user_id: true, deleted_at: true },
  });
  if (!novel || novel.deleted_at || !canAccessOwnerResource(novel.user_id, userId)) {
    return jsonError("NOVEL_NOT_FOUND", "Novel not found", false, 404);
  }

  const jobId = new URL(request.url).searchParams.get("jobId");
  const job = await prisma.backgroundJob.findFirst({
    where: jobId
      ? { id: jobId, novel_id: id, type: "rework_chapter" }
      : {
          novel_id: id,
          type: "rework_chapter",
          payload: { path: ["chapter_index"], equals: chapterIndex },
        },
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      status: true,
      last_error: true,
      created_at: true,
      finished_at: true,
      updated_at: true,
    },
  });

  if (!job) {
    return jsonOk({ found: false, chapter_index: chapterIndex });
  }

  return jsonOk({
    found: true,
    chapter_index: chapterIndex,
    job_id: job.id,
    status: job.status,
    last_error: job.last_error,
    created_at: job.created_at.toISOString(),
    finished_at: job.finished_at?.toISOString() ?? null,
    updated_at: job.updated_at.toISOString(),
  });
}

export async function POST(request: Request, context: RouteContext) {
  const { id, chapterIndex: rawIndex } = await context.params;
  const chapterIndex = parseChapterIndex(rawIndex);
  if (chapterIndex == null) {
    return jsonError("INVALID_INPUT", "Invalid chapter index", false, 400);
  }

  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    return jsonError("UNAUTHORIZED", "Login required", false, 401);
  }

  if (await isRateLimited(userId, ROUTE)) {
    return jsonError("RATE_LIMITED", "请求过于频繁，请稍后再试", false, 429);
  }

  const body = await request.json().catch(() => null);
  const parsed = ReworkRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return jsonError("INVALID_INPUT", firstIssue?.message ?? "Invalid rework instruction", false, 400);
  }

  const novel = await prisma.novel.findUnique({
    where: { id },
    include: {
      bible: { select: { id: true } },
      chapters: {
        where: { chapter_index: chapterIndex },
        select: { id: true, content: true },
        take: 1,
      },
    },
  });
  if (!novel || novel.deleted_at || !canAccessOwnerResource(novel.user_id, userId)) {
    return jsonError("NOVEL_NOT_FOUND", "Novel not found", false, 404);
  }
  if (!novel.bible) {
    return jsonError("BIBLE_NOT_FOUND", "Novel Bible not found", false, 409);
  }
  const target = novel.chapters[0];
  if (!target || !target.content.trim()) {
    return jsonError("CHAPTER_NOT_FOUND", `第 ${chapterIndex} 章尚无正文，无法返工`, false, 404);
  }

  const [activeRun, inflightRework] = await Promise.all([
    prisma.novelGenerationRun.findFirst({
      where: { novel_id: id, status: { in: ["planning", "running"] } },
      select: { id: true },
    }),
    prisma.backgroundJob.findFirst({
      where: {
        novel_id: id,
        type: "rework_chapter",
        status: { in: ["pending", "running"] },
      },
      select: { id: true },
    }),
  ]);
  if (activeRun) {
    return jsonError("RUN_ACTIVE", "全自动生成仍在推进中，请等待完成或暂停后再单章返工", false, 409);
  }
  if (inflightRework) {
    return jsonError("REWORK_IN_PROGRESS", "当前作品已有正在执行的返工任务，请稍候", false, 409);
  }

  const job = await prisma.backgroundJob.create({
    data: {
      novel_id: id,
      type: "rework_chapter",
      status: "pending",
      priority: getJobTypeConfig("rework_chapter").defaultPriority,
      payload: {
        novel_id: id,
        chapter_index: chapterIndex,
        instruction: parsed.data.instruction,
        user_id: userId,
        ...(parsed.data.model ? { model: parsed.data.model } : {}),
      },
    },
  });

  kickInProcessWorker();

  return jsonOk(
    {
      job_id: job.id,
      status: job.status,
      chapter_index: chapterIndex,
    },
    { status: 202 },
  );
}
