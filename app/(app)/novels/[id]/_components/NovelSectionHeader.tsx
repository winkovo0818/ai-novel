import React from "react";

interface NovelSectionHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export function NovelSectionHeader({ title, description, actions }: NovelSectionHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 mb-7 border-b border-border-subtle">
      <div className="min-w-0 max-w-3xl">
        <h1 className="text-2xl md:text-3xl font-serif font-semibold text-heading tracking-tight leading-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 text-sm text-text-secondary leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}
