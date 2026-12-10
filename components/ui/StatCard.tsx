import React from "react";

interface StatCardProps {
  label: string;
  value: string | number;
  subValue?: string | number;
  icon?: React.ReactNode;
  trend?: {
    value: string;
    isUp?: boolean;
  };
}

export function StatCard({ label, value, subValue, icon, trend }: StatCardProps) {
  return (
    <div className="card card-ledger group hover:border-accent-bright/45 hover:shadow-premium transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 overflow-hidden relative min-h-[140px] flex flex-col justify-between">
      <div className="relative z-10">
        <div className="flex items-start justify-between mb-4 gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold text-text-muted uppercase tracking-[0.14em] group-hover:text-heading transition-colors">
              {label}
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl font-serif font-semibold tracking-tight text-heading group-hover:text-accent transition-colors duration-300 tabular-nums">
                {value}
              </span>
              {trend && (
                <span className={`text-[11px] font-bold ${trend.isUp ? "text-[#3d5f47]" : "text-[#8d3c30]"} flex items-center gap-0.5`}>
                  {trend.isUp ? "↑" : "↓"} {trend.value}
                </span>
              )}
            </div>
          </div>
          {icon && (
            <div className="h-10 w-10 rounded-xl bg-secondary/75 flex items-center justify-center text-text-secondary group-hover:bg-accent group-hover:text-[#fffdf8] transition-colors duration-300 border border-border-subtle shrink-0">
              {icon}
            </div>
          )}
        </div>
      </div>

      {subValue && (
        <div className="relative z-10 mt-auto pt-3 border-t border-border-subtle">
          <span className="text-[11px] font-medium text-text-muted">
            {subValue}
          </span>
        </div>
      )}
    </div>
  );
}
