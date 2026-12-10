import { formatVolumeArc } from "@/lib/agent/volumePlan";
import type { ChapterContext } from "@/lib/agent/chapterContext";
import type { CriticIssue } from "@/lib/agent/contracts";
import type { OpenExpectation } from "@/lib/agent/openExpectations";
import type { ChatMessage } from "@/lib/llm/client";
import type { ChapterRevisionOperation } from "@/lib/validation/schemas";
import { PROMPT_SAFETY_PREAMBLE, wrap, wrapOr } from "@/lib/llm/promptSafety";
import { HUMANIZE_OPERATION_GUIDE, HUMAN_STYLE_DIRECTIVE } from "@/lib/llm/prompts/humanStyle";

export interface MacroRevisionFeedback {
  macroScore: number;
  threshold: number;
  summary: string;
  weakDimensions: Array<{ key: string; score: number; evidence: string }>;
  openExpectations?: ReadonlyArray<OpenExpectation>;
}

export interface BuildChapterRevisionPromptInput {
  context: ChapterContext;
  chapterContent: string;
  issues: CriticIssue[];
  macroFeedback?: MacroRevisionFeedback;
  /** 深度结构重组授权：允许删减偏离主线的插叙、合并信息堆砌并重排中段/结尾骨架。 */
  structuralRewrite?: boolean;
  /** 目标字数：修订时防止篇幅过度膨胀或严重缩水。 */
  targetWordCount?: number;
}

export interface BuildLocalChapterRevisionPromptInput {
  context: ChapterContext;
  operation: ChapterRevisionOperation;
  selectedText: string;
  beforeContext: string;
  afterContext: string;
  title: string;
}

const LOCAL_OPERATION_INSTRUCTIONS: Record<ChapterRevisionOperation, string> = {
  custom: '', // placeholder — custom instruction uses buildInstructionRevisionPrompt instead
  polish: "润色选中段落：改善节奏、句式和质感，保留原意、信息量和人物行动。",
  humanize: "去 AI 味：识别并改掉模式化续写痕迹，让选中段落更像真实作者写出的小说片段；保留剧情事实、人物动作、信息量和前后文衔接。",
  expand: "扩写选中段落：补足动作、心理、环境或因果，使段落更饱满，但不要改变剧情结果。",
  shorten: "缩写选中段落：压缩冗余表达，保留必要信息、人物动机和情绪转折。",
  dialogue: "改对白：强化人物口吻、潜台词和对话推进，减少解释性旁白。",
  intensify_conflict: "增强冲突：提高阻力、选择压力或情绪对抗，但不得引入无铺垫的新设定。",
  continue: "续写选中段落：承接选中段落继续推进一小段，只输出新增/改写后的局部正文。",
};

