import Link from "next/link";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/db";
import { canAccessOwnerResource } from "@/lib/auth/ownership";
import { getRequiredUserId } from "@/lib/auth/session";
import { BibleDraftSchema, getAllChapters } from "@/lib/validation/schemas";
import { StatCard } from "@/components/ui/StatCard";
import { formatDate } from "@/lib/format/datetime";

import AutoGeneratePanel from "./_components/AutoGeneratePanel";
import { NovelSectionHeader } from "./_components/NovelSectionHeader";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

export default async function NovelDetailPage({ params }: PageProps) {
  const { id } = await params;

  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    notFound();
  }

  const novel = await prisma.novel.findUnique({
    where: { id },
    include: {
      bible: true,
      chapters: { orderBy: { updated_at: "desc" } },
    },
  });

  if (!novel || novel.deleted_at) notFound();
  if (!canAccessOwnerResource(novel.user_id, userId)) notFound();

  const bibleParse = novel.bible ? BibleDraftSchema.safeParse(novel.bible.content) : null;
  const bibleOk = bibleParse?.success === true;
  const outlineChapters = bibleOk ? getAllChapters(bibleParse.data) : [];
  const totalChapters = outlineChapters.length;
  const savedCount = novel.chapters.length;
  const doneCount = novel.chapters.filter((c) => c.status === "done").length;
  const lastEdited = novel.chapters[0];

  const profile = novel.profile as Record<string, unknown> | null;
  const genreMainMap: Record<string, string> = {
    web: "网文",
    literary: "严肃文学",
    script: "剧本",
    fanfic: "同人",
    shortstory: "短篇集",
  };
  const genreMain = genreMainMap[profile?.genre_main as string] ?? "通用文学";
  const genreSub = (profile?.genre_sub as string | undefined) ?? "";
  const description = typeof profile?.description === "string" ? profile.description : "";

  const editorHref = lastEdited
    ? `/editor/${novel.id}?chapter=${lastEdited.chapter_index}`
    : `/editor/${novel.id}`;

  return (
    <div>
      <NovelSectionHeader
        title={novel.title}
        description={`${genreMain}${genreSub ? ` · ${genreSub}` : ""} · 最后活跃 ${formatDate(lastEdited?.updated_at ?? novel.created_at)}`}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/novels/${novel.id}/ledger`}
              className="btn-secondary px-5 py-2 text-xs font-semibold"
            >
              创作手账
            </Link>
            <Link href={editorHref} className="btn-primary gap-2 px-6">
              <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              {lastEdited ? `继续写作 (第 ${lastEdited.chapter_index} 章)` : "开启首章创作"}
            </Link>
          </div>
        }
      />

      {description ? (
        <section className="rounded-[1.35rem] border border-border-subtle bg-surface p-6 md:p-7 shadow-sm">
          <h2 className="font-serif text-base font-semibold text-heading mb-2.5">作品简介</h2>
          <p className="text-sm md:text-base leading-8 text-text-secondary whitespace-pre-wrap">{description}</p>
        </section>
      ) : null}

      {/* Progress row */}
      <section className="mt-7 grid gap-6 md:grid-cols-3">
          <StatCard
            label="全书创作进度"
            value={`${savedCount} / ${totalChapters || "—"}`}
            subValue={`目前已完结 ${doneCount} 个正式章节`}
            icon={
              <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            }
          />
          <StatCard
            label="叙事圣经状态"
            value={bibleOk ? "已合成" : "未合成"}
            subValue={bibleOk ? `已规划 ${outlineChapters.length} 章完整大纲` : "尚未执行灵感合成协议"}
            icon={
              <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            }
          />
          <StatCard
            label="最近编辑记录"
            value={lastEdited ? `第 ${lastEdited.chapter_index} 章` : "无记录"}
            subValue={lastEdited ? formatDate(lastEdited.updated_at) : "建议尽快开始首章创作"}
            icon={
              <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            }
          />
        </section>

        {/* Auto-Pilot Panel */}
        <AutoGeneratePanel novelId={novel.id} />

        {/* Management Grid */}
        <section className="mt-12">
          <h2 className="font-serif text-xl font-semibold text-heading mb-5">作品档案与工具</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <NavCard
              href={`/novels/${novel.id}/characters`}
              title="角色图谱"
              description={bibleOk ? `${bibleParse.data.characters.length} 位核心角色档案` : "需先合成 Bible"}
              icon="characters"
            />
            <NavCard
              href={`/novels/${novel.id}/relationships`}
              title="角色关系图"
              description={bibleOk ? "角色关系脉络与边辑" : "需先合成 Bible"}
              icon="relationships"
            />
            <NavCard
              href={`/novels/${novel.id}/world`}
              title="世界观规则"
              description={bibleOk ? `${bibleParse.data.world.rules.length} 条物理与社会法则` : "需先合成 Bible"}
              icon="world"
            />
            <NavCard
              href={`/novels/${novel.id}/outline`}
              title="叙事大纲"
              description={bibleOk ? `共规划 ${outlineChapters.length} 个节拍点` : "需先合成 Bible"}
              icon="outline"
            />
            <NavCard
              href={`/novels/${novel.id}/memories`}
              title="记忆库"
              description="摘要 · 分层梗概 · 长程记忆片段"
              icon="memory"
            />
            <NavCard
              href={`/novels/${novel.id}/timeline`}
              title="故事时间线"
              description="事件 · 伏笔 · 人物关系演进"
              icon="timeline"
            />
            <NavCard
              href={`/novels/${novel.id}/chapters`}
              title="版本管理"
              description={`已同步 ${savedCount} 个云端章节`}
              icon="chapters"
            />
            <NavCard
              href={`/novels/${novel.id}/quality`}
              title="写作质量"
              description="7 维评分趋势与风险标记"
              icon="memory"
            />
            <NavCard
              href={`/novels/${novel.id}/export`}
              title="导出中心"
              description="Markdown · TXT · DOCX · EPUB · 完整备份"
              icon="export"
            />
          </div>
        </section>

        {/* Prominent Editorial Action */}
        <section className="mt-12">
          <Link
            href={editorHref}
            aria-label={lastEdited ? `进入编辑器继续写作 ${lastEdited.title}` : "开启首章写作"}
            className="rounded-[1.5rem] bg-slate-band text-[#fffdf8] border border-accent-bright/30 flex items-center justify-between gap-8 group hover:shadow-premium transition-[box-shadow,transform] duration-300 p-8 md:p-11"
          >
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-[0.14em] text-[#e6c496] mb-2">
                继续创作
              </p>
              <h3 className="text-2xl md:text-3xl font-serif font-semibold group-hover:translate-x-1 transition-transform duration-300 leading-tight">
                {lastEdited ? `继续创作：${lastEdited.title}` : "立即开启第一章"}
              </h3>
              <p className="text-sm md:text-base text-[#d5cec2] mt-3 leading-relaxed max-w-xl">
                {lastEdited
                  ? `上次您停留在第 ${lastEdited.chapter_index} 章。叙事引擎已深度同步全书设定集，可随时进入精修正文。`
                  : "万事开头难，从第一行文字开始铺开这个自洽的叙事世界。"}
              </p>
            </div>
            <div className="h-14 w-14 md:h-16 md:w-16 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0 group-hover:bg-accent-bright group-hover:border-accent-bright transition duration-300">
              <svg aria-hidden="true" className="w-7 h-7 text-[#fffdf8]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </div>
          </Link>
        </section>

        {/* History / Extra */}
        <div className="mt-10 grid gap-8 lg:grid-cols-2">
          <section>
            <h2 className="font-serif text-lg font-semibold text-heading mb-4">最近编辑的章节</h2>
            {novel.chapters.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border-subtle bg-surface/60 py-10 text-center">
                <p className="text-sm text-text-dim">暂无章节创作记录</p>
              </div>
            ) : (
              <div className="rounded-[1.35rem] border border-border-subtle bg-surface overflow-hidden divide-y divide-border-subtle shadow-sm">
                {novel.chapters.slice(0, 5).map((chapter) => (
                  <Link
                    key={chapter.id}
                    href={`/editor/${novel.id}?chapter=${chapter.chapter_index}`}
                    className="flex items-center gap-4 px-5 py-4 hover:bg-paper-soft transition-colors group"
                  >
                    <span className="text-xs font-semibold text-text-dim w-16 shrink-0 tabular-nums">
                      第 {String(chapter.chapter_index).padStart(2, "0")} 章
                    </span>
                    <span className="flex-1 text-sm font-semibold text-heading group-hover:text-accent transition-colors truncate">
                      {chapter.title}
                    </span>
                    <span
                      className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold border ${
                        chapter.status === "done"
                          ? "bg-[#ebf2e6] text-[#3d5f47] border-[#bdd1b2]"
                          : "bg-secondary text-text-dim border-border-subtle"
                      }`}
                    >
                      {chapter.status === "done" ? "已完结" : "草稿"}
                    </span>
                    <svg aria-hidden="true" className="w-4 h-4 text-text-dim opacity-40 group-hover:opacity-100 group-hover:text-accent transition-all" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="font-serif text-lg font-semibold text-heading mb-4">AI 调用日志</h2>
            <Link
              href={`/novels/${novel.id}/history`}
              className="rounded-[1.35rem] border border-border-subtle bg-surface p-6 hover:border-accent-bright/45 hover:shadow-md transition flex items-center justify-between shadow-sm group"
            >
              <div className="flex items-center gap-4">
                <div className="h-11 w-11 rounded-xl bg-paper-soft border border-border-subtle flex items-center justify-center text-accent group-hover:bg-accent group-hover:text-[#fffdf8] transition">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-serif text-base font-semibold text-heading">查看完整调用日志</h3>
                  <p className="text-xs text-text-muted mt-0.5">追踪各 Agent 的耗时、Token 与成本明细</p>
                </div>
              </div>
              <svg aria-hidden="true" className="w-5 h-5 text-text-dim group-hover:text-accent group-hover:translate-x-0.5 transition-all" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </Link>
          </section>
      </div>
    </div>
  );
}

