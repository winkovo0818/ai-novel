import { z } from "zod";
import { prisma } from "@/lib/db";
import { kickInProcessWorker } from "@/lib/jobs/inProcessWorker";
import { getJobTypeConfig } from "@/lib/jobs/queue";
import { GenreMainEnum, NovelProfileSchema } from "@/lib/validation/schemas";
import {
  AUTOPILOT_TIERS,
  type AutopilotTierKey,
  type AutopilotTierSpec,
} from "./autopilotTiers";
import { AgentModelOverridesSchema, nextPlanningTarget } from "./generationPolicy";

export { AUTOPILOT_TIERS, type AutopilotTierKey, type AutopilotTierSpec };

export const AutopilotLaunchSchema = z.object({
  idea: z.string().trim().min(5, "想法请至少输入 5 个字").max(2000, "想法请控制在 2000 字以内"),
  tier: z.enum(["short", "medium", "long"]).default("short"),
  title: z.string().trim().min(1).max(60).optional(),
  cost_cap_cny: z.number().finite().positive("预算上限必须大于 0").max(10_000).optional(),
  genre_main: GenreMainEnum.default("web"),
  genre_sub: z.string().trim().min(1).max(40).default("都市脑洞"),
  model: z.string().trim().min(1).max(120).optional(),
  agent_models: AgentModelOverridesSchema.optional(),
  quality_floor: z.number().min(0).max(100).default(80),
  revision_rounds: z.number().int().min(0).max(4).default(2),
  judge_mode: z.enum(["off", "shadow", "enforce"]).default("shadow"),
  judge_macro_threshold: z.number().min(0).max(10).optional(),
  chapter_word_count: z.union([z.literal(2000), z.literal(3000), z.literal(5000)]).default(3000),
});

export type AutopilotLaunchInput = z.infer<typeof AutopilotLaunchSchema>;

export interface AutopilotLaunchResult {
  novel_id: string;
  run_id: string;
  title: string;
  tier: AutopilotTierKey;
  target_total_chapters: number;
  initial_horizon: number;
  cost_cap_cny: number;
  estimated_cost_range_cny: string;
}

export function derivePlaceholderTitle(idea: string): string {
  const cleaned = idea.replace(/\s+/g, " ").replace(/^[《「“"'#\-\s]+/, "").trim();
  const firstClause = cleaned.split(/[。！？!?\n，,;；》」”"']/)[0]?.trim() ?? "";
  const candidate = firstClause.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").slice(0, 18).trim();
  return candidate.length >= 2 ? candidate : "未命名创作";
}

/**
 * Create a Novel, an autonomous NovelGenerationRun, and the initial `bootstrap_novel`
 * job in one atomic transaction, then kick the in-process worker immediately.
 */
export async function startAutopilotNovel(
  userId: string,
  input: AutopilotLaunchInput,
): Promise<AutopilotLaunchResult> {
  const tierSpec = AUTOPILOT_TIERS[input.tier];
  const explicitTitle = input.title?.trim() ?? "";
  const initialTitle = explicitTitle || derivePlaceholderTitle(input.idea);
  const costCapCny = input.cost_cap_cny ?? tierSpec.defaultCostCapCny;
  const initialHorizon = tierSpec.continuous
    ? Math.min(tierSpec.chapters, nextPlanningTarget(0, tierSpec.planningWindow))
    : tierSpec.chapters;

  const profile = NovelProfileSchema.parse({
    genre_main: input.genre_main,
    genre_sub: input.genre_sub,
    description: input.idea.slice(0, 500),
    length: tierSpec.profileLength,
    chapter_word_count: input.chapter_word_count,
  });

  const { novel, run } = await prisma.$transaction(async (tx) => {
    const createdNovel = await tx.novel.create({
      data: {
        user_id: userId,
        title: initialTitle,
        profile,
      },
    });

    const createdRun = await tx.novelGenerationRun.create({
      data: {
        novel_id: createdNovel.id,
        user_id: userId,
        status: "planning",
        current_chapter: 0,
        total_chapters: initialHorizon,
        revision_rounds: input.revision_rounds,
        quality_floor: input.quality_floor,
        checkpoint_mode: "on_fail",
        cost_cap_cny: costCapCny,
        config: {
          source: "autopilot",
          autonomous_loop: true,
          idea: input.idea,
          tier: input.tier,
          custom_title: Boolean(explicitTitle),
          continuous: tierSpec.continuous,
          planning_window: tierSpec.planningWindow,
          ...(tierSpec.continuous ? { stop_after_chapter: tierSpec.chapters } : {}),
          max_state_changes: 30,
          judge_mode: input.judge_mode,
          ...(input.judge_macro_threshold != null ? { judge_macro_threshold: input.judge_macro_threshold } : {}),
          ...(input.model ? { model: input.model } : {}),
          ...(input.agent_models && Object.keys(input.agent_models).length > 0
            ? { agent_models: input.agent_models }
            : {}),
          self_heal_count: 0,
          flagged_chapters: [],
        },
      },
    });

    await tx.backgroundJob.create({
      data: {
        type: "bootstrap_novel",
        status: "pending",
        novel_id: createdNovel.id,
        priority: getJobTypeConfig("bootstrap_novel").defaultPriority,
        payload: {
          novel_id: createdNovel.id,
          run_id: createdRun.id,
          target_chapters: initialHorizon,
        },
      },
    });

    return { novel: createdNovel, run: createdRun };
  });

  kickInProcessWorker();

  return {
    novel_id: novel.id,
    run_id: run.id,
    title: novel.title,
    tier: input.tier,
    target_total_chapters: tierSpec.chapters,
    initial_horizon: initialHorizon,
    cost_cap_cny: costCapCny,
    estimated_cost_range_cny: tierSpec.estimatedCostRangeCny,
  };
}
