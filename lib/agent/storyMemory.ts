import { createHash } from "node:crypto";
import type { Prisma, StoryMemoryRecord } from "@prisma/client";
import { prisma } from "@/lib/db";
import { BibleDraftSchema, StoryStateV1Schema, getVolumes, type BibleDraft, type StoryStateV1 } from "@/lib/validation/schemas";

export const MEMORY_CATEGORIES = ["characters", "locations", "items", "timeline", "relationships", "plot_threads", "foreshadowing", "active_constraints"] as const;
export type MemoryCategory = typeof MEMORY_CATEGORIES[number];
export interface EntityVocabulary {
  characterNames: string[];
  otherEntities: string[];
}
type Entry = { category: MemoryCategory; memory_key: string; value: Prisma.InputJsonObject; content_hash: string; entity_refs: string[] };
export function memoryHash(value: unknown) { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
export function memoryKey(category: MemoryCategory, value: Record<string, unknown>) {
  const identity = category === "timeline" ? [value.chapter_index, value.event]
    : category === "relationships" ? [value.from, value.to]
    : value.name ?? value.title ?? value.clue ?? value.fact;
  return memoryHash(typeof identity === "string" ? identity.normalize("NFKC").trim() : identity);
}

function normalizeEntityName(value: unknown): string {
  return typeof value === "string" ? value.normalize("NFKC").trim() : "";
}

export function extractEntityVocabulary(bible: BibleDraft): EntityVocabulary {
  const characterNames = [...new Set([
    ...bible.characters.map((c) => normalizeEntityName(c.name)),
    ...(bible.story_state?.characters ?? []).map((c) => normalizeEntityName(c.name)),
  ].filter(Boolean))];
  const otherEntities = [...new Set([
    ...bible.world.factions.map((f) => normalizeEntityName(f.name)),
    ...bible.world.geography.map((g) => normalizeEntityName(g)),
    ...(bible.story_state?.locations ?? []).map((l) => normalizeEntityName(l.name)),
    ...(bible.story_state?.items ?? []).map((i) => normalizeEntityName(i.name)),
  ].filter((name) => name.length >= 2))];
  return { characterNames, otherEntities };
}

const ENTITY_REF_FIELDS = [
  "fact",
  "event",
  "impact",
  "clue",
  "title",
  "notes",
  "current_location",
  "current_goal",
  "summary",
  "status",
  "name",
  "from",
  "to",
] as const;

export function extractEntityRefs(
  category: MemoryCategory,
  value: Record<string, unknown>,
  vocab?: EntityVocabulary,
): string[] {
  const refs = new Set<string>();
  if (category === "characters" || category === "locations" || category === "items") {
    const name = normalizeEntityName(value.name);
    if (name) refs.add(name);
  } else if (category === "relationships") {
    const from = normalizeEntityName(value.from);
    const to = normalizeEntityName(value.to);
    if (from) refs.add(from);
    if (to) refs.add(to);
  }

  const searchable = ENTITY_REF_FIELDS
    .map((field) => normalizeEntityName(value[field]))
    .filter(Boolean)
    .join(" ");

  if (searchable) {
    for (const name of vocab?.characterNames ?? []) {
      const normalized = normalizeEntityName(name);
      if (!normalized) continue;
      if ((normalized.length >= 2 || category === "active_constraints") && searchable.includes(normalized)) {
        refs.add(normalized);
      }
    }
    for (const entity of vocab?.otherEntities ?? []) {
      const normalized = normalizeEntityName(entity);
      if (normalized.length >= 2 && searchable.includes(normalized)) {
        refs.add(normalized);
      }
    }
  }

  return [...refs].sort().slice(0, 24);
}

export function memoryEntries(state?: StoryStateV1, vocab?: EntityVocabulary): Entry[] {
  const entries: Entry[] = [];
  for (const category of MEMORY_CATEGORIES) for (const value of state?.[category] ?? []) {
    const clean = JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
    entries.push({
      category,
      memory_key: memoryKey(category, clean),
      value: clean,
      content_hash: memoryHash(clean),
      entity_refs: extractEntityRefs(category, clean, vocab),
    });
  }
  return entries;
}
export async function latestDoneChapter(novelId: string, db: Prisma.TransactionClient = prisma) {
  const last = await db.chapterDraft.findFirst({ where: { novel_id: novelId, status: "done", content: { not: "" } }, orderBy: { chapter_index: "desc" }, select: { chapter_index: true } });
  return last?.chapter_index ?? 0;
}

export interface MemorySource {
  kind: "baseline" | "bible_edit" | "generated_chapter" | "outline_planner";
  chapterIndex: number;
  chapterId?: string;
  chapterVersion?: number;
}

/** Caller holds the Bible row lock. Records, checkpoint, and Bible must commit together. */
export async function syncStoryMemory(tx: Prisma.TransactionClient, novelId: string, bible: BibleDraft, bibleUpdatedAt: Date, source: MemorySource) {
  const checkpoint = await tx.storyMemoryCheckpoint.findUnique({ where: { novel_id: novelId } });
  const snapshotHash = memoryHash(bible);
  if (checkpoint?.bible_updated_at.getTime() === bibleUpdatedAt.getTime() && checkpoint.snapshot_hash === snapshotHash) return false;
  const revision = (checkpoint?.revision ?? 0) + 1;
  if (source.kind === "generated_chapter" && source.chapterIndex < (checkpoint?.latest_chapter ?? 0)) throw new Error("现有记忆包含后续章节，请先校准历史改写后的剧情状态");
  const index = Math.max(source.chapterIndex, checkpoint?.latest_chapter ?? 0);
  // 2026-10 第三轮跑批实测：state-diff 偶尔对同一实体产出两条更新，story_state
  // 数组出现同名条目，createMany 以相同 (novel_id, category, memory_key, revision)
  // 撞唯一约束、整章事务回滚。按 key 去重（保留最后一条，即最新状态）。
  const vocab = extractEntityVocabulary(bible);
  const entries = [...new Map(memoryEntries(bible.story_state, vocab).map(e => [`${e.category}:${e.memory_key}`, e])).values()];
  const automatic = source.kind === "generated_chapter" || source.kind === "outline_planner";
  const existing = await tx.storyMemoryRecord.findMany({ where: { novel_id: novelId, valid_to_chapter: null,
    ...(automatic ? { OR: entries.map(e => ({ category: e.category, memory_key: e.memory_key })) } : {}) } });
  const byKey = new Map(existing.map(r => [`${r.category}:${r.memory_key}`, r]));
  const changed = entries.filter(e => {
    const old = byKey.get(`${e.category}:${e.memory_key}`);
    return !old || old.content_hash !== e.content_hash || (!automatic && old.source_chapter_id != null);
  });
  const keys = new Set(entries.map(e => `${e.category}:${e.memory_key}`));
  const close = existing.filter(r => changed.some(e => e.category === r.category && e.memory_key === r.memory_key)
    || (!automatic && r.category !== "timeline" && !keys.has(`${r.category}:${r.memory_key}`)));
  if (close.length) await tx.storyMemoryRecord.updateMany({ where: { id: { in: close.map(r => r.id) }, valid_to_chapter: null }, data: { valid_to_chapter: index } });
  if (changed.length) await tx.storyMemoryRecord.createMany({ data: changed.map(e => ({ ...e, novel_id: novelId, revision,
    valid_from_chapter: index, source_kind: source.kind, source_chapter_id: source.chapterId ?? null,
    source_chapter_version: source.chapterVersion ?? null, source_bible_updated_at: bibleUpdatedAt })) });

  const outline = getVolumes(bible).flatMap((v, volume_index) => v.chapters.map(c => ({ chapter_index: c.index, volume_index, title: c.title, summary: c.summary })));
  const outlineHash = memoryHash(outline);
  if (checkpoint?.outline_hash !== outlineHash) {
    const stored = await tx.novelOutlineChapter.findMany({ where: { novel_id: novelId }, select: { chapter_index: true, content_hash: true } });
    const hashes = new Map(stored.map(c => [c.chapter_index, c.content_hash]));
    for (const chapter of outline) {
      const hash = memoryHash(chapter);
      if (hashes.get(chapter.chapter_index) === hash) continue;
      await tx.novelOutlineChapter.upsert({ where: { novel_id_chapter_index: { novel_id: novelId, chapter_index: chapter.chapter_index } },
        create: { ...chapter, novel_id: novelId, content_hash: hash, source_kind: source.kind },
        update: { ...chapter, content_hash: hash, source_kind: source.kind } });
    }
    await tx.novelOutlineChapter.deleteMany({ where: { novel_id: novelId, chapter_index: { notIn: outline.map(c => c.chapter_index) } } });
  }
  await tx.storyMemoryCheckpoint.upsert({ where: { novel_id: novelId },
    create: { novel_id: novelId, bible_updated_at: bibleUpdatedAt, baseline_chapter: index, latest_chapter: index, revision, snapshot_hash: snapshotHash, outline_hash: outlineHash },
    update: { bible_updated_at: bibleUpdatedAt, latest_chapter: index, revision, snapshot_hash: snapshotHash, outline_hash: outlineHash } });
  return true;
}

/** A conditional no-op update locks the exact Bible snapshot without changing its timestamp. */
export async function ensureStoryMemory(novelId: string, bible: BibleDraft, bibleUpdatedAt: Date) {
  const snapshotHash = memoryHash(bible);
  const cached = await prisma.storyMemoryCheckpoint.findUnique({ where: { novel_id: novelId } });
  if (cached?.bible_updated_at.getTime() === bibleUpdatedAt.getTime() && cached.snapshot_hash === snapshotHash) return;
  await prisma.$transaction(async tx => {
    const locked = await tx.bibleDraft.updateMany({ where: { novel_id: novelId, updated_at: bibleUpdatedAt }, data: { updated_at: bibleUpdatedAt } });
    if (!locked.count) throw new Error("作品设定已改变，请重新读取");
    const latest = await tx.bibleDraft.findUniqueOrThrow({ where: { novel_id: novelId } });
    if (memoryHash(BibleDraftSchema.parse(latest.content)) !== snapshotHash) throw new Error("作品设定内容已改变，请重新读取");
    const checkpoint = await tx.storyMemoryCheckpoint.findUnique({ where: { novel_id: novelId } });
    const chapter = await latestDoneChapter(novelId, tx);
    await syncStoryMemory(tx, novelId, bible, bibleUpdatedAt, { kind: checkpoint ? "bible_edit" : "baseline", chapterIndex: chapter });
  }, { timeout: 30_000 });
}

export interface MemoryTarget { kind: "plot_threads" | "foreshadowing"; title: string }
export async function readStoryMemory(novelId: string, atChapter: number, targets: readonly MemoryTarget[] = [], characterNames: readonly string[] = []) {
  const checkpoint = await prisma.storyMemoryCheckpoint.findUniqueOrThrow({ where: { novel_id: novelId } });
  const temporal: Prisma.StoryMemoryRecordWhereInput = { novel_id: novelId, valid_from_chapter: { lte: atChapter }, OR: [{ valid_to_chapter: null }, { valid_to_chapter: { gt: atChapter } }] };
  const castNames = [...new Set(characterNames.map((name) => normalizeEntityName(name)).filter(Boolean))].slice(0, 8);
  const mandatory = targets.map(t => ({ category: t.kind, memory_key: memoryKey(t.kind, t.kind === "plot_threads" ? { title: t.title } : { clue: t.title }) }));

  // Consolidate the 8 per-category temporal scans into a single window-function query,
  // while keeping indexed cast/constraint recall and target queries separate so constraints
  // never crowd out mandatory targets.
  const [windowRows, castRows, requiredRows] = await Promise.all([
    prisma.$queryRaw<StoryMemoryRecord[]>`
      WITH ranked AS (
        SELECT
          id, novel_id, category, memory_key, value, content_hash, revision,
          valid_from_chapter, valid_to_chapter, source_kind,
          source_chapter_id, source_chapter_version, source_bible_updated_at,
          entity_refs, created_at,
          ROW_NUMBER() OVER (
            PARTITION BY category
            ORDER BY valid_from_chapter DESC, created_at DESC, id ASC
          ) AS rn
        FROM "StoryMemoryRecord"
        WHERE novel_id = ${novelId}
          AND valid_from_chapter <= ${atChapter}
          AND (valid_to_chapter IS NULL OR valid_to_chapter > ${atChapter})
          AND (
            category NOT IN ('plot_threads', 'foreshadowing')
            OR COALESCE(value->>'status', '') <> 'resolved'
          )
      )
      SELECT
        id, novel_id, category, memory_key, value, content_hash, revision,
        valid_from_chapter, valid_to_chapter, source_kind,
        source_chapter_id, source_chapter_version, source_bible_updated_at,
        entity_refs, created_at
      FROM ranked
      WHERE rn <= CASE WHEN category = 'active_constraints' THEN 40 ELSE 20 END
      ORDER BY category ASC, rn ASC
    `,
    castNames.length
      ? prisma.storyMemoryRecord.findMany({
          where: {
            AND: [
              temporal,
              {
                OR: [
                  { category: "characters", memory_key: { in: castNames.map((name) => memoryKey("characters", { name })) } },
                  { category: "active_constraints", entity_refs: { hasSome: castNames } },
                  ...castNames.map((name) => ({
                    category: "active_constraints",
                    entity_refs: { isEmpty: true },
                    value: { path: ["fact"], string_contains: name },
                  })),
                ],
              },
            ],
          },
          orderBy: [{ valid_from_chapter: "desc" }, { id: "asc" }],
          take: 80,
        })
      : Promise.resolve<StoryMemoryRecord[]>([]),
    mandatory.length
      ? prisma.storyMemoryRecord.findMany({
          where: { AND: [temporal, { OR: mandatory }] },
          take: 20,
        })
      : Promise.resolve<StoryMemoryRecord[]>([]),
  ]);

  const records = [...new Map([...windowRows, ...castRows, ...requiredRows].map(r => [r.id, r])).values()];
  const sourceIds = [...new Set(records.flatMap(r => r.source_chapter_id ? [r.source_chapter_id] : []))];
  const sources = sourceIds.length ? await prisma.chapterDraft.findMany({ where: { novel_id: novelId, id: { in: sourceIds } }, select: { id: true, version: true, status: true } }) : [];
  const versions = new Map(sources.map(c => [c.id, c]));
  const stale = records.filter(r => r.source_chapter_id && (versions.get(r.source_chapter_id)?.version !== r.source_chapter_version || versions.get(r.source_chapter_id)?.status !== "done"));
  const invalid = new Set(stale.map(r => r.id));
  const valid = records.filter(r => {
    if (invalid.has(r.id)) return false;
    const value = r.value as Record<string, unknown>;
    const established = value.chapter_index ?? value.established_in ?? value.introduced_in;
    return typeof established !== "number" || established <= atChapter;
  });
  const state: Record<string, unknown[]> = {};
  for (const record of valid) {
    const value = record.value as Record<string, unknown>;
    (state[record.category] ??= []).push(value);
  }
  if (state.timeline) state.timeline.sort((a, b) => (a as {chapter_index: number}).chapter_index - (b as {chapter_index: number}).chapter_index);
  return { state: StoryStateV1Schema.parse(state), records: valid, stale_records: stale.length,
    baseline_chapter: checkpoint.baseline_chapter, latest_chapter: checkpoint.latest_chapter, historical_available: atChapter >= checkpoint.baseline_chapter };
}

export async function loadStoryMemory(novelId: string, row: { content: Prisma.JsonValue; updated_at: Date }, atChapter: number, targets: readonly MemoryTarget[] = []) {
  const bible = BibleDraftSchema.parse(row.content);
  await ensureStoryMemory(novelId, bible, row.updated_at);
  return readStoryMemory(novelId, atChapter, targets, bible.characters.map(c => c.name));
}

export const BIBLE_SNAPSHOT_CAPS = {
  resolvedWindowChapters: 10,
  maxResolvedPlotThreads: 15,
  maxResolvedForeshadowing: 15,
  maxLocations: 40,
  maxItems: 40,
  maxRelationships: 40,
  maxMinorCharacters: 40,
  maxTimeline: 20,
} as const;

function compactResolvedEntries<T extends { status: string; resolved_in?: number }>(
  items: readonly T[] | undefined,
  atChapter: number,
  maxResolved: number,
): T[] | undefined {
  if (!items) return undefined;
  const resolved = items.filter((item) => item.status === "resolved");
  if (resolved.length <= maxResolved && resolved.every((item) => item.resolved_in == null || atChapter - item.resolved_in <= BIBLE_SNAPSHOT_CAPS.resolvedWindowChapters)) {
    return [...items];
  }
  const withinWindow = resolved.filter(
    (item) => item.resolved_in == null || atChapter - item.resolved_in <= BIBLE_SNAPSHOT_CAPS.resolvedWindowChapters,
  );
  const justResolved = withinWindow.filter((item) => item.resolved_in === atChapter);
  const olderInWindow = withinWindow.filter((item) => item.resolved_in !== atChapter);
  const remainingQuota = Math.max(0, maxResolved - justResolved.length);
  const keptSet = new Set<T>([...olderInWindow.slice(-remainingQuota), ...justResolved]);
  return items.filter((item) => item.status !== "resolved" || keptSet.has(item));
}

function compactCharacters(
  characters: StoryStateV1["characters"],
  coreNames: Set<string>,
): StoryStateV1["characters"] {
  if (!characters) return undefined;
  const minor = characters.filter((c) => !coreNames.has(normalizeEntityName(c.name)));
  if (minor.length <= BIBLE_SNAPSHOT_CAPS.maxMinorCharacters) return [...characters];
  const keptMinor = new Set(minor.slice(-BIBLE_SNAPSHOT_CAPS.maxMinorCharacters));
  return characters.filter((c) => coreNames.has(normalizeEntityName(c.name)) || keptMinor.has(c));
}

/**
 * Slim down the `BibleDraft.content.story_state` compatibility snapshot while
 * preserving recent/active facts and current-chapter resolution transitions.
 * Older and resolved facts remain durably archived in `StoryMemoryRecord`.
 */
export function compactBibleCompatibilitySnapshot(bible: BibleDraft, atChapter: number): BibleDraft {
  const state = bible.story_state;
  if (!state) return bible;

  const coreNames = new Set(bible.characters.map((c) => normalizeEntityName(c.name)).filter(Boolean));
  const nextCharacters = compactCharacters(state.characters, coreNames);
  const nextLocations = state.locations && state.locations.length > BIBLE_SNAPSHOT_CAPS.maxLocations
    ? state.locations.slice(-BIBLE_SNAPSHOT_CAPS.maxLocations)
    : state.locations;
  const nextItems = state.items && state.items.length > BIBLE_SNAPSHOT_CAPS.maxItems
    ? state.items.slice(-BIBLE_SNAPSHOT_CAPS.maxItems)
    : state.items;
  const nextRelationships = state.relationships && state.relationships.length > BIBLE_SNAPSHOT_CAPS.maxRelationships
    ? state.relationships.slice(-BIBLE_SNAPSHOT_CAPS.maxRelationships)
    : state.relationships;
  const nextTimeline = state.timeline && state.timeline.length > BIBLE_SNAPSHOT_CAPS.maxTimeline
    ? state.timeline.slice(-BIBLE_SNAPSHOT_CAPS.maxTimeline)
    : state.timeline;
  const nextPlotThreads = compactResolvedEntries(
    state.plot_threads,
    atChapter,
    BIBLE_SNAPSHOT_CAPS.maxResolvedPlotThreads,
  );
  const nextForeshadowing = compactResolvedEntries(
    state.foreshadowing,
    atChapter,
    BIBLE_SNAPSHOT_CAPS.maxResolvedForeshadowing,
  );

  const changed =
    (nextCharacters?.length ?? 0) !== (state.characters?.length ?? 0)
    || (nextLocations?.length ?? 0) !== (state.locations?.length ?? 0)
    || (nextItems?.length ?? 0) !== (state.items?.length ?? 0)
    || (nextRelationships?.length ?? 0) !== (state.relationships?.length ?? 0)
    || (nextTimeline?.length ?? 0) !== (state.timeline?.length ?? 0)
    || (nextPlotThreads?.length ?? 0) !== (state.plot_threads?.length ?? 0)
    || (nextForeshadowing?.length ?? 0) !== (state.foreshadowing?.length ?? 0);

  if (!changed) return bible;

  const compactedState: Record<string, unknown[]> = {};
  if (nextCharacters?.length) compactedState.characters = nextCharacters;
  if (nextLocations?.length) compactedState.locations = nextLocations;
  if (nextItems?.length) compactedState.items = nextItems;
  if (nextTimeline?.length) compactedState.timeline = nextTimeline;
  if (nextRelationships?.length) compactedState.relationships = nextRelationships;
  if (nextPlotThreads?.length) compactedState.plot_threads = nextPlotThreads;
  if (nextForeshadowing?.length) compactedState.foreshadowing = nextForeshadowing;
  if (state.active_constraints?.length) compactedState.active_constraints = [...state.active_constraints];

  return {
    ...bible,
    story_state: Object.keys(compactedState).length > 0 ? StoryStateV1Schema.parse(compactedState) : undefined,
  };
}

/** Restore recalled old facts to the compatibility snapshot before applying a new diff. */
export function mergeRecalledState(bible: BibleDraft, recalled: StoryStateV1): BibleDraft {
  const state: Record<string, unknown[]> = {};
  for (const category of MEMORY_CATEGORIES) {
    const all = [...(bible.story_state?.[category] ?? []), ...(recalled[category] ?? [])];
    if (all.length) state[category] = [...new Map(all.map(v => [memoryKey(category, v), v])).values()];
  }
  return { ...bible, story_state: StoryStateV1Schema.parse(state) };
}

export async function readRecentStoryProgress(novelId: string, atChapter: number) {
  const chapters = await prisma.chapterDraft.findMany({ where: { novel_id: novelId, status: "done", chapter_index: { lte: atChapter } },
    orderBy: { chapter_index: "desc" }, take: 3, select: { chapter_index: true, title: true, content: true } });
  return chapters.reverse().map(c => ({ chapter_index: c.chapter_index, title: c.title,
    excerpt: c.content.length <= 1800 ? c.content : `${c.content.slice(0, 600)}…${c.content.slice(-1200)}` }));
}