export function buildChapterRevisionPrompt(input: BuildChapterRevisionPromptInput): ChatMessage[] {
  const { context, chapterContent, issues, macroFeedback, structuralRewrite, targetWordCount } = input;
  const bible = context.bible;
  const protagonist = bible.characters.find((c) => c.role === "protagonist");
  const previousContext = context.previousSummaries.map((s) => wrap(s.summary, "previous_summary")).join("\n\n");
  const issueText = issues.map((issue, index) => {
    const suggestion = issue.suggestion ? `\n  建议：${wrap(issue.suggestion, "critic_suggestion")}` : "";
    return `${index + 1}. [${issue.severity}/${issue.type}] ${wrap(issue.description, "critic_issue")}${suggestion}`;
  }).join("\n");

  // Countable issue types need concrete mechanics, otherwise the model "acknowledges"
  // the note without measurably changing the prose. Mirror the critic's signals.
  const issueTypes = new Set(issues.map((issue) => issue.type));
  const typeGuidance: string[] = [];
  if (issueTypes.has("prose_quality")) {
    typeGuidance.push('- 修 prose_quality：打散句首重复（改写相邻段落的起始结构，别再用同一主语+动词开头）、拆掉三连排比/列举（改写成带动作或细节的句子，不要"一个…一种…一道…"）、删聊天机器人套话（"如果你愿意""可以认为""值得注意的是"等）。保留剧情事实与信息量。');
  }
  if (issueTypes.has("logic_chain")) {
    typeGuidance.push("- 修 logic_chain：明确允许删减脱离主线的插叙/追述、合并松散的信息堆砌段落、重写中段或结尾的因果与空间衔接，不必逐段保留旧骨架；补全「目标 → 阻碍 → 行动 → 空间/动作过渡 → 可记录结果」主链，只能使用已确立的设定。");
  }
  if (structuralRewrite) {
    typeGuidance.push("- 结构重组授权（深度返工）：上一轮常规润色未能消除阻塞问题。现在授权你直接重组问题段落与结尾骨架、调整事件顺序、删掉跑题枝蔓并补齐空间位置与因果链，严禁只换同义词或微调语序。");
  }
  if (macroFeedback) {
    typeGuidance.push("- 修宏观结构循环（LLM Judge 拦截）：打断「再探一次—半个答案—收好—大事再说」的拖延闭环。本章必须把至少一条悬置线索推进到实质兑现或不可逆代价（控制权/关系/秘密暴露/物理危机落地），不能只留下更大疑问或收好线索待用；同时严格维持既有事实一致性。");
  }
  const typeGuidanceText = typeGuidance.length > 0 ? `\n\n针对性修订指引（按命中的问题类型）：\n${typeGuidance.join("\n")}` : "";

  const macroSection = macroFeedback
    ? `\n\n宏观结构审稿意见（LLM Judge 均分 ${macroFeedback.macroScore}/10 < 阈值 ${macroFeedback.threshold}）：\n总评：${wrap(macroFeedback.summary, "critic_issue")}${
      macroFeedback.weakDimensions.length > 0
        ? `\n待改进维度：\n${macroFeedback.weakDimensions.map((d) => `- ${d.key}（${d.score}/10）：${wrap(d.evidence, "critic_issue")}`).join("\n")}`
        : ""
    }${
      (macroFeedback.openExpectations ?? []).length > 0
        ? `\n长期悬置线索（请在本章切实推进或兑现其中至少一条）：\n${macroFeedback.openExpectations!.slice(0, 5).map((e) => `- [${e.kind}]「${wrap(e.title, "plot_thread")}」（已悬置 ${e.ageChapters} 章，${e.status}）`).join("\n")}`
        : ""
    }`
    : "";

  const wordCapRule = targetWordCount && targetWordCount > 0
    ? `\n- 篇幅控制：修订后正文控制在 ${Math.max(1200, Math.round(targetWordCount * 0.75))}–${Math.round(targetWordCount * 1.2)} 字之间；若原候选稿超过 ${Math.round(targetWordCount * 1.2)} 字，必须主动压缩冗余铺陈、重复对话和枝蔓信息。`
    : "";

  return [
    {
      role: "system",
      content: `你是中文长篇小说修订助手。你的任务是按照审校意见修订候选稿。

${PROMPT_SAFETY_PREAMBLE}

${HUMAN_STYLE_DIRECTIVE}

硬规则：
- 只输出修订后的章节正文，不要 Markdown 标题，不要解释。
- 优先修复审校意见中的 major / critical 问题。
- 保留原候选稿中可用的剧情与核心事实，不要改写成无关故事；但发现结构断裂、插叙跑题或冗余堆砌时，可大胆删改重排。
- 不得违反 Story Bible、世界规则、人物动机和前文摘要。
- 修订必须彻底：修复一个问题时不要引入新矛盾，也不要留下原问题换个说法的残留。
- 修订时同样要符合"人工痕迹要求"——审校意见的"语言生硬"类问题往往就是 AI 痕迹问题。${wordCapRule}
- 避免裸露、色情、违反中国法律的内容。${typeGuidanceText}`,
    },
    {
      role: "user",
      content: `${formatVolumeArc(context.volumeArc)}\n\n小说标题：${wrap(bible.meta.suggested_title, "outline_title")}
章节：第 ${context.outline.chapterIndex} 章《${wrap(context.outline.title, "chapter_title")}》

章节大纲：
${context.outline.summary ? wrap(context.outline.summary, "outline_summary") : "本章未预设大纲，请基于前文摘要推进。"}

近 ${context.previousSummaries.length} 章摘要：
${previousContext.trim() || "无"}

主角：
- 姓名：${wrapOr(protagonist?.name, "character_name", "主角")}
- 性格：${wrapOr(protagonist?.personality, "character_personality", "待定")}
- 动机：${wrapOr(protagonist?.motivation, "character_motivation", "待定")}

世界观：
${wrap(bible.world.setting_summary, "world_setting")}

世界规则：
${bible.world.rules.map((rule) => `- ${wrap(rule, "world_rule")}`).join("\n")}

审校意见：
${issueText || "无"}${macroSection}

待修订候选稿：
${wrap(chapterContent.slice(0, 12000), "chapter_content")}

现在输出修订后的章节正文。`,
    },
  ];
}

