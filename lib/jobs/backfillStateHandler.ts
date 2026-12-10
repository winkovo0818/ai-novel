import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { BibleDraftSchema, StateDiffSchema } from "@/lib/validation/schemas";
import { applyStateDiff, validateStateDiff } from "@/lib/validation/stateDiffMerge";
import { compactBibleCompatibilitySnapshot, syncStoryMemory, loadStoryMemory, mergeRecalledState } from "@/lib/agent/storyMemory";
import { computeChapterRunTransition, generationPolicy } from "@/lib/agent/generationPolicy";
import { getRun, markNeedsReview } from "@/lib/agent/generationRun";
import { readVolumeArc } from "@/lib/agent/volumePlanStore";
import { overduePayoffs } from "@/lib/agent/volumePlan";
import { resolveRunAgentModel } from "@/lib/llm/modelRouting";
import { chatCompletionWithRetry } from "@/lib/llm/client";
import { parseFirstJsonObject } from "@/lib/llm/extractJson";
import { buildStateDiffPrompt } from "@/lib/llm/prompts/stateDiff";
import { withLlmCallContext } from "@/lib/llm/callContext";
import { generationCallContext } from "@/lib/agent/generationExecution";
import type { JobExecution } from "./execution";
import { getJobTypeConfig } from "./queue";

export interface BackfillStatePayload {
  novel_id: string;
  run_id?: string;
  chapter_index?: number;
  max_state_changes?: number;
}
export function isBackfillStatePayload(p: unknown): p is BackfillStatePayload {
  if (typeof p !== "object" || p === null) return false;
  const o = p as Partial<BackfillStatePayload>;
  if (typeof o.novel_id !== "string") return false;
  if (o.chapter_index !== undefined && (!Number.isInteger(o.chapter_index) || o.chapter_index <= 0)) return false;
  return true;
}

/** 覆盖多章事件积累的合法上限（F3 校准：单章常态 17–24 条，批准滞后按序补齐时上限放宽到 schema 最大值）。 */
const MAX_STATE_CHANGES = 40;

/**
 * F1（2026-10 真实跑批 + 通读发现）：质量门拦下的章节保存为 draft 时不应用
 * state-diff，人工批准（PATCH → done）后状态层滞后；滞后累积会让下一次 diff
 * 覆盖多章事件而超过防回灌上限止链（第 8 章实测 26 条/4 章）。本任务为
 * checkpoint 之后的已定稿章节按序补跑 state-diff，批准路径不再丢状态。
 *
 * 无 checkpoint（从未自动连载）或无滞后时静默空转，因此可以放心在每次
 * 章节 draft→done 时入队。间隙章节始终在 checkpoint 尾部（run 停在第一个
 * gate 失败处），syncStoryMemory 的升序推进约束天然满足。
 */
