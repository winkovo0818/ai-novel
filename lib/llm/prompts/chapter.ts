import { formatVolumeArc } from "@/lib/agent/volumePlan";
import type { ChatMessage } from "@/lib/llm/client";
import type { NovelProfile } from "@/lib/validation/schemas";
import type { ChapterContext } from "@/lib/agent/chapterContext";
import type { GenerationPolicy } from "@/lib/llm/generationPolicy";
import { PROMPT_SAFETY_PREAMBLE, wrap, wrapOr } from "@/lib/llm/promptSafety";
import { HUMAN_STYLE_DIRECTIVE, WRITER_SELF_REVISION_DIRECTIVE } from "@/lib/llm/prompts/humanStyle";

export interface ChapterPromptInput {
  context: ChapterContext;
  profile: NovelProfile;
  existingContent?: string;
  generationPolicy?: GenerationPolicy;
  /** G4：近期章节过度重复的表达，注入写手 prompt 禁止原样复用。 */
  overusedPhrases?: Array<{ phrase: string; count: number; chapters: number }>;
}

function buildStoryStateSection(context: ChapterContext): string {
  if (!context.storyState) return "";
  const lines: string[] = ["\n当前运行时状态（必须保持连贯）：\n"];

  if (context.storyState.characters && context.storyState.characters.length > 0) {
    lines.push("角色当前状态：");
    for (const char of context.storyState.characters) {
      const parts: string[] = [];
      if (char.current_location) parts.push(`位置：${wrap(char.current_location, "story_state")}`);
      if (char.current_goal) parts.push(`目标：${wrap(char.current_goal, "story_state")}`);
      if (char.emotional_state) parts.push(`情绪：${wrap(char.emotional_state, "story_state")}`);
      if (char.known_secrets && char.known_secrets.length > 0) parts.push(`已知秘密：${char.known_secrets.map((s) => wrap(s, "story_state")).join("、")}`);
      if (char.relationship_notes && char.relationship_notes.length > 0) parts.push(`关系：${char.relationship_notes.map((r) => wrap(r, "story_state")).join("、")}`);
      lines.push(`- ${wrap(char.name, "character_name")}：${parts.join("；")}`);
    }
  }

  if (context.storyState.plot_threads && context.storyState.plot_threads.length > 0) {
    lines.push("\n活跃线索：");
    for (const thread of context.storyState.plot_threads) {
      lines.push(`- ${wrap(thread.title, "plot_thread")}（${thread.status}）${thread.notes ? "：" + wrap(thread.notes, "plot_thread") : ""}`);
    }
  }

  // 未回收伏笔：让 writer 知道有哪些已埋但未揭穿的伏笔，适时强化或推进——防伏笔悬置
  // （如追踪符第2章埋下后多章不提，读者忘了）。只列 planted/reinforced，revealed/resolved 不再提示。
  const openForeshadowing = context.storyState.foreshadowing?.filter((f) => f.status === "planted" || f.status === "reinforced") ?? [];
  if (openForeshadowing.length > 0) {
    lines.push("\n未回收伏笔（适时强化或推进，不要让读者遗忘）：");
    for (const f of openForeshadowing) {
      lines.push(`- ${wrap(f.clue, "plot_thread")}（第 ${f.introduced_in ?? "?"} 章埋，${f.status === "reinforced" ? "已强化" : "待推进"}${f.payoff_hint ? "；回收提示：" + wrap(f.payoff_hint, "plot_thread") : ""}）`);
    }
  }

  if (context.storyState.timeline && context.storyState.timeline.length > 0) {
    const lastEvent = context.storyState.timeline[context.storyState.timeline.length - 1];
    lines.push(`\n最新时间线事件（第 ${lastEvent.chapter_index} 章）：${wrap(lastEvent.event, "story_state")}${lastEvent.impact ? "；影响：" + wrap(lastEvent.impact, "story_state") : ""}`);
  }

  // P3-4.1 活跃约束清单：注入跨章必须遵守的既定事实，防"本章违背前文设定"。
  if (context.storyState.active_constraints && context.storyState.active_constraints.length > 0) {
    lines.push("\n既定事实（必须遵守，本章不得违反；违反即连贯性硬伤）：");
    for (const c of context.storyState.active_constraints) {
      lines.push(`- ${wrap(c.fact, "story_state")}（第 ${c.established_in} 章确立${c.validity === "until_revealed" ? "，待揭示" : ""}）`);
    }
  }

  return lines.join("\n");
}

