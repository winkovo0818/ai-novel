"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PageHeader } from "@/components/ui/PageHeader";
import { LoadingState, ErrorState, EmptyState } from "@/components/ui/StatusStates";
import { formatDate } from "@/lib/format/datetime";

interface UsageSummary {
  totalCalls: number;
  totalTokenIn: number;
  totalTokenOut: number;
  totalCostCny: number;
  byRoute: Record<string, { calls: number; tokenIn: number; tokenOut: number; costCny: number }>;
  byAgent: Record<string, { calls: number; tokenIn: number; tokenOut: number; costCny: number }>;
}

interface QuotaInfo {
  allowed: boolean;
  reason?: string;
  limitType?: string;
  dailyCostCny: number;
  monthlyCostCny: number;
  dailyLimitCny: number;
  monthlyLimitCny: number;
  dailyCalls: number;
  monthlyCalls: number;
  dailyCallLimit: number;
  monthlyCallLimit: number;
  singleRequestLimitCny: number;
  nextDailyResetAt: string;
  nextMonthlyResetAt: string;
}

interface UsageRecord {
  id: string;
  novel_id: string | null;
  agent: string | null;
  route: string;
  model: string;
  status: string;
  error_code: string | null;
  token_in: number;
  token_out: number;
  cost_cny: number;
  took_ms: number | null;
  created_at: string;
}

interface TrendPoint {
  date: string;
  calls: number;
  failures: number;
  tokenIn: number;
  tokenOut: number;
  costCny: number;
}

interface UsageData {
  daily: UsageSummary;
  monthly: UsageSummary;
  quota: QuotaInfo;
  monthlyStatus: { ok: number; err: number; failureRate: number };
  records: UsageRecord[];
  trend: TrendPoint[];
}

const agentLabels: Record<string, string> = {
  writer: "起草",
  critic: "审校",
  state_updater: "状态更新",
  outline: "节拍",
  summarizer: "摘要",
  tiered_summarizer: "卷/书摘要",
  consistency: "一致性",
  logline: "灵感",
  questions: "追问",
  bible: "设定",
  auto_planner: "自动规划",
  rework: "全章重写",
  embedding: "向量索引",
  eval_quality: "质量评估",
};

const routeLabels: Array<[string, string]> = [
  ["/chapters/draft/revise", "章节修订"],
  ["/chapters/draft", "章节起草"],
  ["/chapters/critic", "章节审校"],
  ["/chapters/outline", "节拍生成"],
  ["/rework", "一句话重写"],
  ["/autopilot", "一句话启动"],
  ["/state-diff", "状态分析"],
  ["/summarize", "章节摘要"],
  ["/consistency", "一致性检查"],
  ["/loglines", "灵感推荐"],
  ["/questions", "追问生成"],
  ["/bible", "设定生成"],
  ["/embedding", "记忆索引"],
];

