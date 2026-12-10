import type { VolumeArc } from "./volumePlan";
import { z } from "zod";
import { assembleChapterContext } from "@/lib/agent/chapterContextAssembly";
import type { ChapterDraftView } from "@/lib/agent/chapterContext";
import type { CriticIssue } from "@/lib/agent/contracts";
import { chatCompletionWithRetry } from "@/lib/llm/client";
import { parseFirstJsonObject, stripCodeFence } from "@/lib/llm/extractJson";
import { getGenerationPolicy } from "@/lib/llm/generationPolicy";
import { buildChapterPrompt } from "@/lib/llm/prompts/chapter";
import { buildChapterRevisionPrompt, type MacroRevisionFeedback } from "@/lib/llm/prompts/chapterRevision";
import { buildCriticPrompt, type CriticResult } from "@/lib/llm/prompts/critic";
import { findOverusedPhrases } from "@/lib/agent/phraseRepetition";
import { cleanupWriterOutputWithReport, aiSignatureHitTotal, type CleanupHit } from "@/lib/llm/writerOutputCleanup";
import { logWarn } from "@/lib/observability/logger";
import type { BibleDraft, NovelProfile } from "@/lib/validation/schemas";

const ROUTE_BASE = "/agent/chapter-pipeline";

/** revise 若让 AI 签名命中数比循环中最优版多出此阈值，回退到最优版（防越改越差）。 */
const REVISION_DEGRADE_THRESHOLD = 3;
const DEFAULT_REVISION_ROUNDS = 2;
// Cap writer output so one chapter stays inside the generate_chapter job timeout.
const MAX_TARGET_WORDS = 3000;
// Draft and revise each generate a full chapter, so they share the same budget.
// Slow models (e.g. mimo-v2.5-pro) take ~150-180s per pass; the old 120s revise
// cap timed out on every revision which — combined with the job-level timeout —
// left zombie handlers re-persisting chapters. Keep these above observed latency.
const WRITER_TIMEOUT_MS = 240_000;
const CRITIC_TIMEOUT_MS = 120_000;
const REVISE_TIMEOUT_MS = 240_000;

export interface RunChapterPipelineInput {
  novelId: string;
  userId?: string;
  signal?: AbortSignal;
  model?: string;
  /** Optional model override specifically for Critic passes (falls back to `model`). */
  criticModel?: string;
  completion?: typeof chatCompletionWithRetry;
  bible: BibleDraft;
  profile: NovelProfile;
  chapters: Array<ChapterDraftView & { summary?: { summary: string } | null }>;
  chapterIndex: number;
  /** Max self-revision passes when the critic flags major/critical issues. Default 2. */
  revisionRounds?: number;
  volumeArc?: VolumeArc;
  novelSummary?: string;
  volumeSummaries?: ReadonlyArray<{ volume_index: number; summary: string }>;
  /** Skip RAG retrieval (headless eval without pgvector). Default false. */
  skipRetrieval?: boolean;
}

export interface ChapterPipelineResult {
  chapterIndex: number;
  title: string;
  content: string;
  /** Issues from the final critic pass (empty if the chapter passed clean). */
  criticIssues: CriticIssue[];
  /** Revise passes actually executed (0 = draft passed the first critic). */
  revisedRounds: number;
  /** AI-signature rules that fired on the *raw* writer draft (pre-cleanup). */
  rawCleanupHits: CleanupHit[];
  cost: { cny: number; tokenIn: number; tokenOut: number };
  model: string;
}

interface CostAccumulator {
  cny: number;
  tokenIn: number;
  tokenOut: number;
  model: string;
}

/**
 * Parse the critic's JSON verdict. Returns `null` when the payload is not
 * parseable JSON — callers must treat that as "review outcome unknown"
 * (fail-closed), NOT as "no issues". The previous fail-open behavior
 * (returning empty issues) let unreviewed chapters slip past the quality
 * gate whenever the critic model drifted out of JSON mode.
 */
const CriticResultSchema = z.object({
  consistent: z.boolean(),
  issues: z.array(z.object({
    type: z.enum(["character", "world_rule", "plot_thread", "timeline", "tone", "logic_chain", "prose_quality"]),
    severity: z.enum(["critical", "major", "minor"]),
    description: z.string().min(1),
    suggestion: z.string().optional(),
  })).default([]),
});
function parseCriticResult(raw: string): CriticResult | null {
  const parsed = CriticResultSchema.safeParse(parseFirstJsonObject(raw));
  return parsed.success ? parsed.data : null;
}

