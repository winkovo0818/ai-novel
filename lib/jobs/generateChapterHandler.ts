import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { runChapterPipeline, reviseChapterForMacroFeedback, type ChapterPipelineResult } from "@/lib/agent/chapterPipeline";
import type { CriticIssue } from "@/lib/agent/contracts";
import { getRun, markNeedsReview } from "@/lib/agent/generationRun";
import { computeChapterRunTransition, DEFAULT_JUDGE_MACRO_THRESHOLD, generationPolicy, type FlaggedChapter } from "@/lib/agent/generationPolicy";
import { DEFAULT_QUALITY_FLOOR, evaluateChapterGate } from "@/lib/agent/qualityGate";
import type { QualityChapterInput } from "@/lib/evals/novelQuality";
import type { JudgeVerdict } from "@/lib/evals/llmJudge";
import { collectOpenExpectations, type OpenExpectation } from "@/lib/agent/openExpectations";
import { chatCompletionWithRetry } from "@/lib/llm/client";
import { withLlmCallContext } from "@/lib/llm/callContext";
import { parseFirstJsonObject } from "@/lib/llm/extractJson";
import { buildStateDiffPrompt } from "@/lib/llm/prompts/stateDiff";
import { moderateContent } from "@/lib/moderation/moderate";
import { applyStateDiff, validateStateDiff } from "@/lib/validation/stateDiffMerge";
import { BibleDraftSchema, NovelProfileSchema, StateDiffSchema, getAllChapters, type BibleDraft } from "@/lib/validation/schemas";
import { compactBibleCompatibilitySnapshot, loadStoryMemory, mergeRecalledState, syncStoryMemory } from "@/lib/agent/storyMemory";
import { readVolumeArc } from "@/lib/agent/volumePlanStore";
import { overduePayoffs } from "@/lib/agent/volumePlan";
import { generationCallContext } from "@/lib/agent/generationExecution";
import { scoreJudgeAttempt } from "@/lib/evals/judgeSnapshot";
import { resolveRunAgentModel } from "@/lib/llm/modelRouting";
import { sendGenerationAlertWebhook, type GenerationAlertWebhookEvent } from "@/lib/observability/alertWebhook";
import { logInfo, logWarn } from "@/lib/observability/logger";
import { JobDeferredError } from "./deferred";
import type { JobExecution } from "./execution";
import { getJobTypeConfig } from "./queue";

export interface GenerateChapterPayload {
  novel_id: string;
  chapter_index: number;
  revision_rounds?: number;
  run_id?: string;
}
export function isGenerateChapterPayload(p: unknown): p is GenerateChapterPayload {
  if (typeof p !== "object" || p === null) return false;
  const o = p as Partial<GenerateChapterPayload>;
  return typeof o.novel_id === "string" && Number.isInteger(o.chapter_index) && (o.chapter_index ?? 0) > 0;
}

/** No state is written until the chapter, verdict, and state update are ready. */
async function chapterStateDiff(novelId: string, bible: BibleDraft, result: ChapterPipelineResult, model?: string, storyState = bible.story_state, maxStateChanges?: number) {
  try {
    const request = {
      route: "/jobs/generate_chapter/state-diff", agent: "state_updater", novelId,
      model,
      messages: buildStateDiffPrompt({ bible, storyState,
        chapterIndex: result.chapterIndex, chapterTitle: result.title, chapterContent: result.content }),
      responseFormat: "json_object" as const, temperature: 0, timeoutMs: 90_000,
    };
    let diff = StateDiffSchema.safeParse(parseFirstJsonObject((await chatCompletionWithRetry(request)).content));
    if (!diff.success) {
      // F7（2026-10 真实跑批第 26/29 章两实例）：模型偶发输出劣化 JSON，重试第二个
      // 样本即可解析。镜像 Critic 的两连失败模式——单次解析失败不再挂起整章。
      diff = StateDiffSchema.safeParse(parseFirstJsonObject((await chatCompletionWithRetry(request)).content));
      if (!diff.success) return { reason: "状态变更 JSON 无法解析" };
    }
    const issues = validateStateDiff(bible, diff.data, result.content, maxStateChanges != null ? { maxStateChanges } : undefined);
    if (issues.length) return { reason: issues.map(i => i.message).join("；") };
    return { bible: applyStateDiff(bible, diff.data, result.chapterIndex) };
  } catch (error) {
    if (error instanceof JobDeferredError) throw error;
    return { reason: error instanceof Error ? error.message : "状态更新失败" };
  }
}

