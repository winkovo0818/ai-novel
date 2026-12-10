"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { EmptyState } from "@/components/ui/StatusStates";
import type {
  MemoryFreshness,
  MemoryLibraryFilterType,
  MemoryLibraryPreview,
} from "@/lib/agent/contracts";
import { MEMORY_LIBRARY_FILTER_TYPES } from "@/lib/agent/memoryLibrary";

import { NovelSectionHeader } from "../_components/NovelSectionHeader";

interface MemoriesClientProps {
  novelId: string;
  title: string;
  data: MemoryLibraryPreview;
  breadcrumb: { label: string; href?: string }[];
}

const FILTER_LABELS: Record<MemoryLibraryFilterType, string> = {
  all: "全部",
  chapter_summary: "章节摘要",
  volume_summary: "卷摘要",
  novel_summary: "全书摘要",
  memory_chunk: "记忆片段",
  scene: "场景",
  dialogue: "对白",
  character_fact: "人物",
  world_rule: "规则",
  plot_thread: "线索",
  summary: "摘要片段",
};

export function MemoriesClient({ novelId, title, data }: MemoriesClientProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [type, setType] = useState<MemoryLibraryFilterType>(data.filters.type);
  const [chapterIndex, setChapterIndex] = useState<string>(String(data.filters.chapterIndex ?? ""));
  const totals = [
    { label: "章节摘要", value: data.chapterSummaries.length },
    { label: "卷摘要", value: data.volumeSummaries.length },
    { label: "记忆片段", value: data.memoryChunks.pagination.total },
    { label: "待刷新条目", value: data.freshness.staleSummaryCount + data.freshness.staleIndexCount },
  ];

  const updateUrl = (nextType = type, nextChapterIndex = chapterIndex) => {
    const params = new URLSearchParams();
    if (nextType !== "all") params.set("type", nextType);
    const parsed = Number(nextChapterIndex);
    if (Number.isInteger(parsed) && parsed > 0) params.set("chapter_index", String(parsed));
    const query = params.toString();
    startTransition(() => router.replace(`/novels/${novelId}/memories${query ? `?${query}` : ""}`));
  };

  return (
    <div>
      <NovelSectionHeader
        title="记忆库"
        description={`${title} · 摘要、分层梗概与长程检索片段`}
        actions={
          <Link href={`/editor/${novelId}`} className="btn-primary gap-2 px-6">
            进入写作
          </Link>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {totals.map((item) => (
            <div key={item.label} className="rounded-2xl border border-border-subtle bg-surface px-5 py-4 shadow-sm">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-text-muted">{item.label}</p>
              <p className="mt-1.5 text-3xl font-serif font-semibold text-heading tabular-nums">{item.value}</p>
            </div>
          ))}
        </section>

        <section className="mt-8 flex flex-wrap items-center gap-2 border-b border-border-subtle pb-4">
          {MEMORY_LIBRARY_FILTER_TYPES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setType(item);
                updateUrl(item);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                type === item
                  ? "bg-primary text-surface border-primary shadow-xs"
                  : "bg-surface text-text-secondary border-border-subtle hover:border-border-strong hover:text-heading"
              }`}
            >
              {FILTER_LABELS[item]}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={chapterIndex}
              onChange={(event) => setChapterIndex(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") updateUrl();
              }}
              placeholder="章号"
              className="w-24 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-heading outline-none focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15"
              aria-label="按章节筛选"
            />
            <button type="button" onClick={() => updateUrl()} className="btn-secondary px-4 py-1.5 text-xs">
              筛选
            </button>
          </div>
        </section>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px] items-start">
          <div className="space-y-8 min-w-0">
            {data.novelSummary && (
              <MemorySection title="全书摘要">
                <MemoryBlock title="全书梗概" meta={formatDate(data.novelSummary.updatedAt)}>
                  {data.novelSummary.summary}
                </MemoryBlock>
              </MemorySection>
            )}

            {data.volumeSummaries.length > 0 && (
              <MemorySection title="卷摘要">
                {data.volumeSummaries.map((summary) => (
                  <MemoryBlock
                    key={summary.id}
                    title={`第 ${summary.volumeIndex} 卷`}
                    meta={`覆盖章节 ${summary.coveredChapters.join(", ")} · ${formatDate(summary.updatedAt)}`}
                  >
                    {summary.summary}
                  </MemoryBlock>
                ))}
              </MemorySection>
            )}

            {data.chapterSummaries.length > 0 && (
              <MemorySection title="章节摘要">
                {data.chapterSummaries.map((summary) => (
                  <MemoryBlock
                    key={summary.id}
                    title={`第 ${summary.chapterIndex} 章 · ${summary.title}`}
                    meta={`${freshnessLabel(summary.freshness)} · ${formatDate(summary.updatedAt)}`}
                  >
                    {summary.summary}
                  </MemoryBlock>
                ))}
              </MemorySection>
            )}

            {data.memoryChunks.items.length > 0 && (
              <MemorySection title="记忆片段">
                {data.memoryChunks.items.map((chunk) => (
                  <MemoryBlock
                    key={chunk.id}
                    title={`${FILTER_LABELS[chunk.type as MemoryLibraryFilterType] ?? chunk.type}${chunk.chapterIndex ? ` · 第 ${chunk.chapterIndex} 章` : ""}`}
                    meta={[
                      chunk.chapterTitle ?? "未关联章节",
                      `重要性 ${chunk.importance.toFixed(2)}`,
                      chunk.lastUsedAt ? `最近命中 ${formatDate(chunk.lastUsedAt)}` : "未被命中",
                      chunk.sourceKind,
                      formatDate(chunk.updatedAt),
                    ].join(" · ")}
                  >
                    {chunk.text}
                  </MemoryBlock>
                ))}
                <div className="flex items-center justify-between text-xs text-text-muted pt-1">
                  <span>
                    第 {data.memoryChunks.pagination.page} / {data.memoryChunks.pagination.totalPages} 页
                  </span>
                  <span>共 {data.memoryChunks.pagination.total} 条片段</span>
                </div>
              </MemorySection>
            )}

            {!data.novelSummary && data.volumeSummaries.length === 0 && data.chapterSummaries.length === 0 && data.memoryChunks.items.length === 0 && (
              <EmptyState
                title="暂无记忆数据"
                description="保存章节后刷新摘要与索引，记忆库会展示可供 AI 检索调度的上下文片段。"
                action={<Link className="btn-primary" href={`/novels/${novelId}/chapters`}>查看章节状态</Link>}
              />
            )}
          </div>

          <aside className="space-y-4">
            <div className="rounded-[1.35rem] border border-border-subtle bg-surface p-6 shadow-sm">
              <h2 className="font-serif text-base font-semibold text-heading">记忆新鲜度</h2>
              <p className="mt-1 text-xs text-text-muted">校验各章摘要与向量索引是否同步</p>
              <div className="mt-4 space-y-3">
                {data.freshness.chapters.slice(0, 12).map((chapter) => (
                  <div key={chapter.chapterId} className="flex items-center justify-between gap-3 text-xs">
                    <span className="truncate font-medium text-text-secondary">第 {chapter.chapterIndex} 章</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <FreshnessPill label="摘要" value={chapter.summaryFreshness} />
                      <FreshnessPill label="索引" value={chapter.indexFreshness} />
                    </span>
                  </div>
                ))}
              </div>
              <Link href={`/novels/${novelId}/chapters?filter=needsRefresh`} className="mt-5 inline-flex text-xs font-semibold text-accent hover:underline">
                前往刷新待更新章节 →
              </Link>
            </div>
          </aside>
      </div>
    </div>
  );
}

function MemorySection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3.5 font-serif text-lg font-semibold text-heading">{title}</h2>
      <div className="space-y-3.5">{children}</div>
    </section>
  );
}

function MemoryBlock({ title, meta, children }: { title: string; meta: string; children: React.ReactNode }) {
  return (
    <article className="rounded-2xl border border-border-subtle bg-surface p-5 md:p-6 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-border-subtle/70">
        <h3 className="font-serif text-base font-semibold text-heading">{title}</h3>
        <span className="text-[11px] text-text-dim">{meta}</span>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-text-secondary">{children}</p>
    </article>
  );
}

function FreshnessPill({ label, value }: { label: string; value: MemoryFreshness }) {
  const styles: Record<MemoryFreshness, string> = {
    fresh: "border-[#bdd1b2] bg-[#ebf2e6] text-[#3d5f47]",
    stale: "border-[#d9b88c] bg-[#f8ecda] text-[#8e5614]",
    missing: "border-border-subtle bg-secondary text-text-muted",
  };
  return (
    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${styles[value]}`}>
      {label}·{freshnessLabel(value)}
    </span>
  );
}

function freshnessLabel(value: MemoryFreshness) {
  if (value === "fresh") return "同步";
  if (value === "stale") return "待刷新";
  return "缺失";
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
}
