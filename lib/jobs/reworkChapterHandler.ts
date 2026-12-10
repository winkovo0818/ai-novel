import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { buildChapterContext } from "@/lib/agent/chapterContext";
import { generationPolicy } from "@/lib/agent/generationPolicy";
import {
  compactBibleCompatibilitySnapshot,
  loadStoryMemory,
  mergeRecalledState,
  syncStoryMemory,
} from "@/lib/agent/storyMemory";
import { readVolumeArc } from "@/lib/agent/volumePlanStore";
import { withLlmCallContext } from "@/lib/llm/callContext";
import { chatCompletionWithRetry } from "@/lib/llm/client";
import { parseFirstJsonObject, stripCodeFence } from "@/lib/llm/extractJson";
import { resolveRunAgentModel } from "@/lib/llm/modelRouting";
import { buildFullChapterReworkPrompt } from "@/lib/llm/prompts/chapterRevision";
import { buildStateDiffPrompt } from "@/lib/llm/prompts/stateDiff";
import { cleanupWriterOutputWithReport } from "@/lib/llm/writerOutputCleanup";
import { moderateContent } from "@/lib/moderation/moderate";
import { logWarn } from "@/lib/observability/logger";
import { BibleDraftSchema, StateDiffSchema, type BibleDraft } from "@/lib/validation/schemas";
import { applyStateDiff, validateStateDiff } from "@/lib/validation/stateDiffMerge";
import { JobDeferredError } from "./deferred";
import type { JobExecution } from "./execution";
import { getJobTypeConfig } from "./queue";

export interface ReworkChapterPayload {
  novel_id: string;
  chapter_index: number;
  instruction: string;
  user_id?: string;
  model?: string;
}

