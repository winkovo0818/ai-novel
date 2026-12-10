import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { canAccessOwnerResource } from "@/lib/auth/ownership";
import { getRequiredUserId } from "@/lib/auth/session";
import { generationDailySpend } from "@/lib/agent/generationBudget";
import { generationPolicy, type FlaggedChapter } from "@/lib/agent/generationPolicy";
import { loadStoryMemory } from "@/lib/agent/storyMemory";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http/json";
import { BibleDraftSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const DismissFlagSchema = z.object({
  action: z.literal("dismiss_flag"),
  chapter_index: z.number().int().min(1),
});

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function countNonWhitespaceChars(text: string): number {
  return text.replace(/\s+/g, "").length;
}

function resolveStageSummary(input: {
  hasBible: boolean;
  runStatus: string | null;
  pauseReason: string | null;
  activeJobType: string | null;
}): { key: string; label: string } {
  if (input.runStatus === "completed") return { key: "completed", label: "已完成，待验收" };
  if (input.runStatus === "needs_review") return { key: "needs_review", label: "需要复核后继续" };
  if (input.runStatus === "failed") return { key: "failed", label: "任务异常中断" };
  if (input.runStatus === "paused") {
    return input.pauseReason === "total_budget" || input.pauseReason === "daily_budget"
      ? { key: "paused", label: "预算触顶已暂停" }
      : { key: "paused", label: "已暂停" };
  }
  if (input.runStatus === "cancelled") return { key: "cancelled", label: "已取消" };
  if (input.activeJobType === "bootstrap_novel" || (input.runStatus === "planning" && !input.hasBible)) {
    return { key: "bootstrapping", label: "正在构建世界观、角色与首卷设定" };
  }
  if (input.activeJobType === "plan_outline" || input.runStatus === "planning") {
    return { key: "planning", label: "正在规划分卷与章节细纲" };
  }
  if (input.runStatus === "running" || input.activeJobType === "generate_chapter") {
    return { key: "drafting", label: "正在自动撰稿、审校与记忆归档" };
  }
  if (input.activeJobType === "rework_chapter") {
    return { key: "reworking", label: "正在按返工意见重修章节" };
  }
  return { key: "idle", label: input.hasBible ? "待启动或已就绪" : "尚未生成设定" };
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;

  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    return jsonError("UNAUTHORIZED", "Login required", false, 401);
  }

  const novel = await prisma.novel.findUnique({
    where: { id },
    include: {
      bible: true,
      chapters: {
        orderBy: { chapter_index: "asc" },
        include: { summary: true },
      },
    },
  });
  if (!novel || novel.deleted_at || !canAccessOwnerResource(novel.user_id, userId)) {
    return jsonError("NOVEL_NOT_FOUND", "Novel not found", false, 404);
  }

  const [run, activeJobs, snapshots] = await Promise.all([
    prisma.novelGenerationRun.findFirst({
      where: { novel_id: id },
      orderBy: { created_at: "desc" },
    }),
    prisma.backgroundJob.findMany({
      where: { novel_id: id, status: { in: ["pending", "running"] } },
      orderBy: [{ created_at: "desc" }],
      select: { id: true, type: true, status: true, payload: true },
    }),
    prisma.judgeSnapshot.findMany({
      where: { novel_id: id },
      orderBy: { created_at: "desc" },
      select: { chapter_index: true, heuristic_pct: true, macro_score: true, status: true },
    }),
  ]);

  const policy = generationPolicy(run?.config);
  const profileObj = typeof novel.profile === "object" && novel.profile !== null
    ? (novel.profile as { description?: unknown })
    : {};
  const idea = policy.idea ?? (typeof profileObj.description === "string" ? profileObj.description : null);

  const flaggedMap = new Map<number, FlaggedChapter>();
  for (const item of policy.flagged_chapters ?? []) {
    flaggedMap.set(item.chapter_index, item);
  }

  const snapshotByChapter = new Map<number, { heuristic_pct: number; macro_score: number | null; status: string }>();
  for (const snap of snapshots) {
    if (!snapshotByChapter.has(snap.chapter_index)) {
      snapshotByChapter.set(snap.chapter_index, snap);
    }
  }

  const doneChapters = novel.chapters.filter((ch) => ch.status === "done" && ch.content.trim().length > 0);
  const maxChapterIndex = novel.chapters.reduce((max, ch) => Math.max(max, ch.chapter_index), 0);

  let plotThreads: Array<{ title: string; status: string; introduced_in?: number }> = [];
  let foreshadowing: Array<{ clue: string; status: string; introduced_in?: number }> = [];
  if (novel.bible) {
    const parsedBible = BibleDraftSchema.safeParse(novel.bible.content);
    if (parsedBible.success) {
      try {
        const memory = await loadStoryMemory(id, novel.bible, Math.max(maxChapterIndex, run?.current_chapter ?? 0));
        plotThreads = memory.state.plot_threads ?? [];
        foreshadowing = memory.state.foreshadowing ?? [];
      } catch {
        plotThreads = parsedBible.data.story_state?.plot_threads ?? [];
        foreshadowing = parsedBible.data.story_state?.foreshadowing ?? [];
      }
    }
  }

  const resolvedThreads = plotThreads.filter((t) => t.status === "resolved").length;
  const unresolvedThreads = plotThreads
    .filter((t) => t.status !== "resolved")
    .map((t) => ({
      title: t.title,
      status: t.status,
      ...(typeof t.introduced_in === "number" ? { introduced_in: t.introduced_in } : {}),
    }));

  const resolvedForeshadowing = foreshadowing.filter((f) => f.status === "resolved").length;
  const unresolvedForeshadowing = foreshadowing
    .filter((f) => f.status !== "resolved")
    .map((f) => ({
      clue: f.clue,
      status: f.status,
      ...(typeof f.introduced_in === "number" ? { introduced_in: f.introduced_in } : {}),
    }));

  const heuristicValues: number[] = [];
  const judgeMacroValues: number[] = [];
  const chaptersPayload = novel.chapters.map((ch) => {
    const snap = snapshotByChapter.get(ch.chapter_index);
    const flagged = flaggedMap.get(ch.chapter_index);
    const heuristicPct = snap?.heuristic_pct ?? flagged?.score_pct ?? null;
    const judgeMacro = snap?.macro_score ?? flagged?.judge_macro ?? null;
    if (typeof heuristicPct === "number") heuristicValues.push(heuristicPct);
    if (typeof judgeMacro === "number") judgeMacroValues.push(judgeMacro);
    return {
      id: ch.id,
      chapter_index: ch.chapter_index,
      title: ch.title,
      status: ch.status,
      word_count: countNonWhitespaceChars(ch.content),
      summary: ch.summary?.summary ?? null,
      heuristic_pct: heuristicPct,
      judge_macro: judgeMacro,
      flagged: Boolean(flagged),
      flag_reason: flagged?.reason ?? null,
      self_healed: flagged?.self_healed ?? false,
      updated_at: ch.updated_at.toISOString(),
    };
  });

  const avgHeuristicPct = heuristicValues.length > 0
    ? Math.round((heuristicValues.reduce((sum, v) => sum + v, 0) / heuristicValues.length) * 10) / 10
    : null;
  const avgJudgeMacro = judgeMacroValues.length > 0
    ? Math.round((judgeMacroValues.reduce((sum, v) => sum + v, 0) / judgeMacroValues.length) * 10) / 10
    : null;

  const activePrimaryJob = activeJobs.find((job) =>
    ["bootstrap_novel", "plan_outline", "generate_chapter", "rework_chapter", "backfill_state"].includes(job.type),
  ) ?? activeJobs[0] ?? null;
  const activeReworkJob = activeJobs.find((job) => job.type === "rework_chapter") ?? null;
  const stage = resolveStageSummary({
    hasBible: Boolean(novel.bible),
    runStatus: run?.status ?? null,
    pauseReason: run?.pause_reason ?? null,
    activeJobType: activePrimaryJob?.type ?? null,
  });

  const targetTotalChapters = policy.stop_after_chapter ?? run?.total_chapters ?? novel.chapters.length;
  const totalWords = doneChapters.reduce((sum, ch) => sum + countNonWhitespaceChars(ch.content), 0);

  return jsonOk({
    novel: {
      id: novel.id,
      title: novel.title,
      created_at: novel.created_at.toISOString(),
      has_bible: Boolean(novel.bible),
      target_total_chapters: targetTotalChapters,
      done_chapters: doneChapters.length,
      total_words: totalWords,
      tier: policy.tier ?? null,
      idea,
    },
    run: run
      ? {
          id: run.id,
          status: run.status,
          current_chapter: run.current_chapter,
          total_chapters: run.total_chapters,
          target_total_chapters: targetTotalChapters,
          autonomous_loop: Boolean(policy.autonomous_loop),
          pause_reason: run.pause_reason,
          last_error: run.last_error,
          last_progress_at: run.last_progress_at.toISOString(),
          created_at: run.created_at.toISOString(),
          updated_at: run.updated_at.toISOString(),
        }
      : null,
    stage: {
      ...stage,
      active_job_type: activePrimaryJob?.type ?? null,
      active_job_status: activePrimaryJob?.status ?? null,
      rework_in_flight: activeReworkJob !== null,
    },
    quality: {
      avg_heuristic_pct: avgHeuristicPct,
      avg_judge_macro: avgJudgeMacro,
      self_heal_count: policy.self_heal_count ?? 0,
      flagged_count: flaggedMap.size,
      flagged_chapters: Array.from(flaggedMap.values()),
    },
    story_health: {
      plot_threads: {
        total: plotThreads.length,
        resolved: resolvedThreads,
        unresolved: unresolvedThreads,
      },
      foreshadowing: {
        total: foreshadowing.length,
        resolved: resolvedForeshadowing,
        unresolved: unresolvedForeshadowing,
      },
    },
    cost: {
      spent_cny: run?.cost_cny_spent ?? 0,
      cap_cny: run?.cost_cap_cny ?? null,
      daily_spent_cny: run ? generationDailySpend(run) : 0,
      daily_cap_cny: policy.daily_cost_cap_cny ?? null,
    },
    chapters: chaptersPayload,
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id } = await context.params;

  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    return jsonError("UNAUTHORIZED", "Login required", false, 401);
  }

  const body = await request.json().catch(() => null);
  const parsed = DismissFlagSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("INVALID_INPUT", "无效的验收操作参数", false, 400);
  }

  const novel = await prisma.novel.findUnique({
    where: { id },
    select: { id: true, user_id: true, deleted_at: true },
  });
  if (!novel || novel.deleted_at || !canAccessOwnerResource(novel.user_id, userId)) {
    return jsonError("NOVEL_NOT_FOUND", "Novel not found", false, 404);
  }

  const run = await prisma.novelGenerationRun.findFirst({
    where: { novel_id: id },
    orderBy: { created_at: "desc" },
    select: { id: true, config: true },
  });

  let remainingFlaggedCount = 0;
  if (run) {
    const runConfig = isPlainRecord(run.config) ? run.config : {};
    const prevFlagged = generationPolicy(runConfig).flagged_chapters ?? [];
    const nextFlagged = prevFlagged.filter(
      (item) => item.chapter_index !== parsed.data.chapter_index,
    );
    remainingFlaggedCount = nextFlagged.length;

    if (nextFlagged.length !== prevFlagged.length) {
      await prisma.novelGenerationRun.update({
        where: { id: run.id },
        data: {
          config: {
            ...runConfig,
            flagged_chapters: nextFlagged,
          } as Prisma.InputJsonValue,
        },
      });
    }
  }

  return jsonOk({
    chapter_index: parsed.data.chapter_index,
    dismissed: true,
    remaining_flagged_count: remainingFlaggedCount,
  });
}
