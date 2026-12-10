import Link from "next/link";
import { prisma } from "@/lib/db";
import { computeQualityTrend } from "@/lib/evals/qualityTrend";
import { EmptyState } from "@/components/ui/StatusStates";
import { BibleDraftSchema, getAllChapters } from "@/lib/validation/schemas";

import { NovelSectionHeader } from "../_components/NovelSectionHeader";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

const DIM_LABELS: Record<string, string> = {
  continuity: "连贯性",
  logic: "因果逻辑",
  character_consistency: "角色一致",
  plot_progress: "情节推进",
  world_rules: "世界观",
  ai_voice: "去 AI 腔",
  prose_readability: "文笔可读性",
};

const DIM_ORDER = [
  "plot_progress",
  "continuity",
  "logic",
  "ai_voice",
  "world_rules",
  "character_consistency",
  "prose_readability",
];

function scoreFillHex(pct: number): string {
  if (pct >= 85) return "#597a45";
  if (pct >= 70) return "#b87422";
  return "#b65d4c";
}

function scoreProgressVariant(pct: number): string {
  if (pct >= 85) return "ledger-progress--done";
  if (pct >= 70) return "ledger-progress--warn";
  return "ledger-progress--risk";
}

function trendIcon(trend: string): string {
  if (trend === "improving") return "↑ 稳步提升";
  if (trend === "declining") return "↓ 略有回落";
  return "→ 保持平稳";
}

function trendColor(trend: string): string {
  if (trend === "improving") return "text-[#3d5f47]";
  if (trend === "declining") return "text-[#8d3c30]";
  return "text-text-secondary";
}

