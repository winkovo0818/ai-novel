import type { NovelGenerationRun } from "@prisma/client";
import { z } from "zod";
import { getVolumes, type BibleDraft } from "@/lib/validation/schemas";
import { generationBudgetPause } from "./generationBudget";

export const DEFAULT_JUDGE_MACRO_THRESHOLD = 5;

export const FlaggedChapterSchema = z.object({
  chapter_index: z.number().int().positive(),
  reason: z.string().min(1).max(1000),
  score_pct: z.number().min(0).max(100).optional(),
  judge_macro: z.number().min(0).max(10).nullable().optional(),
  self_healed: z.boolean().default(false),
  flagged_at: z.string().min(1).optional(),
});
export type FlaggedChapter = z.infer<typeof FlaggedChapterSchema>;

export const AgentModelOverridesSchema = z.object({
  writer: z.string().trim().min(1).max(120).optional(),
  critic: z.string().trim().min(1).max(120).optional(),
  judge: z.string().trim().min(1).max(120).optional(),
  state_updater: z.string().trim().min(1).max(120).optional(),
  summarizer: z.string().trim().min(1).max(120).optional(),
  planner: z.string().trim().min(1).max(120).optional(),
  moderation: z.string().trim().min(1).max(120).optional(),
}).strict();

export const GenerationPolicySchema = z.object({
  continuous: z.boolean().default(false),
  planning_window: z.number().int().min(1).max(20).default(10),
  stop_after_chapter: z.number().int().positive().max(2_147_483_647).optional(),
  daily_cost_cap_cny: z.number().finite().positive().optional(),
  unlimited_budget: z.boolean().optional(),
  model: z.string().min(1).max(120).optional(),
  /** Optional per-agent model overrides (writer, critic, judge, state_updater, summarizer, planner, moderation). */
  agent_models: AgentModelOverridesSchema.optional(),
  /**
   * Per-chapter cap on state-diff items (validateStateDiff). Default mirrors
   * DEFAULT_MAX_STATE_CHANGES — real-run calibration puts a normal chapter at
   * 17–24 items on deepseek-v4-flash, so 30 clears that with headroom while
   * still bounding full-state regurgitation. Hard range 5–40.
   */
  max_state_changes: z.number().int().min(5).max(40).default(30),
  /**
   * P2 LLM Judge：shadow（默认）只记录评分不判定——接入门槛为与人工标注的
   * Spearman ≥ 0.6 / 维度 MAE ≤ 2.0（见 OPTIMIZATION_PLAN_2026-10 P2.3），标定
   * 通过前禁止 enforce。enforce 在宏观结构均分 < threshold 时并入质量门理由。
   */
  judge_mode: z.enum(["off", "shadow", "enforce"]).default("shadow"),
  /** Optional override for Judge macro score threshold (0-10; defaults to DEFAULT_JUDGE_MACRO_THRESHOLD = 5). */
  judge_macro_threshold: z.number().min(0).max(10).optional(),
  /** Max automatic structural revision passes when `judge_mode === "enforce"` blocks a chapter (0-2). */
  judge_max_revisions: z.number().int().min(0).max(2).optional(),
  /** Run Shadow Judge asynchronously as a low-priority `judge_chapter` job instead of blocking chapter commit. */
  judge_async_shadow: z.boolean().optional(),
  /** Enable L1 autonomous multi-agent loop (never stall on single-chapter quality/state issues). */
  autonomous_loop: z.boolean().optional(),
  /** Original one-sentence idea used to bootstrap this novel autonomously. */
  idea: z.string().trim().min(1).max(2000).optional(),
  /** Autopilot tier identifier (`short` | `medium` | `long`). */
  tier: z.enum(["short", "medium", "long"]).optional(),
  /** Whether the user explicitly supplied a title rather than letting bootstrap_novel name it. */
  custom_title: z.boolean().optional(),
  /** Count of chapters automatically healed after an initial quality/state-diff issue. */
  self_heal_count: z.number().int().nonnegative().optional(),
  /** Chapters flagged for user spot-checking during acceptance without halting the loop. */
  flagged_chapters: z.array(FlaggedChapterSchema).optional(),
});
export type GenerationPolicy = z.infer<typeof GenerationPolicySchema>;