/**
 * Synthetic issue injected when the critic output is unparseable twice in a
 * row. Severity `critical` keeps unreviewed output behind the quality gate.
 */
function buildCriticUnparseableIssue(chapterIndex: number): CriticIssue {
  return {
    type: "logic_chain",
    severity: "critical",
    description: `第 ${chapterIndex} 章的 Critic 审校输出连续两次无法解析，本章未经一致性审校。`,
    suggestion: "人工复核本章与前文的一致性后再定稿。",
  };
}

/** Only major/critical issues force another revise pass; minor notes don't. */
function hasBlockingIssue(issues: CriticIssue[]): boolean {
  return issues.some((issue) => issue.severity === "major" || issue.severity === "critical");
}

interface CriticPassContext {
  complete: typeof chatCompletionWithRetry;
  attribution: { userId?: string; signal?: AbortSignal; model?: string };
  novelId: string;
  chapterIndex: number;
  context: Awaited<ReturnType<typeof assembleChapterContext>>["context"];
  isMystery: boolean;
  accrue: (r: { costCny: number; tokenIn: number; tokenOut: number; model: string }) => void;
}

async function runFailClosedCritic(
  pass: CriticPassContext,
  chapterContent: string,
  round: number,
): Promise<{ unparseable: boolean; consistent: boolean; issues: CriticIssue[] }> {
  const invoke = async () => {
    const resp = await pass.complete({
      ...pass.attribution,
      route: `${ROUTE_BASE}/critic`,
      agent: "critic",
      novelId: pass.novelId,
      messages: buildCriticPrompt({
        context: pass.context,
        chapterContent,
        chapterIndex: pass.chapterIndex,
        isRevision: round > 0,
        isMystery: pass.isMystery,
      }),
      responseFormat: "json_object",
      temperature: 0,
      timeoutMs: CRITIC_TIMEOUT_MS,
    });
    pass.accrue(resp);
    return parseCriticResult(resp.content);
  };

  let critic = await invoke();
  if (critic === null) {
    logWarn("chapter_pipeline.critic_unparseable_retry", {
      novel_id: pass.novelId,
      chapter_index: pass.chapterIndex,
      round,
    });
    critic = await invoke();
  }
  if (critic === null) {
    logWarn("chapter_pipeline.critic_unparseable_final", {
      novel_id: pass.novelId,
      chapter_index: pass.chapterIndex,
      round,
    });
    return { unparseable: true, consistent: false, issues: [buildCriticUnparseableIssue(pass.chapterIndex)] };
  }

  const issues = !critic.consistent && critic.issues.length === 0
    ? [buildCriticUnparseableIssue(pass.chapterIndex)]
    : critic.issues;
  return { unparseable: false, consistent: critic.consistent, issues };
}

/**
 * Headless single-chapter pipeline: assemble context → writer draft → cleanup →
 * critic → revise (≤ revisionRounds) → cleanup. Pure of DB/SSE so the auto-pilot
 * job and the eval harness run the exact same generation path. Does NOT persist
 * or score quality — that's the job handler (落库) and quality gate (T11).
 */