export function isReworkChapterPayload(p: unknown): p is ReworkChapterPayload {
  if (!p || typeof p !== "object" || Array.isArray(p)) return false;
  const obj = p as Partial<ReworkChapterPayload>;
  return (
    typeof obj.novel_id === "string"
    && obj.novel_id.length > 0
    && typeof obj.chapter_index === "number"
    && Number.isInteger(obj.chapter_index)
    && obj.chapter_index > 0
    && typeof obj.instruction === "string"
    && obj.instruction.trim().length > 0
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function computeReworkStateDiff(input: {
  novelId: string;
  recalledBible: BibleDraft;
  storyState: BibleDraft["story_state"];
  chapterIndex: number;
  title: string;
  content: string;
  model?: string;
}): Promise<BibleDraft | null> {
  try {
    const res = await chatCompletionWithRetry({
      route: "/jobs/rework_chapter/state-diff",
      agent: "state_updater",
      novelId: input.novelId,
      model: input.model,
      messages: buildStateDiffPrompt({
        bible: input.recalledBible,
        storyState: input.storyState,
        chapterIndex: input.chapterIndex,
        chapterTitle: input.title,
        chapterContent: input.content,
      }),
      responseFormat: "json_object",
      temperature: 0,
      timeoutMs: 90_000,
    });
    const parsed = StateDiffSchema.safeParse(parseFirstJsonObject(res.content));
    if (!parsed.success) return null;
    const issues = validateStateDiff(input.recalledBible, parsed.data, input.content, { maxStateChanges: 40 });
    if (issues.length > 0) return null;
    return applyStateDiff(input.recalledBible, parsed.data, input.chapterIndex);
  } catch (error) {
    if (error instanceof JobDeferredError) throw error;
    logWarn("jobs.rework_chapter.state_diff_skipped", {
      novel_id: input.novelId,
      chapter_index: input.chapterIndex,
      error: error instanceof Error ? error.message : "state-diff failed",
    });
    return null;
  }
}

export async function handleReworkChapter(payload: Prisma.JsonValue, execution?: JobExecution): Promise<void> {
  if (!isReworkChapterPayload(payload)) throw new Error("Invalid rework_chapter payload");
  const { novel_id, chapter_index, instruction } = payload;

  const novel = await prisma.novel.findUnique({
    where: { id: novel_id },
    include: {
      bible: true,
      chapters: {
        where: { chapter_index: { gte: Math.max(1, chapter_index - 20) } },
        orderBy: { chapter_index: "asc" },
        include: { summary: true },
      },
      novel_summary: true,
    },
  });
  if (!novel || novel.deleted_at || !novel.bible) {
    throw new Error("Novel or Bible not found");
  }

  const targetChapter = novel.chapters.find((c) => c.chapter_index === chapter_index);
  if (!targetChapter || !targetChapter.content.trim()) {
    throw new Error(`Chapter ${chapter_index} draft not found or empty`);
  }

  const bible = BibleDraftSchema.parse(novel.bible.content);
  const userId = payload.user_id ?? novel.user_id ?? undefined;
  const latestRun = await prisma.novelGenerationRun.findFirst({
    where: { novel_id },
    orderBy: { created_at: "desc" },
  });
  const policy = generationPolicy(latestRun?.config);
  const writerModel = payload.model?.trim() || resolveRunAgentModel(policy, "writer");
  const stateModel = resolveRunAgentModel(policy, "state_updater");
  const summarizerModel = resolveRunAgentModel(policy, "summarizer");

  const instructionModeration = await moderateContent({
    route: "/jobs/rework_chapter/instruction",
    text: instruction,
    userId,
    novelId: novel_id,
  });
  if (!instructionModeration.allowed) {
    throw new Error(`返工指令触发内容审核：${instructionModeration.reason ?? "MODERATION_BLOCKED"}`);
  }

  const arc = await readVolumeArc(novel_id, chapter_index);
  const memory = await loadStoryMemory(novel_id, novel.bible, chapter_index - 1, arc?.plan.thread_targets);
  const recalledBible = mergeRecalledState(bible, memory.state);
  const context = buildChapterContext(recalledBible, novel.chapters, chapter_index, {
    novelSummary: novel.novel_summary?.summary,
    volumeArc: arc,
  });

  const revisedRaw = await withLlmCallContext(
    {
      userId,
      novelId: novel_id,
      signal: execution?.signal,
      enforceQuota: true,
      beforeCall: async () => execution?.assertActive(),
    },
    () =>
      chatCompletionWithRetry({
        route: "/jobs/rework_chapter",
        agent: "writer",
        novelId: novel_id,
        userId,
        ...(writerModel ? { model: writerModel } : {}),
        messages: buildFullChapterReworkPrompt({
          context,
          chapterContent: targetChapter.content,
          instruction,
        }),
        temperature: 0.55,
        topP: 0.95,
        frequencyPenalty: 0.35,
        presencePenalty: 0.2,
        timeoutMs: 240_000,
      }),
  );

  const cleanedContent = cleanupWriterOutputWithReport(stripCodeFence(revisedRaw.content)).text.trim();
  if (!cleanedContent) {
    throw new Error("Rework returned empty content");
  }

  const outputModeration = await moderateContent({
    route: "/jobs/rework_chapter/output",
    text: cleanedContent,
    userId,
    novelId: novel_id,
  });
  if (!outputModeration.allowed) {
    throw new Error(`返工后正文触发内容审核：${outputModeration.reason ?? "MODERATION_BLOCKED"}`);
  }

  const maxDoneChapter = novel.chapters
    .filter((c) => c.status === "done" && c.content.trim().length > 0)
    .reduce((max, c) => Math.max(max, c.chapter_index), 0);
  const shouldSyncState = chapter_index >= maxDoneChapter;

  const syncedBible = shouldSyncState
    ? await computeReworkStateDiff({
        novelId: novel_id,
        recalledBible,
        storyState: memory.state,
        chapterIndex: chapter_index,
        title: targetChapter.title,
        content: cleanedContent,
        model: stateModel,
      })
    : null;

  await prisma.$transaction(async (tx) => {
    await execution?.assertActive(tx);

    await tx.chapterVersion.create({
      data: {
        chapter_id: targetChapter.id,
        title: targetChapter.title,
        content: targetChapter.content,
        status: targetChapter.status,
        source: "ai",
      },
    });

    const updatedChapter = await tx.chapterDraft.update({
      where: { id: targetChapter.id, version: targetChapter.version },
      data: {
        content: cleanedContent,
        status: "done",
        summary_dirty: true,
        index_dirty: true,
        version: { increment: 1 },
      },
    });

    if (syncedBible) {
      const compacted = compactBibleCompatibilitySnapshot(syncedBible, chapter_index);
      const updatedBible = await tx.bibleDraft.update({
        where: { novel_id, updated_at: novel.bible!.updated_at },
        data: { content: compacted },
      });
      await syncStoryMemory(tx, novel_id, compacted, updatedBible.updated_at, {
        kind: "generated_chapter",
        chapterIndex: chapter_index,
        chapterId: updatedChapter.id,
        chapterVersion: updatedChapter.version,
      });
    }

    if (latestRun && tx.novelGenerationRun) {
      const runConfig = isPlainRecord(latestRun.config) ? latestRun.config : {};
      const runPolicy = generationPolicy(runConfig);
      const prevFlagged = runPolicy.flagged_chapters ?? [];
      if (prevFlagged.some((item) => item.chapter_index === chapter_index)) {
        await tx.novelGenerationRun.update({
          where: { id: latestRun.id },
          data: {
            config: {
              ...runConfig,
              flagged_chapters: prevFlagged.filter((item) => item.chapter_index !== chapter_index),
            } as Prisma.InputJsonValue,
          },
        });
      }
    }

    for (const type of ["summarize_chapter", "index_chapter"] as const) {
      await tx.backgroundJob.create({
        data: {
          type,
          novel_id,
          status: "pending",
          priority: getJobTypeConfig(type).defaultPriority,
          payload: {
            novel_id,
            chapter_id: updatedChapter.id,
            ...(latestRun ? { run_id: latestRun.id } : {}),
            ...(type === "summarize_chapter" && summarizerModel ? { model: summarizerModel } : {}),
          },
        },
      });
    }

    if (novel.novel_summary) {
      await tx.backgroundJob.create({
        data: {
          type: "refresh_summaries",
          novel_id,
          status: "pending",
          priority: getJobTypeConfig("refresh_summaries").defaultPriority,
          payload: { novel_id },
        },
      });
    }

    execution?.signal.throwIfAborted();
  });
}
