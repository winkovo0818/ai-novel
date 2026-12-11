"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/models", label: "Chat 节点" },
  { href: "/models/embeddings", label: "Embedding 节点" },
];

export function ModelsTabs() {
  const pathname = usePathname();
  return (
    <div className="mt-8 flex gap-1 border-b border-border-subtle">
      {tabs.map((tab) => {
        const isActive = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`px-4 py-2.5 text-[12px] font-bold tracking-[0.12em] border-b-2 -mb-px transition-colors ${
              isActive
                ? "text-heading border-accent-bright"
                : "text-text-muted border-transparent hover:text-heading hover:border-border-strong"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
