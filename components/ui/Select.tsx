import React from "react";

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  sizeVariant?: "compact" | "default";
  surface?: "surface" | "paper-soft";
  fullWidth?: boolean;
}

/**
 * Unified warm archival paper select trigger.
 * Keeps native `<select>` semantics/keyboard/a11y while removing mismatched OS chrome
 * and progressively enhancing the picker popup via CSS `appearance: base-select`.
 */
export function Select({
  sizeVariant = "default",
  surface = "surface",
  fullWidth = false,
  className = "",
  children,
  ...props
}: SelectProps) {
  const sizeClass =
    sizeVariant === "compact"
      ? "h-9 rounded-full pl-4 pr-9 text-xs font-semibold"
      : "h-10 rounded-xl pl-3.5 pr-10 text-sm font-medium";

  const surfaceClass =
    surface === "paper-soft"
      ? "bg-paper-soft focus:bg-surface"
      : "bg-surface";

  const iconRight = sizeVariant === "compact" ? "right-3" : "right-3.5";

  return (
    <div className={`relative inline-flex items-center group ${fullWidth ? "w-full" : ""}`}>
      <select
        {...props}
        className={[
          "paper-select border border-border-strong/75 text-heading shadow-[0_1px_2px_rgba(55,43,30,0.04)]",
          "transition-[border-color,background-color,box-shadow] duration-150",
          "hover:border-accent-bright/60 focus:outline-none focus:border-accent-bright/70 focus:ring-2 focus:ring-accent-bright/15",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          fullWidth ? "w-full" : "w-full min-w-[112px]",
          sizeClass,
          surfaceClass,
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {children}
      </select>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute ${iconRight} top-1/2 -translate-y-1/2 text-text-dim transition-colors duration-150 group-hover:text-accent group-focus-within:text-accent`}
      >
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M6 9l6 6 6-6" />
        </svg>
      </span>
    </div>
  );
}