export async function handleBackfillState(payload: Prisma.JsonValue, execution?: JobExecution): Promise<void> {
  if (!isBackfillStatePayload(payload)) throw new Error("Invalid backfill_state payload");
  if (typeof payload.run_id === "string" && typeof payload.chapter_index === "number") {
    await handleRetryChapterStateDiff(payload as Required<Pick<BackfillStatePayload, "novel_id" | "run_id" | "chapter_index">> & BackfillStatePayload, execution);
    return;
  }
  const novel = await prisma.novel.findUnique({ where: { id: payload.novel_id },
    include: { bible: true, chapters: { where: { status: "done" }, orderBy: { chapter_index: "asc" } } } });
  if (!novel || novel.deleted_at || !novel.bible) return;
  const checkpoint = await prisma.storyMemoryCheckpoint.findUnique({ where: { novel_id: novel.id } });
  if (!checkpoint) return; // 从未走过自动连载的作品没有状态层，无事可补
  const gaps = novel.chapters.filter(c => c.chapter_index > checkpoint.latest_chapter && c.content.trim());
  if (gaps.length === 0) return;

  let bible = BibleDraftSchema.parse(novel.bible.content);
  let bibleUpdatedAt = novel.bible.updated_at;
  await withLlmCallContext(generationCallContext({ novelId: novel.id, userId: novel.user_id ?? undefined,
    phase: "postprocessing", execution }), async () => {
    for (const chapter of gaps) {
      execution?.signal?.throwIfAborted();
      const request = {
        route: "/jobs/backfill_state/state-diff", agent: "state_updater", novelId: novel.id,
        messages: buildStateDiffPrompt({ bible, storyState: bible.story_state,
          chapterIndex: chapter.chapter_index, chapterTitle: chapter.title, chapterContent: chapter.content }),
        responseFormat: "json_object" as const, temperature: 0, timeoutMs: 90_000,
      };
      // 与 generate_chapter 的 F7 修复一致：解析失败重试第二个样本。
      let diff = StateDiffSchema.safeParse(parseFirstJsonObject((await chatCompletionWithRetry(request)).content));
      if (!diff.success) {
        diff = StateDiffSchema.safeParse(parseFirstJsonObject((await chatCompletionWithRetry(request)).content));
        if (!diff.success) throw new Error(`第 ${chapter.chapter_index} 章 state-diff 连续两次无法解析`);
      }
      const issues = validateStateDiff(bible, diff.data, chapter.content, { maxStateChanges: MAX_STATE_CHANGES });
      if (issues.length) throw new Error(`第 ${chapter.chapter_index} 章状态校验失败：${issues.map(i => i.message).join("；")}`);
      bible = compactBibleCompatibilitySnapshot(
        applyStateDiff(bible, diff.data, chapter.chapter_index),
        chapter.chapter_index,
      );
      const row = await prisma.$transaction(async tx => {
        await execution?.assertActive(tx);
        const updated = await tx.bibleDraft.update({
          where: { novel_id: novel.id, updated_at: bibleUpdatedAt },
          data: { content: bible as never },
        });
        await syncStoryMemory(tx, novel.id, bible, updated.updated_at,
          { kind: "generated_chapter", chapterIndex: chapter.chapter_index, chapterId: chapter.id, chapterVersion: chapter.version });
        execution?.signal?.throwIfAborted();
        return updated;
      });
      bibleUpdatedAt = row.updated_at; // 串行推进乐观锁水位
    }
  });
}