export async function handleGenerateChapter(payload: Prisma.JsonValue, execution?: JobExecution): Promise<void> {
  if (!isGenerateChapterPayload(payload)) throw new Error("Invalid generate_chapter payload");
  const { novel_id, chapter_index, run_id } = payload;
  const run = run_id ? await getRun(run_id) : null;
  if (run_id && !run) throw new Error(`generate_chapter: run ${run_id} not found`);
  if (run && (run.status !== "running" || run.current_chapter >= chapter_index)) return;
  if (run && chapter_index !== run.current_chapter + 1) throw new Error("Generation chapter is out of order");
  if (run && run.novel_id !== novel_id) throw new Error("Generation run belongs to another novel");
  const policy = generationPolicy(run?.config);
  const novel = await prisma.novel.findUnique({
    where: { id: novel_id }, include: {
      bible: true, chapters: { where: { chapter_index: { gte: Math.max(1, chapter_index - 20) } },
        orderBy: { chapter_index: "asc" }, include: { summary: true } },
      volume_summaries: { orderBy: { volume_index: "asc" } }, novel_summary: true,
    },
  });
  if (!novel || novel.deleted_at || !novel.bible) throw new Error("Novel or Bible not found");
  const bible = BibleDraftSchema.parse(novel.bible.content);
  const profile = NovelProfileSchema.parse(novel.profile);
  const existing = novel.chapters.find(c => c.chapter_index === chapter_index);
  if (existing?.content.trim()) {
    if (run) await markNeedsReview(run.id, `第 ${chapter_index} 章已有正文，请确认后继续，自动生成不会覆盖已有内容`);
    return;
  }
  const arc = await readVolumeArc(novel_id, chapter_index);
  const memory = await loadStoryMemory(novel_id, novel.bible, chapter_index - 1, arc?.plan.thread_targets);
  if (memory.stale_records || memory.historical_available === false) {
    if (run) await markNeedsReview(run.id, "历史正文已修改，请校准剧情状态后再继续");
    return;
  }
  const recalledBible = mergeRecalledState(bible, memory.state);
  const writerModel = resolveRunAgentModel(policy, "writer");
  const criticModel = resolveRunAgentModel(policy, "critic");
  const judgeModel = resolveRunAgentModel(policy, "judge");
  const stateModel = resolveRunAgentModel(policy, "state_updater");
  const summarizerModel = resolveRunAgentModel(policy, "summarizer");
  const userId = run?.user_id ?? novel.user_id ?? undefined;
  await withLlmCallContext(generationCallContext({ runId: run?.id, novelId: novel_id, userId, phase: "running", execution }), async () => {
    let result = await runChapterPipeline({
      model: writerModel,
      criticModel,
      novelId: novel_id, userId, signal: execution?.signal, bible: { ...bible, story_state: memory.state }, volumeArc: arc, profile, chapters: novel.chapters,
      chapterIndex: chapter_index, revisionRounds: run?.revision_rounds ?? payload.revision_rounds,
      novelSummary: novel.novel_summary?.summary, volumeSummaries: novel.volume_summaries,
    });
    const moderation = await moderateContent({ route: "/jobs/generate_chapter", text: result.content, userId, novelId: novel_id });
    if (!moderation.allowed) {
      if (run) await markNeedsReview(run.id, `第 ${chapter_index} 章触发内容审核：${moderation.reason ?? "MODERATION_BLOCKED"}`);
      return;
    }
    let qualityWindow = buildQualityWindow(novel.chapters, chapter_index, result, bible);
    let gate = evaluateChapterGate(qualityWindow, bible, {
      qualityFloor: run?.quality_floor, criticIssues: result.criticIssues,
    });
    // P2 LLM Judge：窗口级语义与宏观结构评分。shadow 只记录（标定前不判定）；
    // enforce 在宏观结构均分 < threshold（连续重复节拍/线索无限递延/局面不变）时触发定向修订或止链。
    const macroThreshold = policy.judge_macro_threshold ?? DEFAULT_JUDGE_MACRO_THRESHOLD;
    const maxJudgeRevisions = policy.judge_mode === "enforce" ? (policy.judge_max_revisions ?? 0) : 0;
    const asyncShadowEnv = ["1", "true"].includes(process.env.JOB_JUDGE_ASYNC_SHADOW?.trim().toLowerCase() ?? "");
    const asyncShadowJudge = policy.judge_mode === "shadow" && (policy.judge_async_shadow ?? asyncShadowEnv);
    let judgeBlockReason: string | null = null;
    let lastJudgeMacro: number | null = null;
    let selfHealed = false;
    let pendingShadowJudgePayload: Prisma.InputJsonValue | null = null;
    if (policy.judge_mode !== "off") {
      // 悬置期待账本（2026-10-03 裁决）：judge 需要看见跨章延宕循环才能识别
      // 「再探一次—半个答案—收好—大事再说」的腻章模式。
      const openExpectations = collectOpenExpectations(memory.state, chapter_index);
      if (asyncShadowJudge) {
        pendingShadowJudgePayload = {
          novel_id,
          ...(run_id ? { run_id } : {}),
          ...(userId ? { user_id: userId } : {}),
          chapter_index,
          mode: "shadow",
          ...(judgeModel ? { model: judgeModel } : {}),
          quality_floor: run?.quality_floor ?? DEFAULT_QUALITY_FLOOR,
          heuristic_pct: gate.scorePct,
          gate_pass: gate.pass,
          macro_threshold: macroThreshold,
          window: qualityWindow.map((c) => ({
            chapterIndex: c.chapterIndex,
            title: c.title,
            content: c.content,
            ...(c.outlineSummary ? { outlineSummary: c.outlineSummary } : {}),
          })),
          open_expectations: openExpectations.map((e) => ({ ...e })),
        } satisfies Prisma.InputJsonValue;
      } else {
        let assessment = await scoreJudgeAttempt({
          window: qualityWindow, bible, openExpectations, novelId: novel_id, runId: run_id,
          chapterIndex: chapter_index, mode: policy.judge_mode, model: judgeModel,
          qualityFloor: run?.quality_floor ?? DEFAULT_QUALITY_FLOOR, heuristicPct: gate.scorePct, gatePass: gate.pass,
          macroThreshold,
        });
        for (let attempt = 0; attempt < maxJudgeRevisions && gate.pass && assessment?.wouldBlock; attempt += 1) {
          const revised = await reviseChapterForMacroFeedback({
            model: writerModel,
            criticModel,
            novelId: novel_id, userId, signal: execution?.signal, bible: { ...bible, story_state: memory.state },
            volumeArc: arc, profile, chapters: novel.chapters, chapterIndex: chapter_index,
            novelSummary: novel.novel_summary?.summary, volumeSummaries: novel.volume_summaries,
            title: result.title,
            content: result.content,
            macroFeedback: extractMacroFeedback(assessment.verdict, assessment.macro ?? 0, macroThreshold, openExpectations),
          });
          result = {
            ...revised,
            cost: {
              cny: result.cost.cny + revised.cost.cny,
              tokenIn: result.cost.tokenIn + revised.cost.tokenIn,
              tokenOut: result.cost.tokenOut + revised.cost.tokenOut,
            },
            rawCleanupHits: result.rawCleanupHits,
          };
          const revisedModeration = await moderateContent({ route: "/jobs/generate_chapter", text: result.content, userId, novelId: novel_id });
          if (!revisedModeration.allowed) {
            if (run) await markNeedsReview(run.id, `第 ${chapter_index} 章触发内容审核：${revisedModeration.reason ?? "MODERATION_BLOCKED"}`);
            return;
          }
          qualityWindow = buildQualityWindow(novel.chapters, chapter_index, result, bible);
          gate = evaluateChapterGate(qualityWindow, bible, {
            qualityFloor: run?.quality_floor, criticIssues: result.criticIssues,
          });
          if (!gate.pass) break;
          assessment = await scoreJudgeAttempt({
            window: qualityWindow, bible, openExpectations, novelId: novel_id, runId: run_id,
            chapterIndex: chapter_index, mode: policy.judge_mode, model: judgeModel,
            qualityFloor: run?.quality_floor ?? DEFAULT_QUALITY_FLOOR, heuristicPct: gate.scorePct, gatePass: gate.pass,
            macroThreshold,
          });
        }
        if (assessment) {
          lastJudgeMacro = assessment.macro ?? null;
          const { verdict, comparable, macro, wouldBlock } = assessment;
          if (policy.judge_mode === "shadow") {
            logInfo("gate.judge.shadow", { novel_id, chapter_index, heuristic_pct: gate.scorePct,
              judge_comparable: comparable, judge_macro: macro, summary: verdict.summary, confidence: verdict.confidence });
          } else if (wouldBlock) {
            judgeBlockReason = `LLM Judge 宏观结构评分 ${macro}/10 < ${macroThreshold}：${verdict.summary}`;
          }
        }
      }
    }

    // 计入章内 Critic → Revise 成功救回并通过质检的自愈次数。
    if (result.revisedRounds > 0 && gate.pass && !judgeBlockReason) {
      selfHealed = true;
    }

    // L1 autonomous loop: run targeted self-healing revisions forwarding Critic + Gate/Judge issues.
    // If the inner Critic→Revise loop already ran (>=1 pass) and no macro Judge block exists,
    // consolidate outer self-healing to 1 deep structural pass instead of repeating 2 more passes.
    if (policy.autonomous_loop && (!gate.pass || judgeBlockReason)) {
      const openExpectations = collectOpenExpectations(memory.state, chapter_index);
      const alreadyCriticRevised =
        result.revisedRounds > 0
        && !judgeBlockReason
        && countBlockingCriticIssues(result.criticIssues) > 0;
      const maxSelfHealAttempts = alreadyCriticRevised ? 1 : 2;
      for (let healAttempt = 0; healAttempt < maxSelfHealAttempts && (!gate.pass || Boolean(judgeBlockReason)); healAttempt += 1) {
        const prevBlocking = countBlockingCriticIssues(result.criticIssues);
        const summaryParts = [
          !gate.pass ? `质量门控未达标（${gate.scorePct?.toFixed(1) ?? "?"}分）：${gate.reason ?? "未通过"}` : null,
          judgeBlockReason,
        ].filter((part): part is string => Boolean(part));
        const needsMacroHint = Boolean(judgeBlockReason) || prevBlocking === 0;
        try {
          const healed = await reviseChapterForMacroFeedback({
            model: writerModel,
            criticModel,
            novelId: novel_id,
            userId,
            signal: execution?.signal,
            bible: { ...bible, story_state: memory.state },
            volumeArc: arc,
            profile,
            chapters: novel.chapters,
            chapterIndex: chapter_index,
            novelSummary: novel.novel_summary?.summary,
            volumeSummaries: novel.volume_summaries,
            title: result.title,
            content: result.content,
            criticIssues: result.criticIssues,
            ...(needsMacroHint
              ? {
                  macroFeedback: {
                    macroScore: lastJudgeMacro ?? 0,
                    threshold: macroThreshold,
                    summary: summaryParts.join("；") || "请强化冲突推进、人物动机闭环并去除模板腔",
                    weakDimensions: [],
                    openExpectations,
                  },
                }
              : {}),
          });
          result = {
            ...result,
            cost: {
              cny: result.cost.cny + healed.cost.cny,
              tokenIn: result.cost.tokenIn + healed.cost.tokenIn,
              tokenOut: result.cost.tokenOut + healed.cost.tokenOut,
            },
          };
          const healedModeration = await moderateContent({ route: "/jobs/generate_chapter", text: healed.content, userId, novelId: novel_id });
          if (!healedModeration.allowed) {
            if (run) await markNeedsReview(run.id, `第 ${chapter_index} 章触发内容审核：${healedModeration.reason ?? "MODERATION_BLOCKED"}`);
            return;
          }
          const healedWindow = buildQualityWindow(novel.chapters, chapter_index, { ...healed, rawCleanupHits: result.rawCleanupHits }, bible);
          const healedGate = evaluateChapterGate(healedWindow, bible, {
            qualityFloor: run?.quality_floor,
            criticIssues: healed.criticIssues,
          });
          let healedJudgeBlock: string | null = null;
          if (policy.judge_mode === "enforce" && healedGate.pass) {
            const healedAssessment = await scoreJudgeAttempt({
              window: healedWindow,
              bible,
              openExpectations,
              novelId: novel_id,
              runId: run_id,
              chapterIndex: chapter_index,
              mode: policy.judge_mode,
              model: judgeModel,
              qualityFloor: run?.quality_floor ?? DEFAULT_QUALITY_FLOOR,
              heuristicPct: healedGate.scorePct,
              gatePass: healedGate.pass,
              macroThreshold,
            });
            if (healedAssessment) {
              lastJudgeMacro = healedAssessment.macro ?? lastJudgeMacro;
              if (healedAssessment.wouldBlock) {
                healedJudgeBlock = `LLM Judge 宏观结构评分 ${healedAssessment.macro}/10 < ${macroThreshold}：${healedAssessment.verdict.summary}`;
              }
            }
          }
          const healedBlocking = countBlockingCriticIssues(healed.criticIssues);
          const clearedAll = healedGate.pass && !healedJudgeBlock;
          const clearedGate = healedGate.pass && !gate.pass;
          const improvedScore = (healedGate.scorePct ?? 0) > (gate.scorePct ?? 0);
          const reducedBlocking = healedBlocking < prevBlocking;
          const shouldAdopt =
            clearedAll
            || clearedGate
            || reducedBlocking
            || (healedBlocking === prevBlocking && improvedScore);
          if (shouldAdopt) {
            result = {
              ...healed,
              cost: result.cost,
              rawCleanupHits: result.rawCleanupHits,
            };
            qualityWindow = healedWindow;
            gate = healedGate;
            judgeBlockReason = healedJudgeBlock;
            if (clearedAll || clearedGate || reducedBlocking) {
              selfHealed = true;
            }
          }
          if (clearedAll) break;
        } catch (error) {
          if (error instanceof JobDeferredError) throw error;
          logWarn("jobs.generate_chapter.self_heal_failed", {
            novel_id,
            chapter_index,
            heal_attempt: healAttempt + 1,
            error: error instanceof Error ? error.message : "self-heal failed",
          });
          break;
        }
      }
    }

    const criticalFactBlocked =
      Boolean(policy.autonomous_loop) && hasCriticalFactConflict(result.criticIssues);
    // Failed output remains an editable draft; it never receives done status.
    let state = criticalFactBlocked
      ? { reason: "本章残留严重事实冲突，已跳过剧情记忆写入以防污染后续章节" }
      : (gate.pass && !judgeBlockReason) || (policy.autonomous_loop && result.content.trim().length > 0)
        ? await chapterStateDiff(novel_id, recalledBible, result, stateModel, memory.state, policy.max_state_changes)
        : { reason: judgeBlockReason ?? gate.reason };
    if (!criticalFactBlocked && policy.autonomous_loop && !state.bible && result.content.trim().length > 0 && (policy.max_state_changes ?? 30) < 40) {
      const relaxed = await chapterStateDiff(novel_id, recalledBible, result, stateModel, memory.state, 40);
      if (relaxed.bible) {
        state = relaxed;
        selfHealed = true;
      }
    }
    const overdue = state.bible ? overduePayoffs(arc, state.bible.story_state, chapter_index) : [];
    if (overdue.length && !policy.autonomous_loop) {
      state = { reason: `本章已到线索回收期限：${overdue.join("、")}` };
    }
    const flagReasons: string[] = [];
    if (policy.autonomous_loop) {
      if (!gate.pass) flagReasons.push(gate.reason ?? "质量门控未达标");
      if (judgeBlockReason) flagReasons.push(judgeBlockReason);
      if (!state.bible) flagReasons.push(state.reason ?? "剧情状态同步未完成");
      if (overdue.length > 0) flagReasons.push(`已到线索回收期限：${overdue.join("、")}`);
    }
    const stateDiffOnlyFailure = gate.pass && !judgeBlockReason && !state.bible && overdue.length === 0;
    const accepted = policy.autonomous_loop ? true : gate.pass && !judgeBlockReason && Boolean(state.bible);
    let completionAlertEvent: GenerationAlertWebhookEvent | null = null;
    try {
      await prisma.$transaction(async tx => {
        await execution?.assertActive(tx);
        if (run) {
          const locked = await tx.novelGenerationRun.updateMany({
            where: { id: run.id, status: "running", current_chapter: run.current_chapter },
            data: { updated_at: new Date() },
          });
          if (!locked.count) return; // pause, cancel or another execution won
        }
        const data = { title: result.title, content: result.content, status: accepted ? "done" : "draft",
          summary_dirty: true, index_dirty: true };
        const chapter = existing
          ? await tx.chapterDraft.update({ where: { id: existing.id, version: existing.version, content: existing.content },
              data: { ...data, version: { increment: 1 } } })
          : await tx.chapterDraft.create({ data: { ...data, novel_id, chapter_index } });
        if (existing) await tx.chapterVersion.create({ data: {
          chapter_id: existing.id, title: existing.title, content: existing.content, status: existing.status, source: "ai",
        } });
        if (state.bible) {
          const compactedBible = compactBibleCompatibilitySnapshot(state.bible, chapter_index);
          const updated = await tx.bibleDraft.update({ where: { novel_id, updated_at: novel.bible!.updated_at }, data: { content: compactedBible } });
          await syncStoryMemory(tx, novel_id, compactedBible, updated.updated_at, { kind: "generated_chapter", chapterIndex: chapter_index, chapterId: chapter.id, chapterVersion: chapter.version });
        }
        for (const type of ["summarize_chapter", "index_chapter"] as const) {
          await tx.backgroundJob.create({ data: { type, novel_id, status: "pending",
            priority: getJobTypeConfig(type).defaultPriority,
            payload: {
              novel_id,
              chapter_id: chapter.id,
              ...(run_id ? { run_id } : {}),
              ...(type === "summarize_chapter" && summarizerModel ? { model: summarizerModel } : {}),
            } } });
        }
        if (pendingShadowJudgePayload) {
          await tx.backgroundJob.create({
            data: {
              type: "judge_chapter",
              novel_id,
              status: "pending",
              priority: getJobTypeConfig("judge_chapter").defaultPriority,
              payload: pendingShadowJudgePayload,
            },
          });
        }
        if (run) {
          const latest = await tx.novelGenerationRun.findUniqueOrThrow({ where: { id: run.id } });
          const transition = computeChapterRunTransition({
            run,
            latest,
            bible,
            policy,
            chapterIndex: chapter_index,
            accepted,
            failureReason: state.reason ?? gate.reason,
            stateDiffOnlyFailure,
          });
          let nextFlaggedCount = 0;
          let runUpdateData: Prisma.NovelGenerationRunUpdateInput = transition.updateData;
          if (policy.autonomous_loop) {
            const latestConfig = isPlainRecord(latest.config) ? latest.config : {};
            const latestPolicy = generationPolicy(latestConfig);
            const prevFlagged = latestPolicy.flagged_chapters ?? [];
            const nextFlagged = mergeFlaggedChapters(prevFlagged, chapter_index, flagReasons, {
              scorePct: gate.scorePct,
              judgeMacro: lastJudgeMacro,
              selfHealed,
            });
            nextFlaggedCount = nextFlagged.length;
            const prevHealCount = latestPolicy.self_heal_count ?? 0;
            const nextHealCount = prevHealCount + (selfHealed ? 1 : 0);
            if (selfHealed || flagReasons.length > 0 || prevFlagged.length !== nextFlagged.length) {
              runUpdateData = {
                ...transition.updateData,
                config: {
                  ...latestConfig,
                  self_heal_count: nextHealCount,
                  flagged_chapters: nextFlagged,
                } as Prisma.InputJsonValue,
              };
            }
          }
          await tx.novelGenerationRun.update({ where: { id: run.id }, data: runUpdateData });
          if (transition.status === "completed" && tx.novelGenerationAlert) {
            const now = new Date();
            const message = nextFlaggedCount > 0
              ? `《${novel.title}》已完成全部 ${chapter_index} 章创作（其中 ${nextFlaggedCount} 章建议重点抽检），请前往验收`
              : `《${novel.title}》已完成全部 ${chapter_index} 章创作，请前往验收`;
            await tx.novelGenerationAlert.upsert({
              where: { run_id_kind: { run_id: run.id, kind: "completed" } },
              create: { run_id: run.id, kind: "completed", message },
              update: { message, read_at: null, resolved_at: null, created_at: now },
            });
            completionAlertEvent = {
              runId: run.id,
              novelId: novel_id,
              novelTitle: novel.title,
              kind: "completed",
              message,
              status: "completed",
              pauseReason: null,
              currentChapter: chapter_index,
              totalChapters: latest.total_chapters,
              occurredAt: now.toISOString(),
            };
          }
          if (transition.nextJob) {
            await tx.backgroundJob.create({ data: {
              type: transition.nextJob.type,
              novel_id,
              status: "pending",
              priority: getJobTypeConfig(transition.nextJob.type).defaultPriority,
              payload: transition.nextJob.payload,
            } });
          }
        }
        execution?.signal.throwIfAborted();
      });
      if (completionAlertEvent) {
        await sendGenerationAlertWebhook(completionAlertEvent).catch(() => {});
      }
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && ["P2002", "P2025"].includes(String(error.code))) {
        if (run) await markNeedsReview(run.id, `第 ${chapter_index} 章或作品设定已被修改，生成结果未覆盖原文`);
        return;
      }
      throw error;
    }
  });
}