export async function runChapterPipeline(input: RunChapterPipelineInput): Promise<ChapterPipelineResult> {
  const rounds = input.revisionRounds ?? DEFAULT_REVISION_ROUNDS;
  if (!Number.isInteger(rounds) || rounds < 0 || rounds > 4) throw new Error("revisionRounds must be an integer from 0 to 4");
  const complete = input.completion ?? chatCompletionWithRetry;
  const attribution = { userId: input.userId, signal: input.signal, model: input.model };
  const criticAttribution = { userId: input.userId, signal: input.signal, model: input.criticModel ?? input.model };
  input.signal?.throwIfAborted();
  const { context } = await assembleChapterContext({
    novelId: input.novelId,
    bible: input.bible,
    chapters: input.chapters,
    chapterIndex: input.chapterIndex,
    novelSummary: input.novelSummary,
    volumeSummaries: input.volumeSummaries,
    volumeArc: input.volumeArc,
    skipRetrieval: input.skipRetrieval,
  });

  const policy = getGenerationPolicy(input.profile);
  const cappedTargetWords = Math.min(policy.targetWordCount, MAX_TARGET_WORDS);
  const cost: CostAccumulator = { cny: 0, tokenIn: 0, tokenOut: 0, model: "unknown" };
  const accrue = (r: { costCny: number; tokenIn: number; tokenOut: number; model: string }) => {
    cost.cny += r.costCny;
    cost.tokenIn += r.tokenIn;
    cost.tokenOut += r.tokenOut;
    cost.model = r.model;
  };

  // G4：近 10 章惯用表达注入禁令（第二次通读实测「三下一停」30 章 43 次）。
  const overusedPhrases = findOverusedPhrases(
    input.chapters.slice(-10).map((c) => ({ chapter_index: c.chapter_index, content: c.content ?? "" })),
    { minCount: 3 },
  );

  // 1. Writer draft (non-streaming — the auto-pilot is a background job, not SSE).
  const draft = await complete({
    ...attribution,
    route: `${ROUTE_BASE}/draft`,
    agent: "writer",
    novelId: input.novelId,
    messages: buildChapterPrompt({
      context,
      profile: input.profile,
      generationPolicy: { ...policy, targetWordCount: cappedTargetWords },
      overusedPhrases,
    }),
    temperature: policy.temperature,
    topP: policy.topP,
    frequencyPenalty: policy.frequencyPenalty,
    presencePenalty: policy.presencePenalty,
    timeoutMs: WRITER_TIMEOUT_MS,
  });
  accrue(draft);

  const draftCleanup = cleanupWriterOutputWithReport(stripCodeFence(draft.content));
  const rawCleanupHits = draftCleanup.hits;
  let text = draftCleanup.text;
  // 跟踪循环中 AI 签名最低的版本，防止 revise 为修逻辑而引入新 AI 腔（越改越差）。
  let bestText = text;
  let bestAiHits = aiSignatureHitTotal(text);
  let passedClean = false;
  let criticIssues: CriticIssue[] = [];
  let revisedRounds = 0;

  // 2. Critic → revise loop. Stop as soon as no major/critical issues remain.
  const criticPass: CriticPassContext = {
    complete,
    attribution: criticAttribution,
    novelId: input.novelId,
    chapterIndex: input.chapterIndex,
    context,
    isMystery: policy.isMystery,
    accrue,
  };
  for (let round = 0; round <= rounds; round += 1) {
    // Fail-closed: unparseable critic output gets ONE immediate retry; if it
    // still can't be parsed we record a synthetic critical issue and stop —
    // revising is pointless without a concrete issue to fix, but the chapter
    // must NOT silently pass as "reviewed clean".
    const critic = await runFailClosedCritic(criticPass, text, round);
    criticIssues = critic.issues;
    if (critic.unparseable) break;
    if (!hasBlockingIssue(critic.issues) && critic.consistent) {
      passedClean = true;
      break;
    }

    if (round === rounds) break;
    input.signal?.throwIfAborted();
    const revised = await complete({
    ...attribution,
      route: `${ROUTE_BASE}/revise`,
      agent: "writer",
      novelId: input.novelId,
      messages: buildChapterRevisionPrompt({
        context,
        chapterContent: text,
        issues: critic.issues,
        structuralRewrite: round >= 1,
        targetWordCount: cappedTargetWords,
      }),
      temperature: 0.5,
      timeoutMs: REVISE_TIMEOUT_MS,
    });
    accrue(revised);
    text = cleanupWriterOutputWithReport(stripCodeFence(revised.content)).text;
    const revisedAiHits = aiSignatureHitTotal(text);
    if (revisedAiHits < bestAiHits) {
      bestText = text;
      bestAiHits = revisedAiHits;
    }
    revisedRounds += 1;
  }

  // 若 critic 未通过（轮次耗尽）且最后版 AI 签名显著高于循环中最优版，
  // 回退到最优版——critic 不通过已被质量门标记，至少不要让文风也退化。
  if (!passedClean) {
    const finalAiHits = aiSignatureHitTotal(text);
    if (finalAiHits > bestAiHits + REVISION_DEGRADE_THRESHOLD) {
      logWarn("chapter_pipeline.revision_degraded", {
        novel_id: input.novelId,
        chapter_index: input.chapterIndex,
        best_ai_hits: bestAiHits,
        final_ai_hits: finalAiHits,
      });
      text = bestText;
      const finalCritic = await complete({
        ...criticAttribution, route: `${ROUTE_BASE}/critic`, agent: "critic", novelId: input.novelId,
        messages: buildCriticPrompt({ context, chapterContent: text, chapterIndex: input.chapterIndex, isRevision: true, isMystery: policy.isMystery }),
        responseFormat: "json_object", temperature: 0, timeoutMs: CRITIC_TIMEOUT_MS,
      });
      accrue(finalCritic);
      const verdict = parseCriticResult(finalCritic.content);
      criticIssues = !verdict || (!verdict.consistent && !verdict.issues.length)
        ? [buildCriticUnparseableIssue(input.chapterIndex)] : verdict.issues;
    }
  }

  return {
    chapterIndex: input.chapterIndex,
    title: context.outline.title,
    content: text,
    criticIssues,
    revisedRounds,
    rawCleanupHits,
    cost: { cny: cost.cny, tokenIn: cost.tokenIn, tokenOut: cost.tokenOut },
    model: cost.model,
  };
}

