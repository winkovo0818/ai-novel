import { JobDeferredError } from "@/lib/jobs/deferred";
// RAG memory retrieval with pgvector + pg_trgm hybrid recall.
//
// Strategy:
//   1. Dynamic query expansion: embed 3 chapter-scoped complementary queries
//      (beat/protagonist, active threads & aging open expectations, recent ending &
//      beat-mentioned entities), falling back to static cast/world queries when empty.
//   2. DB-side hybrid fusion: run pg_trgm / ILIKE lexical recall in PostgreSQL and
//      combine cross-channel hits via bounded RRF bonus while preserving max-similarity
//      dedup across vector queries (anti-inflation).
//   3. Time decay + reader feedback: boost nearby chapters with smooth decay and
//      apply helpful/irrelevant feedback multipliers.

import { prisma } from "@/lib/db";
import { createEmbeddings } from "@/lib/llm/embeddings";
import { getLlmMockScenario, isLlmMockEnabled } from "@/lib/llm/mock";
import type { BibleDraft, StoryStateV1 } from "@/lib/validation/schemas";
import type { RetrievalResult } from "@/lib/agent/contracts";
import type { VolumeArc } from "@/lib/agent/volumePlan";
import { collectOpenExpectations } from "@/lib/agent/openExpectations";
import { errorMessage, logError, logWarn } from "@/lib/observability/logger";

export type { RetrievalStatus } from "@/lib/agent/contracts";

export interface RetrieveMemoriesOptions {
  volumeArc?: VolumeArc;
  storyState?: StoryStateV1;
  recentEndingExcerpt?: string;
  enableLexicalSearch?: boolean;
}

type RetrievalChannel = "vector" | "lexical";

interface ScoredChunk {
  id: string;
  source: string;
  text: string;
  reason: string;
  score: number;
  chapterIndex: number;
  importance: number;
  chunkType: string;
  matchedKeywords: string[];
  lexicalScore?: number;
  channels: RetrievalChannel[];
}

interface LexicalHit {
  id: string;
  source: string;
  text: string;
  chapterIndex: number;
  importance: number;
  chunkType: string;
  lexicalScore: number;
}

const MAX_DYNAMIC_QUERY_CHARS = 420;
const RRF_K = 60;
const MAX_HYBRID_BONUS = 0.15;

function findAllOutlineChapters(bible: BibleDraft) {
  return [
    ...bible.outline.volume_1.chapters,
    ...(bible.outline.volumes?.flatMap((v) => v.chapters) ?? []),
  ];
}

function isRetrievalLexicalEnabled(options?: RetrieveMemoriesOptions): boolean {
  if (options?.enableLexicalSearch !== undefined) return options.enableLexicalSearch;
  const raw = process.env.RETRIEVAL_USE_LEXICAL?.trim().toLowerCase();
  return raw !== "0" && raw !== "false";
}

function truncateQuery(text: string): string {
  const trimmed = text.trim();
  return trimmed.length <= MAX_DYNAMIC_QUERY_CHARS
    ? trimmed
    : trimmed.slice(0, MAX_DYNAMIC_QUERY_CHARS);
}

/**
 * Build 3 chapter-scoped complementary queries (plus lexical keywords for DB
 * trigram/ILIKE matching), falling back to static cast/world queries when
 * dynamic story signals are unavailable (e.g., Chapter 1).
 */