function buildContinuityTargetSection(context: ChapterContext, isMystery: boolean): string {
  const lastSummary = context.previousSummaries.at(-1);
  const state = context.storyState;
  const latestTimelineEvent = state?.timeline?.at(-1);
  const activeThreads = state?.plot_threads
    ?.filter((thread) => thread.status !== "resolved")
    .map((thread) => `${wrap(thread.title, "plot_thread")}${thread.notes ? "：" + wrap(thread.notes, "plot_thread") : ""}`)
    .slice(0, 3);
  const currentGoals = state?.characters
    ?.filter((character) => character.current_goal)
    .map((character) => `${wrap(character.name, "character_name")}：${wrap(character.current_goal ?? "", "story_state")}`)
    .slice(0, 3);

  const actionLine = isMystery
    ? "- 调查/试探链：先想清\"目标 -> 阻碍 -> 调查/试探 -> 新线索或新疑点\"；正文里至少两处自然的\"为什么这样查 / 这条线索意味着什么 / 还有哪条路被堵了\"的因果句，避免主角凭直觉跳到结论。"
    : "- 行动链：先想清\"目标 -> 阻碍 -> 行动 -> 结果\"；正文里至少留下两处自然的因果/转折/代价句，让读者知道角色为什么这样做、付出了什么或换来了什么。";

  const hookLine = isMystery
    ? "- 悬疑因果钩示例（只学写法，不要照抄）：她没有立刻翻开档案。如果林砚还能看到这份档案，说明删档的人不怕他读到——危险的从来不是这一页，而是被故意留下的那一页。"
    : "- 因果钩示例（只学写法，不要照抄）：他没有扔掉木牌。扔掉太干净，孙奉会知道他已经看懂了。";

  const resultLine = isMystery
    ? "- 本章悬疑结果：结尾前必须落到一个可记录的认知变化：新线索、新疑点、被推翻的假设、被排除的嫌疑人、新的误导/伏笔确认 之一；不要一次揭穿核心谜底。"
    : "- 本章结果：结尾前必须产生一个可记录状态变化：新线索、关系变化、位置变化、道具归属、敌人反应、伤势/能力变化或世界规则确认。";

  // 章际承接：上一章结尾原文 + 摘要。关键是分清「上一章已完成」与「本章要推进」——
  // writer 看到"三步左转"易误以为是待写动作而重演，必须明确这是上一章已写完的落点，
  // 本章从这之后推进，不要重演已写过的动作。
  const prevEndingLine = lastSummary?.endingExcerpt
    ? `- 上一章结尾原文（这是上一章【已写完】的落点，本章必须从这之后推进新情节，不要重演/复述已写过的动作或对话）：\n${wrap(lastSummary.endingExcerpt, "previous_summary")}`
    : "";
  const prevResultLine = lastSummary
    ? `- 上一章结果：${wrap(lastSummary.summary, "previous_summary")}`
    : latestTimelineEvent
      ? `- 上一章结果：${wrap(latestTimelineEvent.event, "story_state")}`
      : "- 上一章结果：无前章；用第一章场面建立主角处境和即时压力。";

  const lines = [
    "本章隐形计划（只在内部使用，不要输出提纲）：",
    prevResultLine,
    ...(prevEndingLine ? [prevEndingLine] : []),
    `- 当前目标：${currentGoals && currentGoals.length > 0 ? currentGoals.join("；") : "从主角动机和章节大纲中推出一个当场目标。"}`,
    `- 当前阻碍：${activeThreads && activeThreads.length > 0 ? activeThreads.join("；") : "用章节大纲、反派压力或世界规则制造阻碍。"}`,
    actionLine,
    hookLine,
    resultLine,
  ];

  if (isMystery) {
    lines.push("- 信息分层：在内部明确区分\"已知 / 未知 / 误导\"三类信息；正文里读者要能感觉到主角的判断属于哪一类，不要写成全知。");
  }

  return lines.join("\n");
}

/**
 * 正面文风锚定片段。2.2：模型从 1 个好例子学到的文风 > N 条抽象规则。
 * 针对实测短板（句首反复"沈言"、AI 高频词、破折号）——范文刻意示范换主语、
 * 省主语、动作承接、具体物象，让模型有具体靶子模仿。只学文风，不抄情节/角色名。
 */