export function buildLocalChapterRevisionPrompt(input: BuildLocalChapterRevisionPromptInput): ChatMessage[] {
  const { context, operation, selectedText, beforeContext, afterContext, title } = input;
  const bible = context.bible;
  const protagonist = bible.characters.find((c) => c.role === "protagonist");
  const instruction = LOCAL_OPERATION_INSTRUCTIONS[operation];

  return [
    {
      role: "system",
      content: `你是中文长篇小说局部改写助手。你的任务是只处理用户选中的正文片段。

${PROMPT_SAFETY_PREAMBLE}

${HUMAN_STYLE_DIRECTIVE}

硬规则：
- 只返回改写后的局部正文，不要 Markdown 标题，不要解释，不要输出前后文。
- 必须严格执行本次操作：${instruction}
- ${operation === "humanize" ? "改写前先在内部检查 AI 痕迹，最终只输出去 AI 味后的正文，不要列出检查过程。" : "保持局部改写范围清晰。"}
- 改写必须能无缝替换原选区，和前后文自然衔接。
- 不得改变已确立的 Story Bible、世界规则、人物动机和时间线。
- 不得擅自扩展到整章重写；除 continue 外，不要续写选区之后的新剧情。
- 避免裸露、色情、违反中国法律的内容。`,
    },
    {
      role: "user",
      content: `小说标题：${wrap(bible.meta.suggested_title, "outline_title")}
章节：第 ${context.outline.chapterIndex} 章《${wrap(title || context.outline.title, "chapter_title")}》
操作：${operation}
操作说明：${instruction}
${operation === "humanize" ? `\n${HUMANIZE_OPERATION_GUIDE}\n` : ""}

章节大纲：
${context.outline.summary ? wrap(context.outline.summary, "outline_summary") : "本章未预设大纲，请基于前后文推进。"}

主角：
- 姓名：${wrapOr(protagonist?.name, "character_name", "主角")}
- 性格：${wrapOr(protagonist?.personality, "character_personality", "待定")}
- 动机：${wrapOr(protagonist?.motivation, "character_motivation", "待定")}

世界规则：
${bible.world.rules.map((rule) => `- ${wrap(rule, "world_rule")}`).join("\n")}

选区前文：
${beforeContext.trim() ? wrap(beforeContext, "chapter_content") : "无"}

待改写选区：
${wrap(selectedText, "chapter_content")}

选区后文：
${afterContext.trim() ? wrap(afterContext, "chapter_content") : "无"}

现在只输出改写后的局部正文。`,
    },
  ];
}