export function buildRetrievalQueries(
  bible: BibleDraft,
  chapterIndex: number,
  options?: RetrieveMemoriesOptions,
): { queryTexts: string[]; lexicalKeywords: string[] } {
  const protagonist = bible.characters.find((c) => c.role === "protagonist");
  const current = findAllOutlineChapters(bible).find((c) => c.index === chapterIndex);
  const storyState = options?.storyState ?? bible.story_state;

  const queryTexts: string[] = [];

  // Query 1: Current chapter outline + protagonist
  const mainParts: string[] = [];
  if (current) {
    mainParts.push(current.title, current.summary ?? "");
  }
  if (protagonist) {
    mainParts.push(protagonist.name, protagonist.personality, protagonist.motivation);
  }
  const mainText = mainParts.join(" ").trim();
  if (mainText) queryTexts.push(mainText);

  // Query 2: Dynamic active threads & aging open expectations (fallback: all character names)
  const threadTargets = (options?.volumeArc?.plan.thread_targets ?? [])
    .map((t) => t.title.trim())
    .filter(Boolean);
  const openExpectations = collectOpenExpectations(storyState, chapterIndex, {
    minAge: 1,
    limit: 5,
  })
    .map((entry) => entry.title.trim())
    .filter(Boolean);
  const dynamicThreads = [...new Set([...threadTargets, ...openExpectations])].slice(0, 6);
  const threadParts = [...dynamicThreads];
  if (threadParts.length > 0 && threadParts.length < 3) {
    const arcAnchor = options?.volumeArc?.plan.turning_point?.slice(0, 120)
      ?? options?.volumeArc?.plan.central_conflict?.slice(0, 120);
    if (arcAnchor) threadParts.push(arcAnchor);
  }
  const threadQuery = threadParts.length > 0
    ? truncateQuery(threadParts.join(" "))
    : bible.characters.map((c) => c.name).join(" ").trim();
  if (threadQuery) queryTexts.push(threadQuery);

  // Query 3: Dynamic continuity ending + beat-mentioned entities (fallback: world setting + rules)
  const ending = options?.recentEndingExcerpt?.trim().slice(-280) ?? "";
  const beatContext = [current?.title ?? "", current?.summary ?? "", ending].join(" ");
  const entityCandidates = [
    ...bible.characters.map((c) => c.name),
    ...bible.world.factions.map((f) => f.name),
    ...bible.world.geography,
  ].map((name) => name.trim()).filter(Boolean);
  const mentionedEntities = [...new Set(
    entityCandidates
      .filter((name) => name.length >= 2 && beatContext.includes(name)),
  )].slice(0, 8);

  let continuityQuery = "";
  if (ending) {
    continuityQuery = truncateQuery([...mentionedEntities, ending].join(" "));
  } else if (mentionedEntities.length >= 2) {
    continuityQuery = truncateQuery([...mentionedEntities, bible.world.setting_summary].join(" "));
  } else {
    continuityQuery = [bible.world.setting_summary, ...bible.world.rules].join(" ").trim();
  }
  if (continuityQuery) queryTexts.push(continuityQuery);

  const uniqueQueries = [...new Set(queryTexts.map((q) => q.trim()).filter(Boolean))];

  // Lexical keywords prioritize chapter-specific signals before broad cast/world fallback.
  const prioritizedKeywords = [
    current?.title ?? "",
    ...dynamicThreads,
    ...mentionedEntities,
  ]
    .map((k) => k.trim())
    .filter((k) => k.length >= 2);
  const fallbackKeywords = [
    protagonist?.name ?? "",
    ...bible.characters.map((c) => c.name),
    ...bible.world.factions.map((f) => f.name),
  ]
    .map((k) => k.trim())
    .filter((k) => k.length >= 2);

  const lexicalKeywords = [...new Set(prioritizedKeywords)].slice(0, 10);
  if (lexicalKeywords.length < 2) {
    for (const kw of fallbackKeywords) {
      if (!lexicalKeywords.includes(kw)) lexicalKeywords.push(kw);
      if (lexicalKeywords.length >= 10) break;
    }
  }

  return { queryTexts: uniqueQueries, lexicalKeywords };
}

function buildQueryKeywords(
  bible: BibleDraft,
  chapterIndex: number,
  options?: RetrieveMemoriesOptions,
): string[] {
  const keywords: string[] = [];
  const protagonist = bible.characters.find((c) => c.role === "protagonist");
  if (protagonist) keywords.push(protagonist.name);
  bible.characters.forEach((c) => keywords.push(c.name));
  bible.world.factions.forEach((f) => keywords.push(f.name));
  keywords.push(...bible.world.geography);

  const current = findAllOutlineChapters(bible).find((c) => c.index === chapterIndex);
  if (current) keywords.push(current.title);

  const storyState = options?.storyState ?? bible.story_state;
  for (const target of options?.volumeArc?.plan.thread_targets ?? []) {
    if (target.title.trim().length >= 2) keywords.push(target.title.trim());
  }
  for (const exp of collectOpenExpectations(storyState, chapterIndex, { minAge: 1, limit: 5 })) {
    if (exp.title.trim().length >= 2) keywords.push(exp.title.trim());
  }

  return [...new Set(keywords)];
}