/** Legacy runs did not persist a policy. Malformed policies fail closed. */
export function generationPolicy(config: unknown) {
  return GenerationPolicySchema.parse(config ?? {});
}

export function nextPlanningTarget(current: number, window: number) {
  const target = current + window;
  if (!Number.isSafeInteger(target) || target > 2_147_483_647) throw new Error("章节编号已达到数据库上限");
  return target;
}

export interface ComputeChapterRunTransitionInput {
  run: Pick<NovelGenerationRun, "id" | "novel_id" | "total_chapters" | "checkpoint_mode">;
  latest: NovelGenerationRun;
  bible: BibleDraft;
  policy: ReturnType<typeof generationPolicy>;
  chapterIndex: number;
  accepted: boolean;
  failureReason?: string;
  stateDiffOnlyFailure?: boolean;
  now?: Date;
}

/** Shared run state transition after a chapter pass or a single-chapter StateDiff recovery. */
export function computeChapterRunTransition(input: ComputeChapterRunTransitionInput) {
  const { run, latest, bible, policy, chapterIndex, accepted } = input;
  const now = input.now ?? new Date();
  const budgetPause = generationBudgetPause(latest, now);
  const overBudget = Boolean(budgetPause);
  const atVolumeEnd = getVolumes(bible).some(
    (v) => v.chapters.at(-1)?.index === chapterIndex && (!policy.continuous || v.chapters.length >= 80),
  );
  const horizonReached = chapterIndex >= run.total_chapters;
  const completed =
    (!policy.continuous && (accepted || run.checkpoint_mode === "none") && horizonReached)
    || (policy.continuous && accepted && policy.stop_after_chapter != null && chapterIndex >= policy.stop_after_chapter);
  const needsReview = !accepted && (policy.continuous || run.checkpoint_mode !== "none");
  const paused = !completed && (overBudget || (run.checkpoint_mode === "per_volume" && atVolumeEnd));
  const planning = policy.continuous && horizonReached && !paused && !needsReview;
  const total = planning
    ? Math.min(policy.stop_after_chapter ?? 2_147_483_647, nextPlanningTarget(chapterIndex, policy.planning_window))
    : run.total_chapters;
  const status = needsReview ? "needs_review" : completed ? "completed" : paused ? "paused" : planning ? "planning" : "running";
  const updateData = {
    status,
    ...((accepted || (!policy.continuous && run.checkpoint_mode === "none")) ? { current_chapter: chapterIndex } : {}),
    ...(planning ? { total_chapters: total } : {}),
    ...(accepted ? { last_progress_at: now } : {}),
    ...(status === "paused"
      ? { pause_reason: budgetPause?.pause_reason ?? "volume_review", resume_after: budgetPause?.resume_after ?? null }
      : needsReview
        ? { pause_reason: input.stateDiffOnlyFailure ? "state_diff_review" : null, resume_after: null }
        : {}),
    last_error: needsReview
      ? `第 ${chapterIndex} 章需要复核：${input.failureReason ?? "未通过质量检查"}`
      : overBudget
        ? budgetPause!.last_error
        : paused
          ? "本卷已完成，请复核后继续"
          : null,
  };
  const nextJob = status === "running" || status === "planning"
    ? {
        type: (planning ? "plan_outline" : "generate_chapter") as "plan_outline" | "generate_chapter",
        payload: {
          novel_id: run.novel_id,
          ...(planning ? { target_chapters: total } : { chapter_index: chapterIndex + 1 }),
          run_id: run.id,
        },
      }
    : null;
  return { status, updateData, nextJob };
}