function NavCard({
  href,
  title,
  description,
  icon,
}: {
  href: string;
  title: string;
  description: string;
  icon: "characters" | "world" | "outline" | "chapters" | "export" | "relationships" | "memory" | "timeline";
}) {
  const iconPaths: Record<typeof icon, string> = {
    characters:
      "M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z",
    world:
      "M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
    outline:
      "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2",
    memory:
      "M4 6c0-1.657 3.582-3 8-3s8 1.343 8 3-3.582 3-8 3-8-1.343-8-3zm0 0v6c0 1.657 3.582 3 8 3s8-1.343 8-3V6m-16 6v6c0 1.657 3.582 3 8 3s8-1.343 8-3v-6",
    timeline:
      "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
    chapters:
      "M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4",
    export:
      "M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
    relationships:
      "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
  };

  return (
    <Link
      href={href}
      className="group rounded-[1.35rem] border border-border-subtle bg-surface p-6 shadow-sm transition hover:shadow-md hover:border-accent-bright/45 hover:-translate-y-0.5"
    >
      <div className="h-10 w-10 rounded-xl flex items-center justify-center mb-4 bg-paper-soft border border-border-subtle text-accent group-hover:bg-accent group-hover:text-[#fffdf8] transition">
        <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={iconPaths[icon]} />
        </svg>
      </div>
      <h3 className="font-serif text-base font-semibold text-heading mb-1">{title}</h3>
      <p className="text-xs text-text-muted leading-snug">{description}</p>
    </Link>
  );
}