const STYLE_REFERENCE = `文风参照片段（只学叙事密度与句式，勿抄情节/角色/地名）：\n灶火暗了。柴烟顺着破瓦缝钻出去，像一条灰蛇。\n他没抬头。湿柴塞进火膛的动作很慢，慢到能听见执事在门外的脚步。\n“又在磨蹭。”\n脚步近了。门板被一脚踹开，冷雨卷进来，火苗伏低。\n孙奉把黑牌摔到脚边。考核的事，三天后。\n那道符线是回屋后才敢看的。泥水渗进牌纹，亮了半息，朝后山裂井的方向爬。`;

export function buildChapterPrompt(input: ChapterPromptInput): ChatMessage[] {
  const { context, profile, existingContent, generationPolicy, overusedPhrases } = input;
  const bible = context.bible;
  const protagonist = bible.characters.find((c) => c.role === "protagonist");
  const chapterIndex = context.outline.chapterIndex;
  const previousContext = context.previousSummaries.map((s) => wrap(s.summary, "previous_summary")).join("\n\n");

  const isMystery = generationPolicy?.isMystery ?? false;
  const storyStateSection = buildStoryStateSection(context);
  const continuityTargetSection = buildContinuityTargetSection(context, isMystery);

  const tieredSummarySection: string[] = [];
  if (context.novelSummary) {
    tieredSummarySection.push(`全书梗概：\n${wrap(context.novelSummary, "previous_summary")}`);
  }
  if (context.volumeSummary) {
    tieredSummarySection.push(`当前卷摘要：\n${wrap(context.volumeSummary, "previous_summary")}`);
  }
  if (context.priorVolumeSummaries) {
    tieredSummarySection.push(`前序各卷摘要（已完成的卷，用于长程连贯，不要复述）：\n${wrap(context.priorVolumeSummaries, "previous_summary")}`);
  }
  const tieredSummaryText = tieredSummarySection.length > 0
    ? `\n${tieredSummarySection.join("\n\n")}\n`
    : "";

  const memorySection = context.retrievedMemories.length > 0
    ? `相关历史片段（仅用于参考，不要直接复述）：\n${context.retrievedMemories.map((m) => `- [来源：${m.source}] ${wrap(m.text, "memory_snippet")}`).join("\n")}\n`
    : context.retrievalStatus === "error"
      ? "\n⚠ 记忆检索服务异常，本章节无法参考历史片段。请勿编造早期细节，仅基于大纲和前文推进。\n"
      : context.retrievalStatus === "empty"
        ? "\n（本章节暂无检索到相关历史片段，请基于大纲和前文摘要推进，不要编造具体细节。）\n"
        : "";

  const policy = generationPolicy ?? {
    toneDirective: `保持 ${profile.tone} 调性`,
    paceDirective: `保持 ${profile.pace} 节奏`,
    freedomDirective: "",
    audienceDirective: "",
    povDirective: `保持 ${profile.pov} 视角`,
    targetWordCount: profile.chapter_word_count,
    temperature: 0.8,
    topP: 0.95,
    frequencyPenalty: 0.5,
    presencePenalty: 0.3,
    genreDirective: "",
    isMystery: false,
  };

  const styleDirectives = [
    policy.povDirective,
    policy.toneDirective,
    policy.paceDirective,
    policy.freedomDirective,
    policy.audienceDirective,
    policy.genreDirective,
  ].filter(Boolean);

  const minWords = Math.max(1200, Math.round(policy.targetWordCount * 0.75));
  const maxWords = Math.round(policy.targetWordCount * 1.2);

  return [
    {
      role: "system",
      content: `你是中文长篇小说写作助手。任务是基于 Story Bible、卷纲和前文，起草章节正文。

${PROMPT_SAFETY_PREAMBLE}

${HUMAN_STYLE_DIRECTIVE}

${WRITER_SELF_REVISION_DIRECTIVE}

硬规则：
- 只输出正文，不要 Markdown 标题，不要解释。
- 不得违反世界规则和人物动机。
- 本章必须承接前文，不要重写已经发生过的剧情。**尤其不要重演上一章结尾已写完的动作/对话**（如上一章已写"他向左转"，本章不能再写"他数着步子，第一步第二步第三步左转"——那是上一章已完成的事）。本章从上一章落点之后推进新情节。
- 输出前先在内部规划“目标 -> 阻碍 -> 行动 -> 结果”，正文不要输出提纲，但必须让这条链能被读者读出来。
- 正文至少保留两个清晰因果钩：用角色目标、外部阻碍、选择代价或上一章结果解释关键行动；不要堆“因为所以”，要写成角色当场判断。
- 每章必须留下一个可被 Story State 记录的状态变化：新线索、关系变化、位置变化、道具归属、敌人反应、伤势/能力变化或世界规则确认。
- 若存在导师型/辅助型角色（器灵、剑魂、系统、老者等）：其指路必须不完整、有偏差或带代价，禁止逐步即时指令式解局。关键关口由主角基于自己**已建立的经验与资源**（多年生活技能、对场地/物资/人际的了解）判断、试错并解决；辅助角色的话只是有噪声的输入之一，可以有保留、可以说错、可以只给一半。主角的成功必须体现其自身判断，不能是听话照做的结果。
- 输出前在内部按 humanizer SKILL 的 5 类 29 种 AI 写作痕迹和“输出前自检并改稿”清单自查一次；发现套话、解释腔、聊天痕迹、Markdown 粗体/标题/列表、教程路标、旁白破折号、AI 高频词或工整排比就改掉，但不要输出检查过程。
- 减少模板化结尾和抽象情绪词；增加短句、打断式对白、具体身体动作和物件动作。
${styleDirectives.length > 0 ? `- ${styleDirectives.join("\n- ")}` : ""}
- 篇幅控制：目标字数约 ${policy.targetWordCount} 字，严格控制在 ${minWords}–${maxWords} 字区间内；完成核心目标与状态变化后干脆收尾，禁止超过 ${maxWords} 字、禁止为凑字数堆叠旁枝信息或重复对话。
- 避免裸露、色情、违反中国法律的内容。${(overusedPhrases ?? []).length > 0 ? `\n- 以下表达在近期章节已过度重复，本章禁止原样使用（写出它的变化，或完全绕开）：${(overusedPhrases ?? []).map((p) => `「${p.phrase}」（${p.count}章）`).join("、")}。同一意象可以有辨识度，但每次出现必须对应实质变化（指路/误导/暴露/损伤），不能只是紧张提示。` : ""}`,
    },
    {
      role: "user",
      content: `${formatVolumeArc(context.volumeArc)}\n\n小说标题：${wrap(bible.meta.suggested_title, "outline_title")}
章节：第 ${chapterIndex} 章《${wrap(context.outline.title, "chapter_title")}》

章节大纲：
${context.outline.summary ? wrap(context.outline.summary, "outline_summary") : (chapterIndex === 1 ? "按第一章节拍展开。" : "本章未预设大纲，请基于前文摘要推进新的冲突或发现。")}
${tieredSummaryText}
近 ${context.previousSummaries.length} 章摘要（用于直接承接）：
${previousContext.trim() || "无"}
${memorySection}
主角：
- 姓名：${wrapOr(protagonist?.name, "character_name", "主角")}
- 性格：${wrapOr(protagonist?.personality, "character_personality", "待定")}
- 动机：${wrapOr(protagonist?.motivation, "character_motivation", "待定")}

世界观：
${wrap(bible.world.setting_summary, "world_setting")}

世界规则：
${bible.world.rules.map((rule) => `- ${wrap(rule, "world_rule")}`).join("\n")}
${storyStateSection}

${continuityTargetSection}

${chapterIndex === 1 ? `第一章节拍：
${bible.first_chapter_beats.map((beat) => `${beat.beat}. ${wrap(beat.scene, "beat_scene")}：${wrap(beat.purpose, "beat_purpose")}`).join("\n")}` : context.beatSheet && context.beatSheet.beats.length > 0
      ? `本章节拍（按此推进）：\n${context.beatSheet.beats.map((b) => `${b.index}. ${wrap(b.description, "beat_description")}`).join("\n")}`
      : `本章写作要求：
- 以"章节大纲"为主，不套用第一章节拍。
- 承接近 ${context.previousSummaries.length} 章摘要，推进新的冲突或发现。
- 至少写出一个目标、一个阻碍、一个行动选择和一个结果。
- 保持章节结尾有继续阅读的牵引，但不要用模板化空话收尾。`}

已有正文（如有，续写并融合，不要重复）：
${existingContent?.trim() ? wrap(existingContent.trim(), "existing_content") : "无"}

${STYLE_REFERENCE}

现在开始输出章节正文。`,
    },
  ];
}