/**
 * Time-decay factor: smooth exponential decay so chunks from nearby
 * chapters get boosted relative to distant ones.
 *
 *   decay(distance) = 1 / (1 + TIME_DECAY_RATE * distance)
 *
 * 系数从 0.1 调缓到 0.05（实测 0.1 时距离 8 章只剩 56%，远端设定难进 top-K，
 * 导致第8章检索全是近章内容、第1-4章设定完全召回不到）。0.05 时距离 8 章仍有
 * 71%、距离 10 章 67%，让远端关键设定有机会进 top-K，同时近章仍保有优先。
 *
 *   distance 0  -> 1.000   (0.1: 1.000)
 *   distance 1  -> 0.952   (0.1: 0.909)
 *   distance 5  -> 0.800   (0.1: 0.667)
 *   distance 10 -> 0.667   (0.1: 0.500)
 */
const TIME_DECAY_RATE = 0.05;
function timeDecay(distance: number): number {
  return 1 / (1 + TIME_DECAY_RATE * distance);
}

function matchingKeywords(text: string, keywords: string[]): string[] {
  const lower = text.toLowerCase();
  return keywords.filter((keyword) => lower.includes(keyword.toLowerCase()));
}

/**
 * Run a single vector-similarity search and return scored chunks with
 * their chapter_index attached (via LEFT JOIN).
 */
async function singleSearch(
  embedding: number[],
  novelId: string,
  limit: number,
  chapterIndex: number,
): Promise<ScoredChunk[]> {
  const embeddingStr = "[" + embedding.join(",") + "]";
  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      text: string;
      chunk_type: string;
      chapter_id: string | null;
      importance: number | null;
      similarity: number;
      chapter_index: number | null;
    }>
  >`
    SELECT mc.id, mc.text, mc.chunk_type, mc.chapter_id, mc.importance,
      1 - (mc.embedding <=> ${embeddingStr}::vector) AS similarity,
      cd.chapter_index
    FROM "MemoryChunk" mc
    LEFT JOIN "ChapterDraft" cd ON mc.chapter_id = cd.id
    WHERE mc.novel_id = ${novelId} AND mc.embedding IS NOT NULL
      AND (mc.chapter_id IS NULL OR cd.chapter_index < ${chapterIndex})
    ORDER BY mc.embedding <=> ${embeddingStr}::vector
    LIMIT ${limit}
  `;

  return rows.map((row) => ({
    id: row.id,
    source: row.chapter_id ? "chapter:" + row.chapter_id : "novel",
    text: row.text,
    reason: "\u7c7b\u578b\uff1a" + row.chunk_type + "\uff0c\u76f8\u4f3c\u5ea6\uff1a" + (row.similarity * 100).toFixed(1) + "%",
    score: row.similarity,
    chapterIndex: row.chapter_index ?? 0,
    importance: row.importance ?? 1,
    chunkType: row.chunk_type,
    matchedKeywords: [],
    channels: ["vector"],
  }));
}

function escapeIlikePattern(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}

/**
 * DB-side lexical & trigram candidate search accelerated by `MemoryChunk_text_trgm_idx`.
 * Fail-open: returns [] when lexical extension is unavailable so vector recall stays intact.
 */
