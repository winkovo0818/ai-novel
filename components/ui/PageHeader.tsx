import React from "react";
import Link from "next/link";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  breadcrumb?: { label: string; href?: string }[];
}

export function PageHeader({ title, description, actions, breadcrumb }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-5 pb-6 border-b border-border-subtle animate-fade-in">
      {breadcrumb && (
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-text-muted tracking-wider">
          {breadcrumb.map((item, index) => (
            <React.Fragment key={index}>
              {index > 0 && <span className="opacity-45" aria-hidden="true">/</span>}
              {item.href ? (
                <Link href={item.href} className="hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-bright rounded">
                  {item.label}
                </Link>
              ) : (
                <span aria-current="page" className="text-text-primary">{item.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
      )}

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="max-w-2xl">
          <h1 className="text-3xl md:text-5xl font-serif font-semibold text-heading mb-3 tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="text-sm md:text-base text-text-secondary leading-relaxed">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex items-center gap-3 shrink-0">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
