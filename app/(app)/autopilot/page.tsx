import { redirect } from "next/navigation";

import { generationPolicy } from "@/lib/agent/generationPolicy";
import type { AutopilotRecentRun } from "@/lib/agent/autopilotTiers";
import { getRequiredUserId } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { AutopilotLaunchClient } from "./_components/AutopilotLaunchClient";

export const dynamic = "force-dynamic";

function runSortWeight(status: string): number {
  if (status === "planning" || status === "running") return 0;
  if (status === "paused" || status === "needs_review" || status === "failed") return 1;
  if (status === "completed") return 2;
  return 3;
}

export default async function AutopilotPage() {
  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    redirect("/login");
  }

  let recentRuns: AutopilotRecentRun[] = [];
  if (prisma.novel && prisma.novelGenerationRun) {
    const novels = await prisma.novel.findMany({
      where: { user_id: userId, deleted_at: null },
      select: { id: true, title: true },
      orderBy: { created_at: "desc" },
      take: 30,
    });
    if (novels.length > 0) {
      const titleMap = new Map(novels.map((n) => [n.id, n.title]));
      const runs = await prisma.novelGenerationRun.findMany({
        where: {
          user_id: userId,
          novel_id: { in: novels.map((n) => n.id) },
          status: { not: "cancelled" },
        },
        orderBy: { updated_at: "desc" },
        take: 30,
      });

      const seenNovelIds = new Set<string>();
      recentRuns = runs
        .filter((run) => {
          if (seenNovelIds.has(run.novel_id)) return false;
          seenNovelIds.add(run.novel_id);
          return true;
        })
        .sort((a, b) => runSortWeight(a.status) - runSortWeight(b.status))
        .slice(0, 4)
        .map((run) => {
          const policy = generationPolicy(run.config);
          return {
            novel_id: run.novel_id,
            novel_title: titleMap.get(run.novel_id) ?? "未命名创作",
            status: run.status,
            current_chapter: run.current_chapter,
            target_total_chapters: policy.stop_after_chapter ?? run.total_chapters,
            updated_at: run.updated_at.toISOString(),
          };
        });
    }
  }

  return <AutopilotLaunchClient recentRuns={recentRuns} />;
}