export interface ReviseChapterForMacroInput extends RunChapterPipelineInput {
  title: string;
  content: string;
  criticIssues?: CriticIssue[];
  macroFeedback?: MacroRevisionFeedback;
}

/**
 * Targeted structural revision triggered when LLM Judge enforce mode blocks a chapter
 * for pacing stagnation / unresolved clue loops. Runs one writer revision pass
 * followed by a fail-closed Critic check.
 */
export async function reviseChapterForMacroFeedback(
  input: ReviseChapterForMacroInput,
): Promise<ChapterPipelineResult> {
  const complete = input.completion ?? chatCompletionWithRetry;
  input.signal?.throwIfAborted();
  const { context } = await assembleChapterContext({
    novelId: input.novelId,
    bible: input.bible,
    chapters: input.chapters,
    chapterIndex: input.chapterIndex,
    novelSummary: input.novelSummary,
    volumeSummaries: input.volumeSummaries,
    volumeArc: input.volumeArc,
    skipRetrieval: input.skipRetrieval,
  });

  const policy = getGenerationPolicy(input.profile);
  const cappedTargetWords = Math.min(policy.targetWordCount, MAX_TARGET_WORDS);
  const cost: CostAccumulator = { cny: 0, tokenIn: 0, tokenOut: 0, model: "unknown" };
  const accrue = (r: { costCny: number; tokenIn: number; tokenOut: number; model: string }) => {
    cost.cny += r.costCny;
    cost.tokenIn += r.tokenIn;
    cost.tokenOut += r.tokenOut;
    cost.model = r.model;
  };

  const revised = await complete({
    userId: input.userId,
    signal: input.signal,
    model: input.model,
    route: `${ROUTE_BASE}/macro-revise`,
    agent: "writer",
    novelId: input.novelId,
    messages: buildChapterRevisionPrompt({
      context,
      chapterContent: input.content,
      issues: input.criticIssues ?? [],
      structuralRewrite: true,
      targetWordCount: cappedTargetWords,
      ...(input.macroFeedback ? { macroFeedback: input.macroFeedback } : {}),
    }),
    temperature: 0.55,
    timeoutMs: REVISE_TIMEOUT_MS,
  });
  accrue(revised);

  const cleanup = cleanupWriterOutputWithReport(stripCodeFence(revised.content));
  const critic = await runFailClosedCritic(
    {
      complete,
      attribution: { userId: input.userId, signal: input.signal, model: input.criticModel ?? input.model },
      novelId: input.novelId,
      chapterIndex: input.chapterIndex,
      context,
      isMystery: policy.isMystery,
      accrue,
    },
    cleanup.text,
    1,
  );

  return {
    chapterIndex: input.chapterIndex,
    title: input.title,
    content: cleanup.text,
    criticIssues: critic.issues,
    revisedRounds: 1,
    rawCleanupHits: cleanup.hits,
    cost: { cny: cost.cny, tokenIn: cost.tokenIn, tokenOut: cost.tokenOut },
    model: cost.model,
  };
}