async function lexicalSearch(
  novelId: string,
  lexicalKeywords: string[],
  limit: number,
  chapterIndex: number,
): Promise<LexicalHit[]> {
  if (lexicalKeywords.length === 0) return [];
  const ilikePatterns = lexicalKeywords.map((kw) => `%${escapeIlikePattern(kw)}%`);
  const lexicalQuery = lexicalKeywords.slice(0, 6).join(" ").slice(0, 200);
  try {
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        text: string;
        chunk_type: string;
        chapter_id: string | null;
        importance: number | null;
        chapter_index: number | null;
        lexical_score: number;
      }>
    >`
      SELECT mc.id, mc.text, mc.chunk_type, mc.chapter_id, mc.importance,
        cd.chapter_index,
        GREATEST(
          COALESCE(word_similarity(${lexicalQuery}, mc.text), 0),
          CASE WHEN mc.text ILIKE ANY(${ilikePatterns}::text[]) THEN 0.55 ELSE 0.0 END
        ) AS lexical_score
      FROM "MemoryChunk" mc
      LEFT JOIN "ChapterDraft" cd ON mc.chapter_id = cd.id
      WHERE mc.novel_id = ${novelId}
        AND (mc.chapter_id IS NULL OR cd.chapter_index < ${chapterIndex})
        AND (
          mc.text ILIKE ANY(${ilikePatterns}::text[])
          OR ${lexicalQuery} <% mc.text
        )
      ORDER BY lexical_score DESC, mc.importance DESC
      LIMIT ${limit}
    `;
    return rows
      .filter((row) => typeof row.lexical_score === "number" && Number.isFinite(row.lexical_score) && row.lexical_score > 0)
      .map((row) => ({
        id: row.id,
        source: row.chapter_id ? "chapter:" + row.chapter_id : "novel",
        text: row.text,
        chapterIndex: row.chapter_index ?? 0,
        importance: row.importance ?? 1,
        chunkType: row.chunk_type,
        lexicalScore: Math.min(1, Math.max(0, row.lexical_score)),
      }));
  } catch (err) {
    if (err instanceof JobDeferredError) throw err;
    logWarn("retrieval.lexical_search_failed", {
      novel_id: novelId,
      chapter_index: chapterIndex,
      error: errorMessage(err),
    });
    return [];
  }
}

async function markRetrievedChunksUsed(chunkIds: string[]): Promise<void> {
  const ids = [...new Set(chunkIds)].filter(Boolean);
  if (ids.length === 0) return;
  await prisma.memoryChunk.updateMany({
    where: { id: { in: ids } },
    data: { last_used_at: new Date() },
  });
}

interface FeedbackCounts {
  helpful: number;
  irrelevant: number;
}

/**
 * Reader feedback is OFF only when explicitly disabled. Default-on means a
 * user who marks a chunk "irrelevant" sees it demoted/removed on the next
 * retrieval without flipping a flag. Set RETRIEVAL_USE_FEEDBACK=0 to fall
 * back to pure vector+decay ranking (used to A/B the effect).
 */
function isRetrievalFeedbackEnabled(): boolean {
  const raw = process.env.RETRIEVAL_USE_FEEDBACK?.trim().toLowerCase();
  return raw !== "0" && raw !== "false";
}

// Chunks marked irrelevant this many times are dropped from candidates
// entirely rather than just demoted — the reader has said "stop showing me
// this" more than once.
const IRRELEVANT_FILTER_THRESHOLD = 2;

/**
 * Aggregate helpful / irrelevant counts per chunk across the novel's feedback
 * rows. Scoped implicitly by the candidate ids (already novel-scoped from the
 * vector search). Best-effort: a feedback query failure degrades to "no
 * feedback" instead of breaking retrieval.
 */
async function fetchFeedbackCounts(chunkIds: string[]): Promise<Map<string, FeedbackCounts>> {
  const counts = new Map<string, FeedbackCounts>();
  const ids = [...new Set(chunkIds)].filter(Boolean);
  if (ids.length === 0) return counts;
  try {
    const grouped = await prisma.memoryFeedback.groupBy({
      by: ["memory_chunk_id", "rating"],
      where: { memory_chunk_id: { in: ids } },
      _count: { _all: true },
    });
    for (const row of grouped) {
      const entry = counts.get(row.memory_chunk_id) ?? { helpful: 0, irrelevant: 0 };
      if (row.rating === "helpful") entry.helpful = row._count._all;
      else if (row.rating === "irrelevant") entry.irrelevant = row._count._all;
      counts.set(row.memory_chunk_id, entry);
    }
  } catch (err) {
    if (err instanceof JobDeferredError) throw err;
    logError("retrieval.feedback_lookup_failed", { error: errorMessage(err) });
  }
  return counts;
}

/**
 * Per-chunk multiplier applied after vector × decay × importance. Each helpful
 * mark adds 0.1, each irrelevant subtracts 0.3, clamped to [0.1, 2.0] so a
 * single signal nudges ranking without letting feedback dominate similarity.
 */
