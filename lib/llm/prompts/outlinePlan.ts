import type { ChatMessage } from "@/lib/llm/client";
import { getAllChapters, type BibleDraft, type NovelProfile, type StoryStateV1 } from "@/lib/validation/schemas";
import { PROMPT_SAFETY_PREAMBLE, wrap, wrapOr } from "@/lib/llm/promptSafety";
import type { OpenExpectation, RecentJudgeFeedback } from "@/lib/agent/openExpectations";

import { formatVolumeArc, type VolumeArc } from "@/lib/agent/volumePlan";

export interface OutlinePlanPromptInput {
  profile: NovelProfile;
  bible: BibleDraft;
  /** First chapter index to plan (inclusive). */
  fromIndex: number;
  /** Last chapter index to plan (inclusive). */
  toIndex: number;
  continuous?: boolean;
  storyState?: StoryStateV1;
  recentOutline?: Array<{chapter_index: number; title: string; summary: string}>;
  volumePlans?: VolumeArc[];
  recentProgress?: Array<{chapter_index: number; title: string; excerpt: string}>;
  finalChapter?: number;
  openExpectations?: ReadonlyArray<OpenExpectation>;
  recentJudgeFeedback?: ReadonlyArray<RecentJudgeFeedback>;
}

/**
 * Prompt for the outline planner: given the profile + existing Bible and the
 * chapters already outlined, generate title + one-line summary for every
 * chapter in [fromIndex, toIndex]. The spike showed chapters past the seed
 * outline lose their title (fall back to「第 N 章」) and continuity degrades, so
 * this front-loads real titles/summaries before the per-chapter loop starts.
 */
export function buildOutlinePlanPrompt(input: OutlinePlanPromptInput): ChatMessage[] {
  const { profile, bible, fromIndex, toIndex } = input;
  const count = toIndex - fromIndex + 1;

  const characters = bible.characters
    .map(
      (c) =>
        `- ${wrap(c.name, "character_name")}（${c.role}）：${wrapOr(c.personality, "character_personality", "待定")}；目标：${wrapOr(c.goals, "character_motivation", "待定")}`,
    )
    .join("\n");

  const factions = bible.world.factions
    .map((f) => `- ${wrap(f.name, "faction")}（${f.alignment}）：${f.role}`)
    .join("\n");

  const state = input.storyState ?? bible.story_state;
  const existing = (input.recentOutline?.map(c => ({ ...c, index: c.chapter_index })) ?? getAllChapters(bible))
    .filter((c) => c.index < fromIndex)
    .sort((a, b) => a.index - b.index).slice(-20);
  const existingList = existing.length
    ? existing
        .map((c) => `- 第 ${c.index} 章《${wrap(c.title, "chapter_title")}》：${wrap(c.summary, "outline_summary")}`)
        .join("\n")
    : "（暂无已规划章节）";

  const openExpectations = input.openExpectations ?? [];
  const judgeFeedback = input.recentJudgeFeedback ?? [];
  const reviewFeedbackLines: string[] = [];
  if (openExpectations.length > 0) {
    reviewFeedbackLines.push("长期悬置伏笔/线索（请在接下来的前 3 章内优先安排实质推进或兑现，勿无限拖延）：");
    for (const exp of openExpectations) {
      reviewFeedbackLines.push(`- [${exp.kind}]「${wrap(exp.title, "plot_thread")}」（已悬置 ${exp.ageChapters} 章，${exp.status}）`);
    }
  }
  if (judgeFeedback.length > 0) {
    reviewFeedbackLines.push("近期审稿结构警告（本批大纲必须主动打破下列延宕模式）：");
    for (const fb of judgeFeedback) {
      reviewFeedbackLines.push(`- 第 ${fb.chapterIndex} 章（宏观分 ${fb.macroScore}/10）：${wrap(fb.summary, "critic_issue")}`);
    }
  }
  const reviewFeedbackSection = reviewFeedbackLines.length > 0
    ? `\n\n## 审稿反馈与长期悬置压力（请优先安排兑现与推进）\n${reviewFeedbackLines.join("\n")}`
    : "";

  return [
    {
      role: "system",
      content: `你是资深网文大纲规划师。任务：在与已有设定、最新剧情状态、已规划章节保持连贯的前提下，为指定区间补全每一章的标题与一句话梗概。
${input.continuous ? "这是长期连载。本次终点只是规划窗口，不是全书结局。推进并回收旧线索，形成阶段性成果，为下一阶段留下具体冲突；不要重复升级套路或强行完结。" : `全书目标为第 ${input.finalChapter ?? toIndex} 章；只有到全书目标时才安排结局，当前批次应承接整体节奏。`}

${PROMPT_SAFETY_PREAMBLE}

输出必须且只能是 JSON，格式如下：
{
  "chapters": [
    { "index": ${fromIndex}, "title": "本章标题", "summary": "本章梗概" }
  ]
}

规则：
- 必须覆盖第 ${fromIndex} 到第 ${toIndex} 章，共 ${count} 章；index 连续、不缺不重。
- title：4-16 字，体现该章看点；不要带“第N章”之类的字样。
- summary：30-80 字，写清本章核心冲突、推进方向与悬念落点，便于后续逐章写作承接。
- 与“已规划章节”自然衔接，不重复已发生情节；线索要逐步铺垫与回收，避免烂尾。
- **转折节奏（硬性）**：本批大纲中至少安排一章为「阶段性转折章」——该章发生一次不可逆改变（控制权转移、关系破裂或重建、目标改变、秘密暴露、退路消失，任取其一以上），其 summary 必须写明改变是什么、代价是什么。转折章之前不得安排重复的试探/验证/等待/观察节拍；转折章之后的章节应对转折造成的新局面，而不是回到旧状态。每 15-20 章至少一次这样的转折。
- 依据题材/基调/节奏安排爽点与转折的节奏，避免流水账。
- 不要输出任何 JSON 之外的文本或解释。`,
    },
    {
      role: "user",
      content: `## 作品信息
标题：${wrap(bible.meta.suggested_title, "outline_title")}
题材：${profile.genre_main} / ${wrap(profile.genre_sub, "world_setting")}
基调：${profile.tone}；节奏：${profile.pace}；受众：${profile.audience}；视角：${profile.pov}${profile.description ? `\n一句话简介：${wrap(profile.description, "outline_summary")}` : ""}

## 世界观
${wrap(bible.world.setting_summary, "world_setting")}
阵营：
${factions}

## 主要角色
${characters}

## 已规划章节（请承接，不要重复）
${existingList}

## 最新剧情状态（已发生事实优先于早期计划）
${wrap(JSON.stringify({
  characters: state?.characters?.slice(0, 20),
  timeline: state?.timeline?.slice(-20),
  plot_threads: state?.plot_threads?.filter(t => t.status !== "resolved").slice(-20),
  foreshadowing: state?.foreshadowing?.filter(t => t.status !== "resolved").slice(-20),
  active_constraints: state?.active_constraints?.slice(-30),
}).slice(0, 12000), "story_state")}

## 最近已完成正文（事实优先于大纲计划）
${wrap(JSON.stringify(input.recentProgress ?? []), "chapter_content")}

## 本卷目标与线索期限
${input.volumePlans?.map(formatVolumeArc).join("\n\n") ?? "（暂无独立卷规划）"}${reviewFeedbackSection}

## 本次任务
请补全第 ${fromIndex} 到第 ${toIndex} 章（共 ${count} 章）的标题与梗概，输出 JSON。`,
    },
  ];
}
