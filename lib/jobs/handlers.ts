import { z } from "zod";
import { generationCallContext } from "@/lib/agent/generationExecution";
import { prisma } from "@/lib/db";
import { scoreJudgeAttempt } from "@/lib/evals/judgeSnapshot";
import { chatCompletionWithRetry } from "@/lib/llm/client";
import { buildSummarizePrompt } from "@/lib/llm/prompts/summarize";
import { indexChapter } from "@/lib/agent/chunking";
import { refreshSummaries } from "@/lib/agent/summaries";
import { logInfo } from "@/lib/observability/logger";
import { BibleDraftSchema } from "@/lib/validation/schemas";
import { registerHandler } from "./queue";
import { handleBootstrapNovel } from "./bootstrapNovelHandler";
import { handleGenerateChapter } from "./generateChapterHandler";
import { handlePlanOutline } from "./planOutlineHandler";
import { handleBackfillState } from "./backfillStateHandler";
import { handleReworkChapter } from "./reworkChapterHandler";
import { withLlmCallContext } from "@/lib/llm/callContext";

interface SummarizeChapterPayload {
  chapter_id: string;
  run_id?: string;
  model?: string;
}

interface IndexChapterPayload {
  novel_id: string;
  chapter_id: string;
  run_id?: string;
}

const JudgeChapterPayloadSchema = z.object({
  novel_id: z.string().min(1),
  run_id: z.string().min(1).optional(),
  user_id: z.string().min(1).optional(),
  chapter_index: z.number().int().positive(),
  mode: z.enum(["shadow", "enforce"]).default("shadow"),
  model: z.string().min(1).optional(),
  quality_floor: z.number().min(0).max(100),
  heuristic_pct: z.number().min(0).max(100),
  gate_pass: z.boolean(),
  macro_threshold: z.number().min(0).max(10).optional(),
  window: z.array(z.object({
    chapterIndex: z.number().int().positive(),
    title: z.string(),
    content: z.string(),
    outlineSummary: z.string().optional(),
  })).min(1),
  open_expectations: z.array(z.object({
    title: z.string(),
    kind: z.enum(["伏笔", "线索"]),
    ageChapters: z.number().int(),
    status: z.string(),
  })).optional(),
});

function isSummarizePayload(p: unknown): p is SummarizeChapterPayload {
  return typeof p === "object" && p !== null && typeof (p as { chapter_id?: unknown }).chapter_id === "string";
}

function isIndexPayload(p: unknown): p is IndexChapterPayload {
  if (typeof p !== "object" || p === null) return false;
  const obj = p as { novel_id?: unknown; chapter_id?: unknown };
  return typeof obj.novel_id === "string" && typeof obj.chapter_id === "string";
}

interface RefreshSummariesPayload {
  novel_id: string;
}

function isRefreshPayload(p: unknown): p is RefreshSummariesPayload {
  return typeof p === "object" && p !== null && typeof (p as { novel_id?: unknown }).novel_id === "string";
}

let registered = false;