export function buildInstructionRevisionPrompt(input: Omit<BuildLocalChapterRevisionPromptInput, 'operation'> & { instruction: string }): ChatMessage[] {
  const { context, instruction, selectedText, beforeContext, afterContext, title } = input;
  const bible = context.bible;
  const protagonist = bible.characters.find((c) => c.role === "protagonist");

  return [
    {
      role: "system",
      content: `你是中文长篇小说局部改写助手。你的任务是按用户的具体指令处理选中的正文片段。

${PROMPT_SAFETY_PREAMBLE}

${HUMAN_STYLE_DIRECTIVE}

硬规则：
- 只返回改写后的局部正文，不要 Markdown 标题，不要解释，不要输出前后文。
- 严格按照用户指令执行，不要自作主张扩展修改范围。
- 改写必须能无缝替换原选区，和前后文自然衔接。
- 不得改变已确立的 Story Bible、世界规则、人物动机和时间线。
- 不得擅自扩展到整章重写；不要续写选区之后的新剧情。
- 避免裸露、色情、违反中国法律的内容。`,
    },
    {
      role: "user",
      content: `小说标题：${wrap(bible.meta.suggested_title, "outline_title")}
章节：第 ${context.outline.chapterIndex} 章《${wrap(title || context.outline.title, "chapter_title")}》

用户指令：
${instruction}

章节大纲：
${context.outline.summary ? wrap(context.outline.summary, "outline_summary") : "本章未预设大纲，请基于前后文推进。"}

主角：
- 姓名：${wrapOr(protagonist?.name, "character_name", "主角")}
- 性格：${wrapOr(protagonist?.personality, "character_personality", "待定")}
- 动机：${wrapOr(protagonist?.motivation, "character_motivation", "待定")}

世界规则：
${bible.world.rules.map((rule) => `- ${wrap(rule, "world_rule")}`).join("\n")}

选区前文：
${beforeContext.trim() ? wrap(beforeContext, "chapter_content") : "无"}

待改写选区：
${wrap(selectedText, "chapter_content")}

选区后文：
${afterContext.trim() ? wrap(afterContext, "chapter_content") : "无"}

现在只输出改写后的局部正文。`,
    },
  ];
}

export interface BuildFullChapterReworkPromptInput {
  context: ChapterContext;
  chapterContent: string;
  instruction: string;
}

/**
 * Full-chapter rewrite prompt driven by a user's one-sentence natural-language
 * acceptance feedback while preserving Bible continuity and prior context.
 */
export function buildFullChapterReworkPrompt(input: BuildFullChapterReworkPromptInput): ChatMessage[] {
  const { context, chapterContent, instruction } = input;
  const bible = context.bible;
  const protagonist = bible.characters.find((c) => c.role === "protagonist");
  const previousContext = context.previousSummaries
    .map((s) => wrap(s.summary, "previous_summary"))
    .join("\n\n");

  return [
    {
      role: "system",
      content: `你是中文长篇小说精修与返工助手。用户正在验收成书，并给出了一句自然语言返工指令。你的任务是按用户指令精修或重写整章正文。

${PROMPT_SAFETY_PREAMBLE}

${HUMAN_STYLE_DIRECTIVE}

硬规则：
- 只输出修改后的完整章节正文，不要 Markdown 标题，不要开场白、说明或后记。
- 严格落实用户的修改意见，把改动写进具体的动作、对话、因果与情绪转折中。
- 除用户指令明确要求调整的部分外，尽量保留原章可用的设定细节与衔接信息，不要无故破坏前后文连贯。
- 不得违反 Story Bible、世界规则、人物性格与前文已确立的事实。
- 避免裸露、色情、违反中国法律的内容。`,
    },
    {
      role: "user",
      content: `${formatVolumeArc(context.volumeArc)}\n\n小说标题：${wrap(bible.meta.suggested_title, "outline_title")}
章节：第 ${context.outline.chapterIndex} 章《${wrap(context.outline.title, "chapter_title")}》

用户返工指令：
${wrap(instruction, "user_query")}

章节大纲：
${context.outline.summary ? wrap(context.outline.summary, "outline_summary") : "本章未预设大纲，请基于前文摘要推进。"}

近 ${context.previousSummaries.length} 章摘要：
${previousContext.trim() || "无"}

主角：
- 姓名：${wrapOr(protagonist?.name, "character_name", "主角")}
- 性格：${wrapOr(protagonist?.personality, "character_personality", "待定")}
- 动机：${wrapOr(protagonist?.motivation, "character_motivation", "待定")}

世界规则：
${bible.world.rules.map((rule) => `- ${wrap(rule, "world_rule")}`).join("\n")}

当前章节原文：
${wrap(chapterContent.slice(0, 14000), "chapter_content")}

现在请按用户返工指令输出修改后的完整章节正文。`,
    },
  ];
}
