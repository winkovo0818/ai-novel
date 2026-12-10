"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { NovelSectionHeader } from "../_components/NovelSectionHeader";

interface GenerationRow {
  id: string;
  agent: string;
  route: string;
  model: string;
  status: string;
  error_code?: string;
  token_in: number;
  token_out: number;
  cost_cny: number;
  took_ms?: number;
  created_at: string;
}

interface HistoryClientProps {
  novelId: string;
  initialData: GenerationRow[];
  initialAgent: string;
  initialStatus: string;
  breadcrumb: { label: string; href?: string }[];
}

const AGENT_FILTERS: Array<{ key: string; label: string }> = [
  { key: "all", label: "全部角色" },
  { key: "writer", label: "起草" },
  { key: "critic", label: "审校" },
  { key: "state_updater", label: "状态" },
  { key: "outline", label: "节拍" },
  { key: "summarizer", label: "摘要" },
  { key: "tiered_summarizer", label: "卷/书摘要" },
  { key: "consistency", label: "一致性" },
  { key: "logline", label: "Logline" },
  { key: "questions", label: "追问" },
  { key: "bible", label: "Bible" },
];

const STATUS_FILTERS: Array<{ key: string; label: string }> = [
  { key: "all", label: "全部状态" },
  { key: "ok", label: "成功" },
  { key: "err", label: "失败" },
];

const AGENT_LABELS: Record<string, string> = Object.fromEntries(
  AGENT_FILTERS.filter((f) => f.key !== "all").map((f) => [f.key, f.label]),
);

export function HistoryClient({
  novelId,
  initialData,
  initialAgent,
  initialStatus,
}: HistoryClientProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [agent, setAgent] = useState(initialAgent);
  const [status, setStatus] = useState(initialStatus);
  const [active, setActive] = useState<GenerationRow>();

  const updateUrl = (nextAgent: string, nextStatus: string) => {
    const params = new URLSearchParams();
    if (nextAgent !== "all") params.set("agent", nextAgent);
    if (nextStatus !== "all") params.set("status", nextStatus);
    const qs = params.toString();
    startTransition(() =>
      router.replace(`/novels/${novelId}/history${qs ? `?${qs}` : ""}`),
    );
  };

  const totalCost = initialData.reduce((sum, r) => sum + r.cost_cny, 0);
  const failedCount = initialData.filter((r) => r.status === "err").length;

  return (
    <div>
      <NovelSectionHeader
        title="AI 调用日志"
        description={`最近 ${initialData.length} 次模型调用 · 异常 ${failedCount} 次 · 累计费用 ¥${totalCost.toFixed(4)}`}
      />

      {/* Filters */}
      <div className="flex flex-wrap gap-5">
          <FilterGroup
            label="调度 Agent"
            filters={AGENT_FILTERS}
            active={agent}
            onChange={(next) => {
              setAgent(next);
              updateUrl(next, status);
            }}
          />
          <FilterGroup
            label="执行状态"
            filters={STATUS_FILTERS}
            active={status}
            onChange={(next) => {
              setStatus(next);
              updateUrl(agent, next);
            }}
          />
        </div>

        {/* Table */}
        <div className="mt-7 rounded-[1.35rem] border border-border-subtle bg-surface overflow-hidden shadow-sm">
          {initialData.length === 0 ? (
            <div className="text-center py-16 text-sm text-text-muted">
              当前筛选条件下没有模型调用记录。
            </div>
          ) : (
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-[13px] min-w-[640px]">
                <thead className="bg-paper-soft border-b border-border-subtle text-[11px] font-semibold text-text-muted">
                  <tr>
                    <th className="text-left px-5 py-3.5 font-semibold">时间</th>
                    <th className="text-left px-5 py-3.5 font-semibold">Agent</th>
                    <th className="text-left px-5 py-3.5 font-semibold">状态</th>
                    <th className="text-right px-5 py-3.5 font-semibold">Token (输入 / 输出)</th>
                    <th className="text-right px-5 py-3.5 font-semibold">耗时</th>
                    <th className="text-right px-5 py-3.5 font-semibold">费用</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {initialData.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setActive(row)}
                      className="cursor-pointer hover:bg-paper-soft/80 transition-colors"
                    >
                      <td className="px-5 py-3.5 text-text-secondary whitespace-nowrap tabular-nums">
                        {new Date(row.created_at).toLocaleString("zh-CN", {
                          month: "2-digit",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="text-[11px] px-2.5 py-0.5 bg-paper-soft text-heading border border-border-subtle rounded-full font-semibold">
                          {AGENT_LABELS[row.agent] ?? row.agent}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold border ${
                            row.status === "ok"
                              ? "bg-[#ebf2e6] text-[#3d5f47] border-[#bdd1b2]"
                              : "bg-[#f9e9e5] text-[#8d3c30] border-[#e2b8af]"
                          }`}
                        >
                          {row.status === "ok" ? "成功" : row.error_code ?? "失败"}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right text-text-secondary tabular-nums">
                        {row.token_in.toLocaleString()} / {row.token_out.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 text-right text-text-muted tabular-nums">
                        {row.took_ms != null ? `${(row.took_ms / 1000).toFixed(1)} s` : "—"}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-heading tabular-nums">
                        ¥{row.cost_cny.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>

      {/* Detail drawer */}
      {active && (
        <div
          className="fixed inset-0 z-40 bg-[#181511]/40 backdrop-blur-xs flex items-end md:items-center justify-end"
          onClick={() => setActive(undefined)}
        >
          <div
            className="w-full md:max-w-md md:h-auto md:m-6 md:rounded-2xl bg-surface shadow-premium border border-border-subtle p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-border-subtle">
              <h3 className="font-serif text-lg font-semibold text-heading">调用详情</h3>
              <button
                type="button"
                onClick={() => setActive(undefined)}
                className="p-1.5 rounded-lg text-text-muted hover:text-heading hover:bg-secondary transition-colors"
                aria-label="关闭详情"
              >
                ×
              </button>
            </div>
            <dl className="space-y-3 text-sm">
              <DetailRow label="时间" value={new Date(active.created_at).toLocaleString("zh-CN")} />
              <DetailRow label="Agent" value={`${AGENT_LABELS[active.agent] ?? active.agent} (${active.agent})`} />
              <DetailRow label="路由" value={<code className="text-xs font-mono bg-paper-soft px-2 py-0.5 rounded border border-border-subtle">{active.route}</code>} />
              <DetailRow label="模型" value={active.model} />
              <DetailRow label="状态" value={active.status === "ok" ? "成功" : `失败：${active.error_code ?? "-"}`} />
              <DetailRow label="Token" value={`${active.token_in} / ${active.token_out}`} />
              <DetailRow label="耗时" value={active.took_ms != null ? `${active.took_ms} ms` : "未记录"} />
              <DetailRow label="费用" value={`¥${active.cost_cny.toFixed(6)}`} />
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterGroup({
  label,
  filters,
  active,
  onChange,
}: {
  label: string;
  filters: Array<{ key: string; label: string }>;
  active: string;
  onChange(next: string): void;
}) {
  return (
    <div>
      <p className="text-xs font-semibold text-text-muted mb-2">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => onChange(f.key)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
              active === f.key
                ? "bg-primary text-surface border-primary shadow-xs"
                : "bg-surface text-text-secondary border-border-subtle hover:border-border-strong hover:text-heading"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[90px_1fr] gap-3 items-center">
      <dt className="text-xs font-semibold text-text-dim">{label}</dt>
      <dd className="text-heading break-all">{value}</dd>
    </div>
  );
}
