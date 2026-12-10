import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { JobDeferredError } from "@/lib/jobs/deferred";
import { chatCompletionWithRetry } from "@/lib/llm/client";
import { buildJudgePrompt, JUDGE_PROMPT_VERSION, type JudgePromptInput } from "@/lib/llm/prompts/judge";
import { DEFAULT_JUDGE_MACRO_THRESHOLD } from "@/lib/agent/generationPolicy";
import { logWarn } from "@/lib/observability/logger";
import { judgeComparablePercent, judgeMacroAverage, parseJudgeVerdict } from "./llmJudge";

type JudgeAttempt = JudgePromptInput & {
  novelId: string;
  runId?: string;
  chapterIndex: number;
  mode: "shadow" | "enforce";
  model?: string;
  qualityFloor: number;
  heuristicPct: number;
  gatePass: boolean;
  macroThreshold?: number;
};

const settings = { temperature: 0, responseFormat: "json_object", timeoutMs: 120_000 } as const;

/** Capture the exact prompt before the request, even if the worker dies mid-call. */
export async function scoreJudgeAttempt(input: JudgeAttempt) {
  const macroThreshold = input.macroThreshold ?? DEFAULT_JUDGE_MACRO_THRESHOLD;
  const messages = buildJudgePrompt(input);
  const context = { novel_id: input.novelId, run_id: input.runId, chapter_index: input.chapterIndex };
  let snapshotId: string | undefined;
  try {
    const snapshot = await prisma.judgeSnapshot.create({
      data: {
        ...context, mode: input.mode, prompt_version: JUDGE_PROMPT_VERSION, requested_model: input.model,
        request_settings: { ...settings, macro_threshold: macroThreshold }, messages: messages.map(({ role, content }) => ({ role, content })),
        window_chapters: input.window.map(chapter => chapter.chapterIndex),
        open_expectations: (input.openExpectations ?? []).map(entry => ({ ...entry })),
        quality_floor: input.qualityFloor, heuristic_pct: input.heuristicPct, gate_pass: input.gatePass,
      },
      select: { id: true },
    });
    snapshotId = snapshot.id;
  } catch {
    // Diagnostics must not change generation or leak manuscript text via a Prisma error.
    logWarn("gate.judge.snapshot_create_failed", context);
  }

  const outcome: Prisma.JudgeSnapshotUpdateInput = { status: "call_failed" };
  try {
    const response = await chatCompletionWithRetry({
      route: "/agent/quality-gate/judge", agent: "judge", novelId: input.novelId,
      model: input.model, messages, ...settings,
    });
    outcome.response_model = response.model;
    const verdict = parseJudgeVerdict(response.content);
    if (!verdict) {
      outcome.status = "invalid_response";
      return null;
    }
    const macro = judgeMacroAverage(verdict);
    const comparable = judgeComparablePercent(verdict);
    const wouldBlock = macro === null ? null : macro < macroThreshold;
    Object.assign(outcome, {
      status: "ok", verdict: { ...verdict }, macro_score: macro, comparable_pct: comparable, would_block: wouldBlock,
    } satisfies Prisma.JudgeSnapshotUpdateInput);
    return { verdict, macro, comparable, wouldBlock, macroThreshold };
  } catch (error) {
    if (error instanceof JobDeferredError) {
      outcome.status = "deferred";
      throw error;
    }
    logWarn("gate.judge.call_failed", { ...context, snapshot_id: snapshotId });
    return null;
  } finally {
    if (snapshotId) {
      try {
        await prisma.judgeSnapshot.update({
          where: { id: snapshotId },
          data: { ...outcome, finished_at: new Date() },
          select: { id: true },
        });
      } catch {
        // The remaining pending row records an unknown result; it is never a negative example.
        logWarn("gate.judge.snapshot_finish_failed", { ...context, snapshot_id: snapshotId });
      }
    }
  }
}
