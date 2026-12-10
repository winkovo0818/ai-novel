import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatDate } from "@/lib/format/datetime";

interface NovelCardRunSummary {
  status: string;
  current_chapter: number;
  total_chapters: number;
}

interface NovelCardProps {
  id: string;
  title: string;
  description?: string;
  chapterCount: number;
  doneCount: number;
  updatedAt: string;
  hasBible: boolean;
  latestRun?: NovelCardRunSummary | null;
  onDelete?: (id: string) => Promise<void>;
}

export function NovelCard({ id, title, description, chapterCount, doneCount, updatedAt, hasBible, latestRun, onDelete }: NovelCardProps) {
  const progress = chapterCount > 0 ? Math.round((doneCount / chapterCount) * 100) : 0;
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleDelete = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onDelete) return;
    if (!confirming) {
      setConfirming(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setConfirming(false), 3000);
      return;
    }
    setDeleting(true);
    onDelete(id).finally(() => {
      setDeleting(false);
      setConfirming(false);
    });
  }, [onDelete, confirming, id]);

  return (
    <div className="group relative bg-surface border border-border-subtle rounded-[1.25rem] overflow-hidden shadow-sm transition duration-300 hover:shadow-premium hover:border-accent-bright/45 flex flex-col h-full focus-within:ring-2 focus-within:ring-accent-bright focus-within:ring-offset-2">
      {onDelete && (
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className={`absolute top-3 right-3 z-10 h-7 w-7 rounded-full flex items-center justify-center transition-all duration-200 ${
            confirming
              ? "bg-[#a64436] text-[#fffdf8] shadow-md scale-100"
              : "bg-surface/90 text-text-muted opacity-0 group-hover:opacity-100 hover:bg-[#f5e8e6] hover:text-[#8d3c30] shadow-sm border border-border-subtle"
          }`}
          aria-label={confirming ? "确认移入回收状态" : "删除作品"}
          title={confirming ? "再次点击确认移入回收状态" : "删除"}
        >
          {deleting ? (
            <span className="h-3 w-3 rounded-full border-2 border-white/30 border-t-white animate-spin" aria-hidden="true" />
          ) : (
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          )}
        </button>
      )}

      <Link
        href={`/novels/${id}`}
        className="flex flex-col flex-1 focus-visible:outline-none"
      >
        <div className={`h-1.5 transition-colors duration-300 ${hasBible ? "bg-accent-bright" : "bg-[#d4b078]"}`} />

        <div className="p-6 flex-1 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <span className="text-[10px] font-bold text-text-dim uppercase tracking-wider font-mono">
              #{id.slice(0, 6).toUpperCase()}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {latestRun && (latestRun.status === "running" || latestRun.status === "planning") && (
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 bg-[#fbf3e6] rounded-full border border-[#b87422]/40">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent-bright animate-pulse" />
                  <span className="text-[10px] font-bold text-[#8a5111] whitespace-nowrap">
                    生成中 {latestRun.current_chapter}/{latestRun.total_chapters}
                  </span>
                </div>
              )}
              {latestRun && latestRun.status === "completed" && (
                <div className="flex items-center gap-1 px-2.5 py-0.5 bg-[#eef4ea] rounded-full border border-[#597a45]/35">
                  <span className="text-[10px] font-bold text-[#3a552a] whitespace-nowrap">
                    可验收
                  </span>
                </div>
              )}
              {hasBible && (
                <div className="flex items-center gap-1 px-2.5 py-0.5 bg-[#f6ead4] rounded-full border border-[#e3c89d]">
                  <span className="text-[10px] font-semibold text-[#7f4e16] tracking-tight whitespace-nowrap">World Bible</span>
                </div>
              )}
            </div>
          </div>

          <h3 className="text-lg font-serif font-semibold text-heading group-hover:text-accent transition-colors leading-snug line-clamp-2 mb-3">
            {title}
          </h3>

          {description ? (
            <p className="text-[13px] leading-relaxed text-text-secondary line-clamp-3 mb-6">
              {description}
            </p>
          ) : null}

          <div className="mt-auto">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                创作进度
              </span>
              <span className="text-[11px] font-bold text-accent tabular-nums">
                {progress}%
              </span>
            </div>

            <progress
              className="progress-bar h-1.5 w-full"
              max={100}
              value={progress}
              aria-label="创作进度"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            />

            <div className="mt-3 flex items-center gap-2">
              <span className="text-xs font-bold text-text-secondary">
                {doneCount} <span className="text-text-dim font-medium uppercase text-[10px]">已完结</span>
              </span>
              <span className="text-text-dim">/</span>
              <span className="text-xs font-bold text-text-secondary">
                {chapterCount} <span className="text-text-dim font-medium uppercase text-[10px]">总章节</span>
              </span>
            </div>
          </div>
        </div>
      </Link>

      <div className="px-5 py-3.5 bg-secondary/55 border-t border-border-subtle flex items-center justify-between gap-2">
        <span className="text-[11px] text-text-muted font-medium flex items-center gap-1.5 whitespace-nowrap">
          <svg aria-hidden="true" className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {formatDate(updatedAt)}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {latestRun && (
            <Link
              href={`/novels/${id}/ledger`}
              className="rounded-full border border-accent-bright/45 bg-surface px-2.5 py-1 text-[11px] font-semibold text-accent hover:bg-accent hover:text-surface transition whitespace-nowrap"
            >
              {latestRun.status === "completed" ? "验收" : "创作手账"}
            </Link>
          )}
          <Link
            href={`/novels/${id}`}
            className="text-[11px] font-semibold text-text-secondary hover:text-accent transition-colors whitespace-nowrap"
          >
            打开项目 →
          </Link>
        </div>
      </div>
    </div>
  );
}