function formatCost(value: number): string {
  if (value === 0) return "¥0";
  if (value < 0.01) return `¥${value.toFixed(4)}`;
  return `¥${value.toFixed(2)}`;
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function formatDuration(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function displayAgent(agent: string | null): string {
  if (!agent) return "未分类";
  return agentLabels[agent] ?? agent;
}

function displayRoute(route: string): string {
  return routeLabels.find(([pattern]) => route.includes(pattern))?.[1] ?? route;
}

function quotaTone(percent: number): "ok" | "warn" | "danger" {
  if (percent >= 1) return "danger";
  if (percent >= 0.8) return "warn";
  return "ok";
}

function statusText(tone: "ok" | "warn" | "danger"): string {
  if (tone === "danger") return "已达到限制";
  if (tone === "warn") return "接近限制";
  return "余量充足";
}

export default function ActivityPage() {
  const [data, setData] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filterAgent, setFilterAgent] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [activeRecord, setActiveRecord] = useState<UsageRecord | null>(null);

  const loadUsage = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const res = await fetch("/api/usage?limit=120");
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "用量数据加载失败");
        return;
      }
      setData(json.data);
    } catch {
      setError("网络连接异常");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadUsage(false);
  }, [loadUsage]);

  const filteredRecords = useMemo(() => {
    const records = data?.records ?? [];
    return records.filter((record) => {
      const agentOk = filterAgent === "all" || record.agent === filterAgent;
      const statusOk = filterStatus === "all" || record.status === filterStatus;
      return agentOk && statusOk;
    });
  }, [data?.records, filterAgent, filterStatus]);

  const trend = data?.trend ?? [];
  const hasTrendCost = trend.some((point) => point.costCny > 0);
  const maxTrendCost = hasTrendCost
    ? Math.max(0.0001, ...trend.map((point) => point.costCny))
    : 0.02;
  const trendTotalCost = trend.reduce((sum, point) => sum + point.costCny, 0);
  const trendTotalCalls = trend.reduce((sum, point) => sum + point.calls, 0);

  const quota = data?.quota;
  const monthlyCostRatio = quota ? quota.monthlyCostCny / quota.monthlyLimitCny : 0;
  const monthlyCallRatio = quota ? quota.monthlyCalls / quota.monthlyCallLimit : 0;
  const monthlyTone = quotaTone(Math.max(monthlyCostRatio, monthlyCallRatio));

  const availableAgents = Object.entries(data?.monthly.byAgent ?? {})
    .sort((a, b) => b[1].costCny - a[1].costCny)
    .slice(0, 8);
  const monthlyTotalCost = Math.max(0.000001, data?.monthly.totalCostCny ?? 0);

  // Trend chart SVG geometry (CSP-safe attributes, zero inline style={})
  const chartW = 540;
  const chartH = 196;
  const padLeft = 56;
  const padRight = 14;
  const padTop = 18;
  const plotH = 142;
  const slotW = trend.length > 0 ? (chartW - padLeft - padRight) / trend.length : 32;
  const barW = Math.max(12, Math.min(22, slotW - 8));

  return (
    <div className="flex-1 overflow-y-auto bg-background custom-scrollbar">
      <div className="p-8 md:p-12 lg:p-16 max-w-7xl mx-auto min-h-full pb-28">
        <PageHeader
          title="我的 AI 用量"
          description="查看今日与本月模型调用、Token 消耗、14 天费用走势与 Agent 成本分布。"
          actions={
            <button
              type="button"
              onClick={() => void loadUsage(true)}
              disabled={refreshing}
              className="btn-secondary gap-2 px-5 disabled:opacity-50"
            >
              <svg
                aria-hidden="true"
                className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v6h6M20 20v-6h-6M20 8A8 8 0 006.34 4.69M4 16a8 8 0 0013.66 3.31" />
              </svg>
              {refreshing ? "刷新中…" : "刷新"}
            </button>
          }
        />

        {loading ? (
          <div className="py-24">
            <LoadingState message="正在加载用量账本…" />
          </div>
        ) : error ? (
          <div className="mt-10">
            <ErrorState title="用量数据加载失败" message={error} onRetry={() => void loadUsage(false)} />
          </div>
        ) : !data || !quota ? (
          <div className="mt-10">
            <EmptyState title="暂无用量数据" description="开始使用 AI 起草、审校或一键写书后，这里会展示完整调用账单。" />
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            {/* KPI ledger cards */}
            <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="今日调用"
                value={data.daily.totalCalls.toLocaleString()}
                sub={`消耗 ${(data.daily.totalTokenIn + data.daily.totalTokenOut).toLocaleString()} tokens`}
                icon="pulse"
              />
              <MetricCard
                label="本月调用"
                value={data.monthly.totalCalls.toLocaleString()}
                sub={`失败率 ${formatPercent(data.monthlyStatus.failureRate)} · 成功 ${data.monthlyStatus.ok} 次`}
                icon="trend"
              />
              <MetricCard
                label="本月累计费用"
                value={formatCost(data.monthly.totalCostCny)}
                sub={`日上限 ${formatCost(quota.dailyLimitCny)} · 月上限 ${formatCost(quota.monthlyLimitCny)}`}
                icon="ledger"
              />
              <MetricCard
                label="单次请求上限"
                value={formatCost(quota.singleRequestLimitCny)}
                sub={quota.allowed ? statusText(monthlyTone) : quota.reason ?? "当前不可继续调用"}
                tone={quota.allowed ? monthlyTone : "danger"}
                icon="shield"
              />
            </section>

            {/* Quota + 14-day Trend */}
            <section className="grid gap-7 xl:grid-cols-[1.08fr_0.92fr]">
              <div className="rounded-[1.35rem] border border-border-subtle bg-surface overflow-hidden shadow-sm">
                <div className="flex items-center justify-between gap-4 px-6 py-4.5 border-b border-border-subtle bg-paper-soft/80">
                  <div>
                    <h2 className="font-serif text-lg font-semibold text-heading">额度状态</h2>
                    <p className="text-xs text-text-muted mt-0.5">触发日/月配额前自动拦截高成本生成请求</p>
                  </div>
                  <span
                    className={`text-xs font-semibold px-3 py-1 rounded-full border shrink-0 ${
                      quota.allowed
                        ? "bg-[#ebf2e6] text-[#3d5f47] border-[#bdd1b2]"
                        : "bg-[#f9e9e5] text-[#8d3c30] border-[#e2b8af]"
                    }`}
                  >
                    {quota.allowed ? "可继续调用" : "已暂停调用"}
                  </span>
                </div>

                <div className="grid gap-6 p-6">
                  <QuotaMeter
                    label="今日费用"
                    value={quota.dailyCostCny}
                    limit={quota.dailyLimitCny}
                    resetAt={quota.nextDailyResetAt}
                  />
                  <QuotaMeter
                    label="本月费用"
                    value={quota.monthlyCostCny}
                    limit={quota.monthlyLimitCny}
                    resetAt={quota.nextMonthlyResetAt}
                  />
                  <QuotaMeter
                    label="本月调用次数"
                    value={quota.monthlyCalls}
                    limit={quota.monthlyCallLimit}
                    resetAt={quota.nextMonthlyResetAt}
                    unit=""
                  />
                </div>
              </div>

              <div className="rounded-[1.35rem] border border-border-subtle bg-surface overflow-hidden shadow-sm flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4.5 border-b border-border-subtle bg-paper-soft/80">
                  <div>
                    <h2 className="font-serif text-lg font-semibold text-heading">近 14 天费用走势</h2>
                    <p className="text-xs text-text-muted mt-0.5">按日汇总已完成调用的估算成本</p>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="font-serif text-base font-semibold text-heading">{formatCost(trendTotalCost)}</span>
                    <span className="text-xs text-text-muted ml-2">({trendTotalCalls.toLocaleString()} 次)</span>
                  </div>
                </div>

                <div className="p-6 flex-1 flex items-center">
                  {trend.length === 0 ? (
                    <p className="w-full text-center text-sm text-text-muted py-12">近 14 天暂无费用数据</p>
                  ) : (
                    <svg
                      viewBox={`0 0 ${chartW} ${chartH}`}
                      className="w-full h-48 block"
                      role="img"
                      aria-label="近 14 天每日 AI 调用费用柱状图"
                    >
                      {[0, 0.5, 1].map((step) => {
                        const y = padTop + plotH - step * plotH;
                        const tickVal = maxTrendCost * step;
                        return (
                          <g key={step}>
                            <line
                              x1={padLeft}
                              y1={y}
                              x2={chartW - padRight}
                              y2={y}
                              stroke="#e4dacb"
                              strokeDasharray={step === 0 ? undefined : "3 4"}
                              strokeWidth="1"
                            />
                            <text
                              x={padLeft - 8}
                              y={y + 3}
                              textAnchor="end"
                              fontSize="10"
                              fill="#7c7266"
                            >
                              {formatCost(tickVal)}
                            </text>
                          </g>
                        );
                      })}

                      {trend.map((point, idx) => {
                        const ratio = point.costCny > 0 ? point.costCny / maxTrendCost : 0;
                        const barH = point.costCny > 0 ? Math.max(5, Math.round(ratio * plotH)) : 3;
                        const x = padLeft + idx * slotW + (slotW - barW) / 2;
                        const y = padTop + plotH - barH;
                        const showDateLabel =
                          idx === 0 ||
                          idx === trend.length - 1 ||
                          idx % 3 === 0;

                        return (
                          <g key={point.date}>
                            <title>
                              {`${point.date} · 调用 ${point.calls} 次${point.failures > 0 ? `（失败 ${point.failures}）` : ""} · ${formatCost(point.costCny)}`}
                            </title>
                            <rect
                              x={x}
                              y={y}
                              width={barW}
                              height={barH}
                              rx="4"
                              fill={point.costCny > 0 ? "#b87422" : "#e4dacb"}
                            />
                            {showDateLabel && (
                              <text
                                x={x + barW / 2}
                                y={padTop + plotH + 17}
                                textAnchor="middle"
                                fontSize="10"
                                fill="#7c7266"
                              >
                                {point.date.slice(5)}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  )}
                </div>
              </div>
            </section>

            {/* Agent Breakdown + Recent Records */}
            <section className="grid gap-7 xl:grid-cols-[0.72fr_1.28fr] items-start">
              <div className="rounded-[1.35rem] border border-border-subtle bg-surface overflow-hidden shadow-sm">
                <div className="px-6 py-4.5 border-b border-border-subtle bg-paper-soft/80">
                  <h2 className="font-serif text-lg font-semibold text-heading">Agent 成本分布</h2>
                  <p className="text-xs text-text-muted mt-0.5">按本月累计费用从高到低排序</p>
                </div>
                <div className="p-6 space-y-5">
                  {availableAgents.length === 0 ? (
                    <EmptyState
                      size="compact"
                      title="暂无 Agent 用量"
                      description="本月还没有产生 AI 调用。"
                      className="bg-paper-soft/60 border-border-subtle rounded-xl"
                    />
                  ) : (
                    availableAgents.map(([agent, summary]) => {
                      const sharePct = Math.max(0, Math.min(100, Math.round((summary.costCny / monthlyTotalCost) * 100)));
                      return (
                        <div key={agent} className="space-y-1.5">
                          <div className="flex items-baseline justify-between gap-3">
                            <div className="min-w-0">
                              <span className="text-sm font-semibold text-heading">{displayAgent(agent)}</span>
                              <span className="text-xs text-text-muted ml-2 tabular-nums">
                                {summary.calls} 次 · {(summary.tokenIn + summary.tokenOut).toLocaleString()} tokens
                              </span>
                            </div>
                            <span className="text-sm font-serif font-semibold text-heading tabular-nums shrink-0">
                              {formatCost(summary.costCny)}
                            </span>
                          </div>
                          <progress
                            value={sharePct}
                            max={100}
                            aria-label={`${displayAgent(agent)} 费用占比`}
                            className="ledger-progress"
                          />
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="rounded-[1.35rem] border border-border-subtle bg-surface overflow-hidden shadow-sm">
                <div className="flex flex-col gap-4 px-6 py-4.5 border-b border-border-subtle bg-paper-soft/80 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <h2 className="font-serif text-lg font-semibold text-heading">最近调用明细</h2>
                    <p className="text-xs text-text-muted mt-0.5">展示最近 {data.records.length} 条记录，点击行可查看详情</p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <select
                      aria-label="按 Agent 筛选"
                      value={filterAgent}
                      onChange={(event) => setFilterAgent(event.target.value)}
                      className="rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-heading focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition"
                    >
                      <option value="all">全部 Agent</option>
                      {Object.entries(agentLabels).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                    <select
                      aria-label="按状态筛选"
                      value={filterStatus}
                      onChange={(event) => setFilterStatus(event.target.value)}
                      className="rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-heading focus:border-accent-bright/65 focus:ring-2 focus:ring-accent-bright/15 focus:outline-none transition"
                    >
                      <option value="all">全部状态</option>
                      <option value="ok">成功</option>
                      <option value="err">失败</option>
                    </select>
                  </div>
                </div>

                {filteredRecords.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      size="compact"
                      title="暂无匹配记录"
                      description="当前筛选条件下没有调用记录。"
                      className="bg-paper-soft/60 border-border-subtle rounded-xl"
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto custom-scrollbar">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-paper-soft border-b border-border-subtle text-[11px] font-semibold text-text-muted">
                        <tr>
                          <th className="px-4 py-3 whitespace-nowrap">时间</th>
                          <th className="px-4 py-3 whitespace-nowrap">用途</th>
                          <th className="px-4 py-3 whitespace-nowrap">状态</th>
                          <th className="px-4 py-3 text-right whitespace-nowrap">Token</th>
                          <th className="px-4 py-3 text-right whitespace-nowrap">耗时</th>
                          <th className="px-4 py-3 text-right whitespace-nowrap">费用</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {filteredRecords.map((record) => (
                          <tr
                            key={record.id}
                            onClick={() => setActiveRecord(record)}
                            className="cursor-pointer hover:bg-paper-soft/75 transition-colors"
                          >
                            <td className="px-4 py-3 text-xs text-text-dim whitespace-nowrap tabular-nums">
                              {formatDate(new Date(record.created_at))}
                            </td>
                            <td className="px-4 py-3 min-w-[88px]">
                              <p className="font-semibold text-heading whitespace-nowrap">{displayAgent(record.agent)}</p>
                              <p className="text-xs text-text-muted mt-0.5 whitespace-nowrap">{displayRoute(record.route)}</p>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border ${
                                  record.status === "ok"
                                    ? "bg-[#ebf2e6] text-[#3d5f47] border-[#bdd1b2]"
                                    : "bg-[#f9e9e5] text-[#8d3c30] border-[#e2b8af]"
                                }`}
                              >
                                {record.status === "ok" ? "成功" : record.error_code ?? "失败"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-text-secondary text-xs whitespace-nowrap">
                              {record.token_in.toLocaleString()} / {record.token_out.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-text-secondary text-xs whitespace-nowrap">
                              {formatDuration(record.took_ms)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-heading font-semibold text-xs whitespace-nowrap">
                              {formatCost(record.cost_cny)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Record inspection drawer */}
      {activeRecord && (
        <div
          className="fixed inset-0 z-40 bg-[#181511]/40 backdrop-blur-xs flex items-end md:items-center justify-end"
          onClick={() => setActiveRecord(null)}
        >
          <div
            className="w-full md:max-w-md md:h-auto md:m-6 md:rounded-2xl bg-surface shadow-premium border border-border-subtle p-6 max-h-[90vh] overflow-y-auto"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="usage-detail-title"
          >
            <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-border-subtle">
              <h3 id="usage-detail-title" className="font-serif text-lg font-semibold text-heading">
                调用详情
              </h3>
              <button
                type="button"
                onClick={() => setActiveRecord(null)}
                className="p-1.5 rounded-lg text-text-muted hover:text-heading hover:bg-secondary transition-colors"
                aria-label="关闭详情"
              >
                ×
              </button>
            </div>
            <dl className="space-y-3 text-sm">
              <DetailRow label="时间" value={new Date(activeRecord.created_at).toLocaleString("zh-CN")} />
              <DetailRow label="Agent" value={`${displayAgent(activeRecord.agent)} (${activeRecord.agent ?? "-"})`} />
              <DetailRow label="用途" value={displayRoute(activeRecord.route)} />
              <DetailRow label="模型" value={<code className="text-xs font-mono bg-paper-soft px-2 py-0.5 rounded border border-border-subtle">{activeRecord.model}</code>} />
              <DetailRow label="路由" value={<code className="text-xs font-mono bg-paper-soft px-2 py-0.5 rounded border border-border-subtle">{activeRecord.route}</code>} />
              <DetailRow
                label="状态"
                value={activeRecord.status === "ok" ? "成功" : `失败：${activeRecord.error_code ?? "-"}`}
              />
              <DetailRow
                label="Token"
                value={`${activeRecord.token_in.toLocaleString()} 输入 / ${activeRecord.token_out.toLocaleString()} 输出`}
              />
              <DetailRow label="耗时" value={formatDuration(activeRecord.took_ms)} />
              <DetailRow label="估算费用" value={`¥${activeRecord.cost_cny.toFixed(6)}`} />
            </dl>
            {activeRecord.novel_id && (
              <div className="mt-6 pt-4 border-t border-border-subtle flex items-center justify-end">
                <Link
                  href={`/novels/${activeRecord.novel_id}/ledger`}
                  className="btn-secondary text-xs px-4 py-2"
                >
                  打开所属作品创作手账 →
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
  tone = "ok",
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "ok" | "warn" | "danger";
  icon: "pulse" | "trend" | "ledger" | "shield";
}) {
  const badgeClass = {
    ok: "text-accent bg-paper-soft border-border-subtle",
    warn: "text-[#9a5f18] bg-[#f8ecda] border-[#d9b88c]",
    danger: "text-[#8d3c30] bg-[#f9e9e5] border-[#e2b8af]",
  }[tone];

  const iconPath: Record<typeof icon, string> = {
    pulse: "M13 10V3L4 14h7v7l9-11h-7z",
    trend: "M3 17l6-6 4 4 8-8m0 0h-5m5 0v5",
    ledger: "M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z",
    shield: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z",
  };

  return (
    <div className="card card-ledger min-h-[136px] flex flex-col justify-between p-6">
      <div className="flex items-start justify-between gap-4">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-text-muted">{label}</p>
        <span className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${badgeClass}`}>
          <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={iconPath[icon]} />
          </svg>
        </span>
      </div>
      <div>
        <p className="text-3xl font-serif font-semibold text-heading tabular-nums">{value}</p>
        <p className="mt-2 pt-2.5 border-t border-border-subtle text-xs font-medium text-text-muted">
          {sub}
        </p>
      </div>
    </div>
  );
}

function QuotaMeter({
  label,
  value,
  limit,
  resetAt,
  unit = "¥",
}: {
  label: string;
  value: number;
  limit: number;
  resetAt: string;
  unit?: string;
}) {
  const ratio = limit > 0 ? Math.min(1, value / limit) : 0;
  const pct = Math.round(ratio * 100);
  const tone = quotaTone(ratio);
  const progressVariant = {
    ok: "ledger-progress--done",
    warn: "ledger-progress--warn",
    danger: "ledger-progress--risk",
  }[tone];

  const valueText =
    unit === "¥"
      ? `${formatCost(value)} / ${formatCost(limit)}`
      : `${value.toLocaleString()} / ${limit.toLocaleString()}`;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-heading">{label}</p>
          <p className="text-xs text-text-muted mt-0.5">重置时间：{formatDate(new Date(resetAt))}</p>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-sm font-semibold text-heading">{valueText}</span>
          <span className="text-xs text-text-dim ml-2">({pct}%)</span>
        </div>
      </div>
      <progress
        value={pct}
        max={100}
        aria-label={label}
        className={`ledger-progress ${progressVariant}`}
      />
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[84px_1fr] gap-3 items-center">
      <dt className="text-xs font-semibold text-text-dim">{label}</dt>
      <dd className="text-heading break-all">{value}</dd>
    </div>
  );
}
