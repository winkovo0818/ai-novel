"use client";

interface SaveBarProps {
  dirty: boolean;
  status: "idle" | "saving" | "saved" | "error";
  error?: string;
  onSave(): void;
}

/**
 * Sticky bottom bar for /novels/[id] section editors. Stays visible while
 * the user has unsaved changes; collapses into a quiet "已保存" badge when
 * everything is in sync.
 */
export function SaveBar({ dirty, status, error, onSave }: SaveBarProps) {
  const showBar = dirty || status === "saving" || status === "error" || status === "saved";
  if (!showBar) return null;

  return (
    <div className="app-save-bar fixed bottom-0 left-0 right-0 bg-surface/95 backdrop-blur-md border-t border-border-strong/75 shadow-[0_-8px_28px_rgba(55,43,30,0.08)] z-30 transition-opacity duration-200">
      <div className="max-w-7xl mx-auto px-6 md:px-10 lg:px-12 py-3.5 flex items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          {status === "saving" && (
            <p className="text-[12px] font-medium text-text-secondary flex items-center gap-2">
              <svg aria-hidden="true" className="w-3.5 h-3.5 animate-spin text-accent" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              正在保存设定修改…
            </p>
          )}
          {status === "saved" && !dirty && (
            <p className="text-[12px] font-medium text-[#3d5f47] flex items-center gap-2">
              <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              已保存，下次 AI 起草与审校将使用新设定
            </p>
          )}
          {status === "error" && (
            <p className="text-[12px] font-medium text-[#8d3c30]">保存失败：{error}</p>
          )}
          {dirty && status !== "saving" && (
            <p className="text-[12px] font-medium text-heading flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-accent-bright animate-pulse shrink-0" />
              当前档案有未保存修改
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onSave}
          disabled={!dirty || status === "saving"}
          className="btn-primary text-xs font-bold py-2.5 px-6 disabled:opacity-45"
        >
          {status === "saving" ? "保存中…" : "保存修改"}
        </button>
      </div>
    </div>
  );
}
