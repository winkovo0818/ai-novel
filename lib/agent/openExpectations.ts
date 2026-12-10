import type { StoryStateV1 } from "@/lib/validation/schemas";

export interface OpenExpectation {
  title: string;
  kind: "伏笔" | "线索";
  ageChapters: number;
  status: string;
}

export interface RecentJudgeFeedback {
  chapterIndex: number;
  macroScore: number;
  summary: string;
}

/**
 * Collect unresolved foreshadowing and plot threads that have remained open
 * for at least `minAge` chapters, ordered oldest-first so Judge and Planner
 * prioritize resolving aging narrative promises.
 */
export function collectOpenExpectations(
  state: StoryStateV1 | undefined,
  chapterIndex: number,
  opts?: { minAge?: number; limit?: number },
): OpenExpectation[] {
  const minAge = opts?.minAge ?? 2;
  const limit = opts?.limit ?? 12;
  return [
    ...(state?.foreshadowing ?? [])
      .filter((f) => f.status === "planted" || f.status === "reinforced")
      .map((f) => ({
        title: f.clue,
        kind: "伏笔" as const,
        ageChapters: chapterIndex - (f.introduced_in ?? chapterIndex),
        status: f.status,
      })),
    ...(state?.plot_threads ?? [])
      .filter((t) => t.status !== "resolved")
      .map((t) => ({
        title: t.title,
        kind: "线索" as const,
        ageChapters: chapterIndex - (t.introduced_in ?? chapterIndex),
        status: t.status,
      })),
  ]
    .filter((entry) => entry.ageChapters >= minAge)
    .sort((a, b) => b.ageChapters - a.ageChapters)
    .slice(0, limit);
}