export default async function QualityPage({ params }: Props) {
  const { id } = await params;

  const novel = await prisma.novel.findUnique({
    where: { id },
    include: { bible: true, chapters: { where: { status: "done" }, orderBy: { chapter_index: "asc" } } },
  });

  if (!novel) {
    return (
      <div className="py-10">
        <EmptyState title="作品未找到" description="该作品可能已被删除。" />
      </div>
    );
  }

  const bibleOk = BibleDraftSchema.safeParse(novel.bible?.content);
  const totalChapters = bibleOk.success ? getAllChapters(bibleOk.data).length : 0;
  const trend = await computeQualityTrend(id);

  // Chart geometry constants (rendered cleanly via SVG attributes, zero inline style={})
  const chartPadLeft = 36;
  const chartPadRight = 18;
  const chartTop = 18;
  const chartPlotHeight = 148;
  const chartHeight = 200;
  const windowCount = trend && !trend.coldStart ? trend.windows.length : 0;
  const barSlot = windowCount > 0 ? Math.max(30, Math.min(54, Math.floor(680 / windowCount))) : 40;
  const chartWidth = Math.max(560, chartPadLeft + chartPadRight + windowCount * barSlot);
  const barWidth = Math.max(16, Math.min(30, barSlot - 10));

  return (
    <div>
      <NovelSectionHeader
        title="写作质量趋势"
        description={`${novel.title} · 已规划 ${totalChapters} 章 · ${novel.chapters.length} 章已完结`}
        actions={
          <Link href={`/novels/${id}/ledger`} className="btn-secondary gap-2 px-5">
            打开创作手账
          </Link>
        }
      />

      {!trend || trend.coldStart ? (
        <div className="rounded-[1.35rem] border border-border-subtle bg-surface p-8 shadow-sm">
            <EmptyState
              title={trend?.message ?? "暂无可分析的质量数据"}
              description="至少 3 个已完结章节才能生成滑窗评分趋势与维度诊断。"
              icon={
                <div className="w-16 h-16 rounded-2xl bg-secondary flex items-center justify-center">
                  <svg aria-hidden="true" className="w-8 h-8 text-text-dim" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                </div>
              }
            />
          </div>
        ) : (
          <>
            {/* Summary strip */}
            <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-text-muted">综合平均分</p>
                <p className="mt-2 text-3xl font-serif font-semibold text-heading tabular-nums">
                  {trend.summary.overallAvg}%
                </p>
                <p className="text-xs text-text-dim mt-1.5">基于 {trend.totalWindows} 个评估滑窗</p>
              </div>
              <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-text-muted">整体走势</p>
                <p className={`mt-2 text-2xl font-serif font-semibold ${trendColor(trend.summary.trend)}`}>
                  {trendIcon(trend.summary.trend)}
                </p>
                <p className="text-xs text-text-dim mt-2 tabular-nums">
                  前半 {trend.summary.firstHalfAvg}% · 后半 {trend.summary.secondHalfAvg}%
                </p>
              </div>
              <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-text-muted">最佳章节</p>
                <p className="mt-2 text-2xl font-serif font-semibold text-[#3d5f47]">
                  第 {trend.summary.bestChapter.index} 章
                </p>
                <p className="text-xs text-text-dim mt-2 truncate tabular-nums">
                  {trend.summary.bestChapter.title} · {trend.summary.bestChapter.score}%
                </p>
              </div>
              <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
                <p className="text-[11px] font-semibold tracking-[0.12em] text-text-muted">薄弱章节</p>
                <p className="mt-2 text-2xl font-serif font-semibold text-accent">
                  第 {trend.summary.worstChapter.index} 章
                </p>
                <p className="text-xs text-text-dim mt-2 truncate tabular-nums">
                  {trend.summary.worstChapter.title} · {trend.summary.worstChapter.score}%
                </p>
              </div>
            </section>

            {/* Risk flags */}
            {trend.riskFlags.length > 0 && (
              <section className="mt-8">
                <h2 className="font-serif text-lg font-semibold text-[#8d3c30] mb-3.5">
                  发现 {trend.riskFlags.length} 处质量风险标记
                </h2>
                <div className="space-y-2.5">
                  {trend.riskFlags.map((flag, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center gap-3 px-5 py-3.5 bg-[#f9e9e5] border border-[#e2b8af] rounded-2xl"
                    >
                      <span className="text-xs font-semibold text-[#8d3c30] px-2.5 py-0.5 rounded-full bg-surface border border-[#e2b8af]">
                        {DIM_LABELS[flag.dimension] ?? flag.dimension}
                      </span>
                      <span className="text-xs font-semibold text-[#8d3c30] tabular-nums">
                        第 {flag.chapters[0]}–{flag.chapters[1]} 章
                      </span>
                      <span className="text-xs text-text-secondary sm:ml-auto">{flag.message}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* SVG Bar Chart (CSP-safe, zero inline style) */}
            <section className="mt-10">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="font-serif text-xl font-semibold text-heading">综合评分走势</h2>
                <div className="flex items-center gap-4 text-xs text-text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#597a45]" />
                    ≥ 85% 优质
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#b87422]" />
                    70–84% 合格
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#b65d4c]" />
                    &lt; 70% 待修
                  </span>
                </div>
              </div>

              <div className="rounded-[1.35rem] border border-border-subtle bg-surface p-6 shadow-sm overflow-x-auto custom-scrollbar">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="w-full min-w-[520px] h-52 block"
                  role="img"
                  aria-label="各章节综合质量评分柱状图"
                >
                  {[60, 80, 100].map((mark) => {
                    const y = chartTop + chartPlotHeight - (mark / 100) * chartPlotHeight;
                    return (
                      <g key={mark}>
                        <line
                          x1={chartPadLeft}
                          y1={y}
                          x2={chartWidth - chartPadRight}
                          y2={y}
                          stroke="#e4dacb"
                          strokeDasharray={mark === 80 ? "4 4" : "2 4"}
                          strokeWidth="1"
                        />
                        <text
                          x={chartPadLeft - 6}
                          y={y + 3}
                          textAnchor="end"
                          fontSize="10"
                          fill="#7c7266"
                        >
                          {mark}%
                        </text>
                      </g>
                    );
                  })}

                  {trend.windows.map((w, idx) => {
                    const score = Math.max(0, Math.min(100, w.scorePct));
                    const barH = Math.max(6, Math.round((score / 100) * chartPlotHeight));
                    const x = chartPadLeft + idx * barSlot + Math.round((barSlot - barWidth) / 2);
                    const y = chartTop + chartPlotHeight - barH;
                    const fill = scoreFillHex(score);

                    return (
                      <g key={w.chapterIndex}>
                        <title>{`第 ${w.chapterIndex} 章 · ${w.title} · ${score}%`}</title>
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barH}
                          rx="5"
                          fill={fill}
                        />
                        <text
                          x={x + barWidth / 2}
                          y={y - 5}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="600"
                          fill="#5a534a"
                        >
                          {score}
                        </text>
                        <text
                          x={x + barWidth / 2}
                          y={chartTop + chartPlotHeight + 16}
                          textAnchor="middle"
                          fontSize="10"
                          fill="#7c7266"
                        >
                          {w.chapterIndex}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </section>

            {/* Per-dimension native progress bars */}
            <section className="mt-10">
              <h2 className="font-serif text-xl font-semibold text-heading mb-4">各维度平均分</h2>
              <div className="grid gap-3.5 md:grid-cols-2">
                {DIM_ORDER.filter((k) => trend.dimensionAvgs[k] != null).map((key) => {
                  const score = trend.dimensionAvgs[key];
                  return (
                    <div
                      key={key}
                      className="rounded-2xl border border-border-subtle bg-surface px-5 py-4 shadow-sm flex items-center gap-4"
                    >
                      <span className="text-xs font-semibold text-heading w-20 shrink-0">
                        {DIM_LABELS[key] ?? key}
                      </span>
                      <progress
                        value={score}
                        max={100}
                        aria-label={`${DIM_LABELS[key] ?? key} 平均分`}
                        className={`ledger-progress flex-1 ${scoreProgressVariant(score)}`}
                      />
                      <span className="text-sm font-serif font-semibold tabular-nums text-heading w-12 text-right">
                        {score}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
    </div>
  );
}