function buildQualityWindow(
  priorChapters: Array<{ chapter_index: number; title: string | null; content: string }>,
  chapterIndex: number,
  result: ChapterPipelineResult,
  bible: BibleDraft,
): QualityChapterInput[] {
  // outlineSummary 让 continuity 维度的「大纲关键词重合」子项能正常计分；
  // rawCleanupHits 让 ai_voice 维度感知模型原始输出的 AI 痕迹（清洗前）。
  const outlineByIndex = new Map(getAllChapters(bible).map((c) => [c.index, c.summary ?? ""]));
  const window: QualityChapterInput[] = priorChapters
    .filter((c) => c.chapter_index < chapterIndex)
    .map((c) => ({
      chapterIndex: c.chapter_index,
      title: c.title ?? "",
      content: c.content,
      outlineSummary: outlineByIndex.get(c.chapter_index),
    }));
  window.push({
    chapterIndex,
    title: result.title,
    content: result.content,
    outlineSummary: outlineByIndex.get(chapterIndex),
    rawCleanupHits: result.rawCleanupHits,
  });
  return window.slice(-3);
}

const MACRO_DIMENSION_KEYS = new Set(["clue_payoff", "situation_change", "arc_progress"]);

function extractMacroFeedback(
  verdict: JudgeVerdict,
  macroScore: number,
  threshold: number,
  openExpectations: ReadonlyArray<OpenExpectation>,
) {
  const weakDimensions = verdict.scores
    .filter((s) => MACRO_DIMENSION_KEYS.has(s.key) && s.score < threshold)
    .sort((a, b) => a.score - b.score)
    .map((s) => ({ key: s.key, score: s.score, evidence: s.evidence }));
  return {
    macroScore,
    threshold,
    summary: verdict.summary,
    weakDimensions,
    openExpectations,
  };
}