function feedbackFactor(counts: FeedbackCounts | undefined): number {
  if (!counts) return 1;
  const raw = 1 + 0.1 * counts.helpful - 0.3 * counts.irrelevant;
  return Math.max(0.1, Math.min(2, raw));
}

export async function retrieveMemories(
  novelId: string,
  bible: BibleDraft,
  chapterIndex: number,
  topK = 5,
  options?: RetrieveMemoriesOptions,
): Promise<RetrievalResult> {
  if (isLlmMockEnabled() && getLlmMockScenario() === "retrieval-error") {
    const message = "Mock retrieval failure requested by LLM_MOCK_SCENARIO.";
    logError("retrieval.failed", {
      novel_id: novelId,
      chapter_index: chapterIndex,
      error: message,
    });
    return { status: "error", memories: [], errorMessage: message };
  }

  try {
    const protagonist = bible.characters.find((c) => c.role === "protagonist");
    const current = findAllOutlineChapters(bible).find((c) => c.index === chapterIndex);

    // --- 1. Build dynamic complementary queries + lexical keywords ---
    const { queryTexts, lexicalKeywords } = buildRetrievalQueries(bible, chapterIndex, options);

    if (queryTexts.length === 0) {
      return { status: "empty", memories: [], explanation: { queryTexts: [], keywordFilters: [] } };
    }

    // --- 2. Batch-embed all queries in one API call ---
    const embeddings = await createEmbeddings(queryTexts);
    const keywords = buildQueryKeywords(bible, chapterIndex, options);
    const retrievalExplanation = { queryTexts, keywordFilters: keywords };
    const candidateLimit = Math.max(topK * 3, 15);

    // --- 3. Run vector searches first, then optional DB lexical recall ---
    const allHits = await Promise.all(
      embeddings.map((emb) => singleSearch(emb, novelId, candidateLimit, chapterIndex)),
    );
    const lexicalHits = isRetrievalLexicalEnabled(options)
      ? await lexicalSearch(novelId, lexicalKeywords, candidateLimit, chapterIndex)
      : [];

    // Merge vector queries by max similarity (prevents multi-query inflation).
    const merged = new Map<string, ScoredChunk>();
    for (const hits of allHits) {
      for (const hit of hits) {
        const key = hit.text.slice(0, 100);
        const existing = merged.get(key);
        if (existing) {
          existing.score = Math.max(existing.score, hit.score);
          existing.matchedKeywords = [
            ...new Set([...existing.matchedKeywords, ...matchingKeywords(hit.text, keywords)]),
          ];
          if (
            Math.abs(hit.chapterIndex - chapterIndex) <
            Math.abs(existing.chapterIndex - chapterIndex)
          ) {
            existing.chapterIndex = hit.chapterIndex;
          }
        } else {
          merged.set(key, {
            ...hit,
            channels: [...hit.channels],
            matchedKeywords: matchingKeywords(hit.text, keywords),
          });
        }
      }
    }

    // Fuse lexical candidates via bounded cross-channel RRF bonus.
    for (let idx = 0; idx < lexicalHits.length; idx += 1) {
      const hit = lexicalHits[idx];
      const key = hit.text.slice(0, 100);
      const lexicalRank = idx + 1;
      const existing = merged.get(key);
      if (existing) {
        const bonus = Math.min(MAX_HYBRID_BONUS, (1 / (RRF_K + lexicalRank)) * 9);
        existing.score = Math.min(1, existing.score + bonus);
        existing.lexicalScore = Math.max(existing.lexicalScore ?? 0, hit.lexicalScore);
        if (!existing.channels.includes("lexical")) {
          existing.channels.push("lexical");
          existing.reason += "\uff0c\u8bcd\u6cd5\u53ec\u56de";
        }
        existing.matchedKeywords = [
          ...new Set([...existing.matchedKeywords, ...matchingKeywords(hit.text, keywords)]),
        ];
      } else {
        const baseScore = Math.min(0.85, Math.max(0.35, hit.lexicalScore));
        merged.set(key, {
          id: hit.id,
          source: hit.source,
          text: hit.text,
          reason: "\u7c7b\u578b\uff1a" + hit.chunkType + "\uff0c\u8bcd\u6cd5\u53ec\u56de\uff1a" + (hit.lexicalScore * 100).toFixed(1) + "%",
          score: baseScore,
          chapterIndex: hit.chapterIndex,
          importance: hit.importance,
          chunkType: hit.chunkType,
          lexicalScore: hit.lexicalScore,
          channels: ["lexical"],
          matchedKeywords: matchingKeywords(hit.text, keywords),
        });
      }
    }

    let scored = [...merged.values()];

    if (scored.length === 0) {
      return { status: "empty", memories: [], explanation: retrievalExplanation };
    }

    // --- 4. Keyword pre-filter ---
    // 纯 OR 过滤太宽（正文几乎必含某角色/地名）→ 收紧：含主角名/本章标题视为强相关直接保留；
    // 否则要求命中 ≥2 个实体，挡掉"只蹭了一个边缘配角/地名"的无关 chunk。
    if (keywords.length > 0) {
      const protagonistName = protagonist?.name;
      const chapterTitle = current?.title;
      const filtered = scored.filter((row) => {
        if (row.matchedKeywords.length === 0) return false;
        if (protagonistName && row.matchedKeywords.includes(protagonistName)) return true;
        if (chapterTitle && row.matchedKeywords.includes(chapterTitle)) return true;
        return row.matchedKeywords.length >= 2;
      });
      if (filtered.length > 0) scored = filtered;
    }

    // --- 4.5 Reader-feedback filter + ranking signal ---
    const feedbackEnabled = isRetrievalFeedbackEnabled();
    const feedbackById = feedbackEnabled
      ? await fetchFeedbackCounts(scored.map((row) => row.id))
      : new Map<string, FeedbackCounts>();
    if (feedbackEnabled && feedbackById.size > 0) {
      const kept = scored.filter(
        (row) => (feedbackById.get(row.id)?.irrelevant ?? 0) < IRRELEVANT_FILTER_THRESHOLD,
      );
      if (kept.length > 0) scored = kept;
    }

    // --- 5. Time-decay re-ranking ---
    const decayed = scored.map((row) => {
      const distance = Math.abs(row.chapterIndex - chapterIndex);
      const decay = timeDecay(distance);
      const fb = feedbackById.get(row.id);
      const fbFactor = feedbackFactor(fb);
      const fbReason = fb && (fb.helpful > 0 || fb.irrelevant > 0)
        ? "\uff0c\u53cd\u9988\uff1a\u6709\u7528 " + fb.helpful + " / \u65e0\u5173 " + fb.irrelevant
        : "";
      return {
        id: row.id,
        source: row.source,
        text: row.text,
        reason: row.reason + "\uff0c\u8ddd\u79bb\uff1a" + distance + " \u7ae0\uff0c\u8870\u51cf\uff1a" + (decay * 100).toFixed(0) + "%" + fbReason,
        score: row.score * decay * row.importance * fbFactor,
        explanation: {
          chunkType: row.chunkType,
          similarity: row.score,
          chapterDistance: distance,
          timeDecay: decay,
          importance: row.importance,
          matchedKeywords: row.matchedKeywords,
          feedbackHelpful: fb?.helpful ?? 0,
          feedbackIrrelevant: fb?.irrelevant ?? 0,
          feedbackFactor: fbFactor,
          ...(row.lexicalScore !== undefined ? { lexicalScore: row.lexicalScore } : {}),
          retrievalChannels: row.channels,
        },
      };
    });

    const results = decayed
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    if (results.length === 0) {
      return { status: "empty", memories: [], explanation: retrievalExplanation };
    }

    await markRetrievedChunksUsed(results.map((row) => row.id));

    return {
      status: "success",
      memories: results.map((row) => ({
        id: row.id,
        source: row.source,
        text: row.text,
        reason: row.reason,
        score: row.score,
        explanation: row.explanation,
      })),
      explanation: retrievalExplanation,
    };
  } catch (err) {
    if (err instanceof JobDeferredError) throw err;
    const message = errorMessage(err);
    logError("retrieval.failed", {
      novel_id: novelId,
      chapter_index: chapterIndex,
      error: message,
    });
    return { status: "error", memories: [], errorMessage: message };
  }
}