export function registerJobHandlers(): void {
  if (registered) return;
  registered = true;

  registerHandler("summarize_chapter", async (payload, execution) => {
    if (!isSummarizePayload(payload)) throw new Error("Invalid summarize_chapter payload");
    const chapter = await prisma.chapterDraft.findUnique({ where: { id: payload.chapter_id }, include: { novel: true } });
    if (!chapter || !chapter.content.trim()) return;

    const modelOverride = typeof payload.model === "string" && payload.model.trim() ? payload.model.trim() : undefined;
    const result = await withLlmCallContext(generationCallContext({ runId: payload.run_id, novelId: chapter.novel_id,
      userId: chapter.novel?.user_id ?? undefined, phase: "postprocessing", execution }), () => chatCompletionWithRetry({
      route: "/jobs/summarize_chapter",
      agent: "summarizer",
      ...(modelOverride ? { model: modelOverride } : {}),
      messages: buildSummarizePrompt(chapter.chapter_index, chapter.title, chapter.content),
      temperature: 0,
      timeoutMs: 120_000,
    }, 1));

    // Only clear dirty flags when the summarized version is still current.
    await prisma.$transaction(async tx => {
      await execution?.assertActive(tx);
      const locked = await tx.chapterDraft.updateMany({ where: { id: chapter.id, version: chapter.version }, data: { summary_dirty: false } });
      if (!locked.count) throw new Error("Chapter changed while summarizing; retry with the latest content");
      await tx.chapterSummary.upsert({
        where: { chapter_id: chapter.id },
        create: { chapter_id: chapter.id, summary: result.content.trim() },
        update: { summary: result.content.trim() },
      });
      execution?.signal.throwIfAborted();
    });
  });

  registerHandler("index_chapter", async (payload, execution) => {
    if (!isIndexPayload(payload)) throw new Error("Invalid index_chapter payload");
    const chapter = await prisma.chapterDraft.findUnique({ where: { id: payload.chapter_id }, include: { novel: true } });
    if (!chapter) return;
    if (chapter.novel_id !== payload.novel_id) throw new Error("Chapter belongs to another novel");
    await withLlmCallContext(generationCallContext({ runId: payload.run_id, novelId: payload.novel_id,
      userId: chapter.novel?.user_id ?? undefined, phase: "postprocessing", execution }), () => indexChapter(payload.novel_id, payload.chapter_id, chapter.content, async tx => {
        await execution?.assertActive(tx);
        const locked = await tx.chapterDraft.updateMany({ where: { id: chapter.id, version: chapter.version }, data: { index_dirty: false } });
        if (!locked.count) throw new Error("Chapter changed while indexing; retry with the latest content");
      }));
    // M3.1: indexChapter() rebuilds MemoryChunk rows for this chapter. Clear
    // index_dirty so the management page badge reflects "fresh" again.
  });

  registerHandler("refresh_summaries", async (payload, execution) => {
    if (!isRefreshPayload(payload)) throw new Error("Invalid refresh_summaries payload");
    await withLlmCallContext({ signal: execution?.signal, beforeCall: execution?.assertActive },
      () => refreshSummaries(payload.novel_id, execution));
  });

  registerHandler("judge_chapter", async (payload, execution) => {
    const parsed = JudgeChapterPayloadSchema.safeParse(payload);
    if (!parsed.success) throw new Error("Invalid judge_chapter payload");
    const data = parsed.data;
    const novel = await prisma.novel.findUnique({
      where: { id: data.novel_id },
      include: { bible: true },
    });
    if (!novel || novel.deleted_at || !novel.bible) return;
    const bible = BibleDraftSchema.parse(novel.bible.content);
    const userId = data.user_id ?? novel.user_id ?? undefined;
    const assessment = await withLlmCallContext(
      generationCallContext({ runId: data.run_id, novelId: data.novel_id, userId, phase: "postprocessing", execution }),
      () => scoreJudgeAttempt({
        window: data.window,
        bible,
        openExpectations: data.open_expectations,
        novelId: data.novel_id,
        runId: data.run_id,
        chapterIndex: data.chapter_index,
        mode: data.mode,
        model: data.model,
        qualityFloor: data.quality_floor,
        heuristicPct: data.heuristic_pct,
        gatePass: data.gate_pass,
        macroThreshold: data.macro_threshold,
      }),
    );
    if (assessment) {
      logInfo("gate.judge.shadow", {
        novel_id: data.novel_id,
        chapter_index: data.chapter_index,
        heuristic_pct: data.heuristic_pct,
        judge_comparable: assessment.comparable,
        judge_macro: assessment.macro,
        summary: assessment.verdict.summary,
        confidence: assessment.verdict.confidence,
      });
    }
  });

  registerHandler("bootstrap_novel", handleBootstrapNovel);
  registerHandler("rework_chapter", handleReworkChapter);
  registerHandler("generate_chapter", handleGenerateChapter);
  registerHandler("backfill_state", handleBackfillState);
  registerHandler("plan_outline", handlePlanOutline);
}

// Auto-register on module import so route handlers and queue runners
// don't need to call registerJobHandlers() explicitly.
registerJobHandlers();
