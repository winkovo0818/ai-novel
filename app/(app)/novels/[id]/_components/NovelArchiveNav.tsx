"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NovelArchiveTab =
  | "overview"
  | "ledger"
  | "characters"
  | "relationships"
  | "world"
  | "outline"
  | "memories"
  | "timeline"
  | "chapters"
  | "quality"
  | "export"
  | "history"
  | "settings";

interface ArchiveNavItem {
  key: NovelArchiveTab;
  label: string;
  segment: string;
}

const ARCHIVE_NAV_ITEMS: ArchiveNavItem[] = [
  { key: "overview", label: "作品总览", segment: "" },
  { key: "ledger", label: "创作手账", segment: "/ledger" },
  { key: "characters", label: "角色图谱", segment: "/characters" },
  { key: "relationships", label: "关系网", segment: "/relationships" },
  { key: "world", label: "世界观", segment: "/world" },
  { key: "outline", label: "叙事大纲", segment: "/outline" },
  { key: "memories", label: "记忆库", segment: "/memories" },
  { key: "timeline", label: "时间线", segment: "/timeline" },
  { key: "chapters", label: "章节版本", segment: "/chapters" },
  { key: "quality", label: "质量趋势", segment: "/quality" },
  { key: "export", label: "导出", segment: "/export" },
  { key: "history", label: "AI 日志", segment: "/history" },
  { key: "settings", label: "写作偏好", segment: "/settings" },
];

export function NovelArchiveNav({
  novelId,
  active,
}: {
  novelId: string;
  active?: NovelArchiveTab;
}) {
  const pathname = usePathname();
  const basePath = `/novels/${novelId}`;

  const isItemActive = (item: ArchiveNavItem): boolean => {
    if (pathname) {
      const target = `${basePath}${item.segment}`;
      if (item.segment === "") {
        return pathname === basePath || pathname === `${basePath}/`;
      }
      return pathname === target || pathname.startsWith(`${target}/`);
    }
    return active === item.key;
  };

  return (
    <nav
      aria-label="作品档案导航"
      className="h-11 overflow-x-auto custom-scrollbar"
    >
      <ul className="flex items-center gap-1 min-w-max h-full">
        {ARCHIVE_NAV_ITEMS.map((item) => {
          const isCurrent = isItemActive(item);
          return (
            <li key={item.key} className="h-full flex items-center">
              <Link
                href={`${basePath}${item.segment}`}
                prefetch
                aria-current={isCurrent ? "page" : undefined}
                className={`relative inline-flex items-center h-full px-3.5 text-[13px] whitespace-nowrap transition-colors border-b-2 rounded-t-lg ${
                  isCurrent
                    ? "border-accent-bright text-heading font-semibold bg-surface/75"
                    : "border-transparent text-text-muted font-medium hover:text-heading hover:bg-secondary/45"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
