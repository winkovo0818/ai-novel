import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { generationBudgetPause } from "@/lib/agent/generationBudget";
import { generationCallContext } from "@/lib/agent/generationExecution";
import { generationPolicy } from "@/lib/agent/generationPolicy";
import { getRun, markNeedsReview } from "@/lib/agent/generationRun";
import { syncStoryMemory } from "@/lib/agent/storyMemory";
import { withLlmCallContext } from "@/lib/llm/callContext";
import { chatCompletionWithRetry, type ChatMessage } from "@/lib/llm/client";
import { parseFirstJsonObject } from "@/lib/llm/extractJson";
import { resolveRunAgentModel } from "@/lib/llm/modelRouting";
import { buildBiblePrompt } from "@/lib/llm/prompts/bible";
import { moderateContent } from "@/lib/moderation/moderate";
import { logWarn } from "@/lib/observability/logger";
import { BibleDraftSchema, NovelProfileSchema, getAllChapters, type BibleDraft } from "@/lib/validation/schemas";
import type { JobExecution } from "./execution";
import { getJobTypeConfig } from "./queue";

export interface BootstrapNovelPayload {
  novel_id: string;
  run_id: string;
  target_chapters: number;
}

export function isBootstrapNovelPayload(p: unknown): p is BootstrapNovelPayload {
  if (!p || typeof p !== "object" || Array.isArray(p)) return false;
  const obj = p as Partial<BootstrapNovelPayload>;
  return (
    typeof obj.novel_id === "string"
    && typeof obj.run_id === "string"
    && typeof obj.target_chapters === "number"
    && Number.isInteger(obj.target_chapters)
    && obj.target_chapters > 0
  );
}

function summarizeBibleForModeration(bible: BibleDraft): string {
  return [
    bible.meta.suggested_title,
    bible.world.setting_summary,
    ...bible.world.rules,
    ...bible.characters.map((c) => `${c.name} ${c.motivation} ${c.goals}`),
    ...getAllChapters(bible).map((c) => `${c.title} ${c.summary}`),
  ].join("\n");
}

async function generateValidatedBible(input: {
  novelId: string;
  userId: string;
  model?: string;
  messages: ChatMessage[];
}): Promise<BibleDraft> {
  const first = await chatCompletionWithRetry({
    route: "/jobs/bootstrap_novel",
    agent: "planner",
    novelId: input.novelId,
    userId: input.userId,
    ...(input.model ? { model: input.model } : {}),
    messages: input.messages,
    responseFormat: "json_object",
    temperature: 0.7,
    timeoutMs: 180_000,
  });

  const parsedFirst = BibleDraftSchema.safeParse(parseFirstJsonObject(first.content));
  if (parsedFirst.success) return parsedFirst.data;

  const errorHint = parsedFirst.error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
    .join("; ");

  logWarn("jobs.bootstrap_novel.bible_retry", {
    novel_id: input.novelId,
    error: errorHint,
  });

  const retry = await chatCompletionWithRetry({
    route: "/jobs/bootstrap_novel",
    agent: "planner",
    novelId: input.novelId,
    userId: input.userId,
    ...(input.model ? { model: input.model } : {}),
    messages: [
      ...input.messages,
      { role: "assistant", content: first.content.slice(0, 8000) },
      {
        role: "user",
        content: `上一次输出未通过结构校验（${errorHint}）。请严格按 system 中的 JSON Schema 修正并重新输出完整 JSON（不要 Markdown 代码块、不要注释）。`,
      },
    ],
    responseFormat: "json_object",
    temperature: 0.4,
    timeoutMs: 180_000,
  });

  const parsedRetry = BibleDraftSchema.safeParse(parseFirstJsonObject(retry.content));
  if (!parsedRetry.success) {
    throw new Error(`Bible generation output failed schema validation: ${parsedRetry.error.issues[0]?.message ?? "invalid JSON"}`);
  }
  return parsedRetry.data;
}