async function handleRetryChapterStateDiff(
  payload: Required<Pick<BackfillStatePayload, "novel_id" | "run_id" | "chapter_index">> & BackfillStatePayload,
  execution?: JobExecution,
): Promise<void> {
  const { novel_id, run_id, chapter_index } = payload;
  const run = await getRun(run_id);
  if (!run || run.novel_id !== novel_id || run.status !== "running" || run.current_chapter + 1 !== chapter_index) return;

  const novel = await prisma.novel.findUnique({
    where: { id: novel_id },
    include: { bible: true, chapters: { where: { chapter_index } } },
  });
  if (!novel || novel.deleted_at || !novel.bible) throw new Error("Novel or Bible not found");

  const chapter = novel.chapters.find((c) => c.chapter_index === chapter_index);
  if (!chapter || chapter.status !== "draft" || !chapter.content.trim()) {
    await markNeedsReview(run.id, `第 ${chapter_index} 章草稿状态已变更，请检查后恢复`);
    return;
  }

  const bible = BibleDraftSchema.parse(novel.bible.content);
  const policy = generationPolicy(run.config);
  const arc = await readVolumeArc(novel_id, chapter_index);
  const memory = await loadStoryMemory(novel_id, novel.bible, chapter_index - 1, arc?.plan.thread_targets);
  if (memory.stale_records || memory.historical_available === false) {
    await markNeedsReview(run.id, "历史正文已修改，请校准剧情状态后再继续");
    return;
  }

  const recalledBible = mergeRecalledState(bible, memory.state);
  const stateModel = resolveRunAgentModel(policy, "state_updater");
  const maxStateChanges = payload.max_state_changes ?? MAX_STATE_CHANGES;
  const userId = run.user_id ?? novel.user_id ?? undefined;

  await withLlmCallContext(
    generationCallContext({ runId: run.id, novelId: novel_id, userId, phase: "running", execution }),
    async () => {
      const request = {
        route: "/jobs/backfill_state/state-diff",
        agent: "state_updater",
        novelId: novel_id,
        model: stateModel,
        messages: buildStateDiffPrompt({
          bible: recalledBible,
          storyState: memory.state,
          chapterIndex: chapter.chapter_index,
          chapterTitle: chapter.title,
          chapterContent: chapter.content,
        }),
        responseFormat: "json_object" as const,
        temperature: 0,
        timeoutMs: 90_000,
      };
      let diff = StateDiffSchema.safeParse(parseFirstJsonObject((await chatCompletionWithRetry(request)).content));
      if (!diff.success) {
        diff = StateDiffSchema.safeParse(parseFirstJsonObject((await chatCompletionWithRetry(request)).content));
        if (!diff.success) {
          await markNeedsReview(run.id, `第 ${chapter_index} 章状态同步失败：状态变更 JSON 无法解析`, "state_diff_review");
          return;
        }
      }
      const issues = validateStateDiff(recalledBible, diff.data, chapter.content, { maxStateChanges });
      if (issues.length) {
        await markNeedsReview(run.id, `第 ${chapter_index} 章状态同步失败：${issues.map((i) => i.message).join("；")}`, "state_diff_review");
        return;
      }
      const nextBible = applyStateDiff(recalledBible, diff.data, chapter.chapter_index);
      const overdue = overduePayoffs(arc, nextBible.story_state, chapter.chapter_index);
      if (overdue.length) {
        await markNeedsReview(run.id, `第 ${chapter_index} 章已到线索回收期限：${overdue.join("、")}`);
        return;
      }

      try {
        await prisma.$transaction(async (tx) => {
          await execution?.assertActive(tx);
          const locked = await tx.novelGenerationRun.updateMany({
            where: { id: run.id, status: "running", current_chapter: run.current_chapter },
            data: { updated_at: new Date() },
          });
          if (!locked.count) return;
          const promoted = await tx.chapterDraft.update({
            where: { id: chapter.id, version: chapter.version, status: "draft" },
            data: { status: "done", version: { increment: 1 } },
          });
          const compactedBible = compactBibleCompatibilitySnapshot(nextBible, chapter.chapter_index);
          const updatedBible = await tx.bibleDraft.update({
            where: { novel_id, updated_at: novel.bible!.updated_at },
            data: { content: compactedBible as never },
          });
          await syncStoryMemory(tx, novel_id, compactedBible, updatedBible.updated_at, {
            kind: "generated_chapter",
            chapterIndex: chapter.chapter_index,
            chapterId: promoted.id,
            chapterVersion: promoted.version,
          });
          const latest = await tx.novelGenerationRun.findUniqueOrThrow({ where: { id: run.id } });
          const transition = computeChapterRunTransition({
            run,
            latest,
            bible: compactedBible,
            policy,
            chapterIndex: chapter.chapter_index,
            accepted: true,
          });
          await tx.novelGenerationRun.update({ where: { id: run.id }, data: transition.updateData });
          if (transition.nextJob) {
            await tx.backgroundJob.create({
              data: {
                type: transition.nextJob.type,
                novel_id,
                status: "pending",
                priority: getJobTypeConfig(transition.nextJob.type).defaultPriority,
                payload: transition.nextJob.payload,
              },
            });
          }
          execution?.signal?.throwIfAborted();
        });
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && ["P2002", "P2025"].includes(String(error.code))) {
          await markNeedsReview(run.id, `第 ${chapter_index} 章或作品设定已被修改，状态同步未覆盖原文`);
          return;
        }
        throw error;
      }
    },
  );
}
