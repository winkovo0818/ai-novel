import Link from "next/link";

import { NoBible } from "@/components/ui/NoBible";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format/datetime";
import {
  buildStoryTimeline,
  type StoryTimelineEvent,
  type StoryTimelineEventKind,
} from "@/lib/novels/timeline";
import { loadNovelBible } from "@/lib/loaders/novelBible";

import { NovelSectionHeader } from "../_components/NovelSectionHeader";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

const KIND_STYLES: Record<StoryTimelineEventKind, string> = {
  outline: "border-border-subtle bg-secondary/80 text-text-secondary",
  draft: "border-[#bdd1b2] bg-[#ebf2e6] text-[#3d5f47]",
  story: "border-[#b7cbe0] bg-[#e7eef6] text-[#2e4e72]",
  plot_thread: "border-[#d9b88c] bg-[#f8ecda] text-[#8e5614]",
  foreshadowing: "border-[#e2b8af] bg-[#f9e9e5] text-[#8d3c30]",
  relationship: "border-[#d7ccbc] bg-[#efe9df] text-[#5a534a]",
};

const STATUS_LABELS: Record<string, string> = {
  done: "已完成",
  draft: "草稿",
  open: "未解决",
  progressing: "推进中",
  resolved: "已回收",
  planted: "已埋设",
  reinforced: "已强化",
  revealed: "已揭示",
};

export default async function TimelinePage({ params }: PageProps) {
  const { id } = await params;
  const { novel, bible } = await loadNovelBible(id);

  if (!bible) {
    return <NoBible novelId={novel.id} title={novel.title} hint="查看故事时间线" />;
  }

  const drafts = await prisma.chapterDraft.findMany({
    where: { novel_id: id },
    orderBy: { chapter_index: "asc" },
    select: {
      chapter_index: true,
      title: true,
      content: true,
      status: true,
      updated_at: true,
    },
  });
  const timeline = buildStoryTimeline(bible, drafts);

  return (
    <div>
      <NovelSectionHeader
        title="故事时间线"
        description={`${novel.title} · 按章节脉络回看大纲、正文、关键事件、伏笔与人物关系演进`}
        actions={
          <Link href={`/editor/${novel.id}`} className="btn-primary gap-2 px-6">
            进入写作
          </Link>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <TimelineStat label="计划章节" value={timeline.summary.plannedChapters} />
          <TimelineStat label="已写章节" value={timeline.summary.draftedChapters} />
          <TimelineStat label="已记录事件" value={timeline.summary.storyEvents} />
          <TimelineStat label="活跃线索" value={timeline.summary.openThreads} />
          <TimelineStat label="未回收伏笔" value={timeline.summary.unresolvedForeshadowing} />
        </section>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px] items-start">
          <div className="relative space-y-5 md:pl-7 min-w-0">
            <div aria-hidden="true" className="hidden md:block absolute left-2.5 top-4 bottom-4 w-px bg-border-strong/70" />
            {timeline.chapters.map((chapter) => (
              <article
                key={chapter.chapterIndex}
                className="relative rounded-2xl border border-border-subtle bg-surface p-5 md:p-6 shadow-sm"
              >
                <span
                  aria-hidden="true"
                  className={`hidden md:block absolute -left-[22px] top-7 h-3 w-3 rounded-full border-2 border-background ${
                    chapter.wordCount > 0 ? "bg-accent-bright" : "bg-border-strong"
                  }`}
                />
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="text-[11px] font-semibold text-accent">
                      第 {String(chapter.chapterIndex).padStart(2, "0")} 章
                    </p>
                    <h2 className="mt-1 font-serif text-lg font-semibold text-heading">
                      {chapter.draftTitle ?? chapter.title}
                    </h2>
                    {chapter.outlineSummary ? (
                      <p className="mt-2 max-w-3xl text-sm leading-7 text-text-secondary">
                        {chapter.outlineSummary}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 text-[11px] font-semibold">
                    <span className="rounded-full border border-border-subtle bg-paper-soft px-2.5 py-0.5 text-text-muted tabular-nums">
                      {chapter.wordCount > 0 ? `${chapter.wordCount} 字` : "未起草"}
                    </span>
                    {chapter.draftStatus ? (
                      <span className="rounded-full border border-[#bdd1b2] bg-[#ebf2e6] px-2.5 py-0.5 text-[#3d5f47]">
                        {STATUS_LABELS[chapter.draftStatus] ?? chapter.draftStatus}
                      </span>
                    ) : null}
                    {chapter.updatedAt ? (
                      <span className="rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-text-dim">
                        {formatDate(chapter.updatedAt)}
                      </span>
                    ) : null}
                  </div>
                </div>

                {chapter.events.length > 0 && (
                  <div className="mt-5 grid gap-3">
                    {chapter.events.map((event) => (
                      <TimelineEventCard key={event.id} event={event} />
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>

          <aside className="space-y-5">
            <section className="rounded-[1.35rem] border border-border-subtle bg-surface p-6 shadow-sm">
              <h2 className="font-serif text-base font-semibold text-heading">未定位记录</h2>
              <p className="mt-1 text-xs leading-6 text-text-muted">
                这些线索或伏笔暂未绑定具体章号，后续采纳剧情状态更新时可自动补齐章节位置。
              </p>
              <div className="mt-4 space-y-3">
                {timeline.unplaced.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border-subtle bg-paper-soft px-3 py-4 text-center text-xs text-text-dim">
                    暂无未定位记录
                  </p>
                ) : (
                  timeline.unplaced.map((event) => (
                    <TimelineEventCard key={event.id} event={event} compact />
                  ))
                )}
              </div>
            </section>

            <section className="rounded-[1.35rem] border border-border-subtle bg-surface p-6 shadow-sm">
              <h2 className="font-serif text-base font-semibold text-heading">写作检查点</h2>
              <ul className="mt-3.5 space-y-2.5 text-xs leading-6 text-text-secondary">
                <li>每章完成后同步状态差异，确保时间线事件及时入库。</li>
                <li>伏笔埋设后留意回收节点，避免长篇后段遗忘悬念。</li>
                <li>人物关系变动尽量关联发生章节，方便回看转折铺垫。</li>
              </ul>
              <Link
                href={`/novels/${novel.id}/memories`}
                className="mt-5 inline-flex text-xs font-semibold text-accent hover:underline"
              >
                查看记忆库 →
              </Link>
            </section>
          </aside>
      </div>
    </div>
  );
}

function TimelineStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border-subtle bg-surface px-5 py-4 shadow-sm">
      <p className="text-[11px] font-semibold tracking-[0.12em] text-text-muted">{label}</p>
      <p className="mt-1.5 text-3xl font-serif font-semibold tabular-nums text-heading">{value}</p>
    </div>
  );
}

function TimelineEventCard({ event, compact = false }: { event: StoryTimelineEvent; compact?: boolean }) {
  const style = KIND_STYLES[event.kind];
  const status = event.status ? STATUS_LABELS[event.status] ?? event.status : undefined;
  return (
    <div className={`rounded-xl border border-border-subtle bg-paper-soft/75 ${compact ? "p-3" : "p-4"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${style}`}>
            {event.label}
          </span>
          <h3 className="mt-2 text-sm font-semibold leading-6 text-heading">{event.title}</h3>
        </div>
        {status ? (
          <span className="rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-[10px] font-semibold text-text-muted">
            {status}
          </span>
        ) : null}
      </div>
      {event.description ? (
        <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-text-secondary">
          {event.description}
        </p>
      ) : null}
    </div>
  );
}