export async function handleBootstrapNovel(payload: Prisma.JsonValue, execution?: JobExecution): Promise<void> {
  if (!isBootstrapNovelPayload(payload)) throw new Error("Invalid bootstrap_novel payload");
  const { novel_id, run_id, target_chapters } = payload;

  const run = await getRun(run_id);
  if (!run || run.novel_id !== novel_id) throw new Error("Bootstrap run not found or belongs to another novel");
  if (run.status !== "planning" || run.total_chapters !== target_chapters) return;

  const budgetPause = generationBudgetPause(run);
  if (budgetPause) {
    await prisma.novelGenerationRun.updateMany({
      where: { id: run_id, status: "planning" },
      data: { status: "paused", ...budgetPause },
    });
    return;
  }

  const novel = await prisma.novel.findUnique({ where: { id: novel_id }, include: { bible: true } });
  if (!novel || novel.deleted_at || novel.user_id !== run.user_id) {
    throw new Error("Novel not available to run owner");
  }

  const profile = NovelProfileSchema.parse(novel.profile);
  const policy = generationPolicy(run.config);
  const plannerModel = resolveRunAgentModel(policy, "planner");

  // Idempotent fast-path: if the Bible already exists, hand straight off to outline/chapter planning.
  if (novel.bible) {
    const existingBible = BibleDraftSchema.parse(novel.bible.content);
    await prisma.$transaction(async (tx) => {
      await execution?.assertActive(tx);
      const locked = await tx.novelGenerationRun.updateMany({
        where: { id: run_id, status: "planning", total_chapters: target_chapters },
        data: { updated_at: new Date() },
      });
      if (!locked.count) return;
      const latest = await tx.novelGenerationRun.findUniqueOrThrow({ where: { id: run_id } });
      const pause = generationBudgetPause(latest);
      const needsPlanning = getAllChapters(existingBible).length < target_chapters;
      const status = pause ? "paused" : needsPlanning ? "planning" : "running";
      await tx.novelGenerationRun.update({
        where: { id: run_id },
        data: { status, last_progress_at: new Date(), ...(pause ?? { last_error: null }) },
      });
      if (!pause) {
        const nextType = needsPlanning ? "plan_outline" : "generate_chapter";
        await tx.backgroundJob.create({
          data: {
            novel_id,
            status: "pending",
            type: nextType,
            priority: getJobTypeConfig(nextType).defaultPriority,
            payload: {
              novel_id,
              run_id,
              ...(needsPlanning ? { target_chapters } : { chapter_index: latest.current_chapter + 1 }),
            },
          },
        });
      }
      execution?.signal.throwIfAborted();
    });
    return;
  }

  const idea = policy.idea?.trim() || profile.description.trim();
  if (!idea) {
    throw new Error("bootstrap_novel requires a non-empty idea or profile description");
  }

  const ideaModeration = await moderateContent({
    route: "/jobs/bootstrap_novel/idea",
    text: idea,
    userId: run.user_id,
    novelId: novel_id,
  });
  if (!ideaModeration.allowed) {
    await markNeedsReview(run.id, `创作灵感触发内容审核：${ideaModeration.reason ?? "MODERATION_BLOCKED"}`);
    return;
  }

  const desiredTotal = policy.stop_after_chapter ?? target_chapters;
  const messages = buildBiblePrompt({
    logline: idea,
    profile,
    totalChapters: Math.min(target_chapters, desiredTotal),
  });

  const bible = await withLlmCallContext(
    generationCallContext({ runId: run_id, novelId: novel_id, userId: run.user_id, phase: "planning", execution }),
    () =>
      generateValidatedBible({
        novelId: novel_id,
        userId: run.user_id,
        model: plannerModel,
        messages,
      }),
  );

  const bibleModeration = await moderateContent({
    route: "/jobs/bootstrap_novel/bible",
    text: summarizeBibleForModeration(bible),
    userId: run.user_id,
    novelId: novel_id,
  });
  if (!bibleModeration.allowed) {
    await markNeedsReview(run.id, `生成的世界观与大纲触发内容审核：${bibleModeration.reason ?? "MODERATION_BLOCKED"}`);
    return;
  }

  await prisma.$transaction(async (tx) => {
    await execution?.assertActive(tx);
    const locked = await tx.novelGenerationRun.updateMany({
      where: { id: run_id, status: "planning", total_chapters: target_chapters },
      data: { updated_at: new Date() },
    });
    if (!locked.count) return;

    const suggestedTitle = bible.meta.suggested_title.trim();
    if (!policy.custom_title && suggestedTitle) {
      await tx.novel.update({
        where: { id: novel_id },
        data: { title: suggestedTitle },
      });
    }

    const savedBible = await tx.bibleDraft.upsert({
      where: { novel_id },
      create: { novel_id, content: bible },
      update: { content: bible },
    });

    const latestBeforeSync = await tx.novelGenerationRun.findUniqueOrThrow({ where: { id: run_id } });
    await syncStoryMemory(tx, novel_id, bible, savedBible.updated_at, {
      kind: "baseline",
      chapterIndex: latestBeforeSync.current_chapter,
    });

    const latest = await tx.novelGenerationRun.findUniqueOrThrow({ where: { id: run_id } });
    const pause = generationBudgetPause(latest);
    const needsPlanning = getAllChapters(bible).length < target_chapters;
    const status = pause ? "paused" : needsPlanning ? "planning" : "running";

    await tx.novelGenerationRun.update({
      where: { id: run_id },
      data: { status, last_progress_at: new Date(), ...(pause ?? { last_error: null }) },
    });

    if (!pause) {
      const nextType = needsPlanning ? "plan_outline" : "generate_chapter";
      await tx.backgroundJob.create({
        data: {
          novel_id,
          status: "pending",
          type: nextType,
          priority: getJobTypeConfig(nextType).defaultPriority,
          payload: {
            novel_id,
            run_id,
            ...(needsPlanning ? { target_chapters } : { chapter_index: latest.current_chapter + 1 }),
          },
        },
      });
    }
    execution?.signal.throwIfAborted();
  });
}
