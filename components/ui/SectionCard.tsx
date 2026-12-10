import React from "react";

interface SectionCardProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  variant?: "default" | "ledger" | "well";
  className?: string;
}

export function SectionCard({
  title,
  subtitle,
  children,
  actions,
  variant = "default",
  className = "",
}: SectionCardProps) {
  const surfaceClass =
    variant === "well"
      ? "paper-well p-6"
      : variant === "ledger"
        ? "card card-ledger"
        : "card bg-surface";

  return (
    <section className={`${surfaceClass} flex flex-col gap-5 ${className}`}>
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-border-subtle/80">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-serif font-semibold tracking-tight text-heading">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[13px] text-text-muted">
              {subtitle}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex items-center gap-2">
            {actions}
          </div>
        )}
      </div>
      
      <div className="flex-1">
        {children}
      </div>
    </section>
  );
}