function countBlockingCriticIssues(issues: ReadonlyArray<CriticIssue>): number {
  return issues.filter((issue) => issue.severity === "critical" || issue.severity === "major").length;
}

const FACT_CONFLICT_TYPES = new Set<CriticIssue["type"]>(["character", "world_rule", "timeline", "plot_thread"]);

function hasCriticalFactConflict(issues: ReadonlyArray<CriticIssue>): boolean {
  return issues.some((issue) => issue.severity === "critical" && FACT_CONFLICT_TYPES.has(issue.type));
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeFlaggedChapters(
  existing: ReadonlyArray<FlaggedChapter>,
  chapterIndex: number,
  reasons: ReadonlyArray<string>,
  meta: { scorePct?: number; judgeMacro: number | null; selfHealed: boolean },
): FlaggedChapter[] {
  const withoutCurrent = existing.filter((item) => item.chapter_index !== chapterIndex);
  if (reasons.length === 0) return withoutCurrent;
  return [
    ...withoutCurrent,
    {
      chapter_index: chapterIndex,
      reason: reasons.join("；").slice(0, 1000),
      ...(typeof meta.scorePct === "number" ? { score_pct: meta.scorePct } : {}),
      judge_macro: meta.judgeMacro,
      self_healed: meta.selfHealed,
      flagged_at: new Date().toISOString(),
    },
  ].sort((a, b) => a.chapter_index - b.chapter_index);
}
