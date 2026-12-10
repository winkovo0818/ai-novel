export type AutopilotTierKey = "short" | "medium" | "long";

export interface AutopilotRecentRun {
  novel_id: string;
  novel_title: string;
  status: string;
  current_chapter: number;
  target_total_chapters: number;
  updated_at: string;
}

export type AutopilotGenreMain = "web" | "literary" | "script" | "fanfic" | "shortstory";

export interface AutopilotTierSpec {
  key: AutopilotTierKey;
  label: string;
  badge: string;
  description: string;
  chapters: number;
  defaultCostCapCny: number;
  estimatedCostRangeCny: string;
  continuous: boolean;
  planningWindow: number;
  profileLength: "short" | "mid" | "long";
}

export const AUTOPILOT_TIERS: Record<AutopilotTierKey, AutopilotTierSpec> = {
  short: {
    key: "short",
    label: "试读短篇",
    badge: "推荐尝鲜",
    description: "10 章完整起承转合，快速验证题材手感与成书质量。",
    chapters: 10,
    defaultCostCapCny: 15,
    estimatedCostRangeCny: "¥3–¥8",
    continuous: false,
    planningWindow: 10,
    profileLength: "short",
  },
  medium: {
    key: "medium",
    label: "中篇连载",
    badge: "紧凑故事",
    description: "30 章多轮伏笔与分卷推进，适合紧凑爽文与悬疑故事。",
    chapters: 30,
    defaultCostCapCny: 40,
    estimatedCostRangeCny: "¥10–¥25",
    continuous: false,
    planningWindow: 10,
    profileLength: "mid",
  },
  long: {
    key: "long",
    label: "长篇连载",
    badge: "滚动分卷",
    description: "100 章滚动分卷规划，自动维护角色、时间线与长期记忆。",
    chapters: 100,
    defaultCostCapCny: 120,
    estimatedCostRangeCny: "¥35–¥90",
    continuous: true,
    planningWindow: 10,
    profileLength: "long",
  },
};

export const AUTOPILOT_TIER_LIST: ReadonlyArray<AutopilotTierSpec> = [
  AUTOPILOT_TIERS.short,
  AUTOPILOT_TIERS.medium,
  AUTOPILOT_TIERS.long,
];

export interface AutopilotIdeaExample {
  id: string;
  label: string;
  genre_main: AutopilotGenreMain;
  genre_sub: string;
  idea: string;
}

export const AUTOPILOT_IDEA_EXAMPLES: ReadonlyArray<AutopilotIdeaExample> = [
  {
    id: "xuanhuan-sword",
    label: "玄幻 · 火房觉醒",
    genre_main: "web",
    genre_sub: "玄幻逆袭",
    idea: "被贬入宗门火房打杂的少年沈言，在雨夜劈柴时意外唤醒寄宿腕骨中的上古剑魂。为了在三日后的外门大比保命，他只能一边装蠢躲避执事刁难，一边顺着剑魂线索查清十年前父母失踪的旧案。",
  },
  {
    id: "scifi-clockmaker",
    label: "科幻悬疑 · 停摆城市",
    genre_main: "web",
    genre_sub: "科幻悬疑",
    idea: "高武近未来城市里，一名靠修机械表续命的年轻表匠发现，整座城市的居民每天夜里都会集体丢失十七分钟记忆。每修好一只老式怀表，他就能多看清一段被篡改的公共历史。",
  },
  {
    id: "literary-factory",
    label: "现实情感 · 旧厂回声",
    genre_main: "literary",
    genre_sub: "现实群像",
    idea: "九十年代末东北老工业区拆迁前夕，退休质检员周桂兰坚持找回丢失二十年的搪瓷茶缸。随着几家旧邻陆续现身，茶缸底部刻着的匿名编号把三代人沉默多年的秘密重新翻开。",
  },
];

export const AUTOPILOT_GENRE_OPTIONS: ReadonlyArray<{
  value: AutopilotGenreMain;
  label: string;
  subPresets: ReadonlyArray<string>;
}> = [
  { value: "web", label: "网文连载", subPresets: ["都市脑洞", "玄幻逆袭", "科幻悬疑", "古言权谋"] },
  { value: "literary", label: "严肃文学", subPresets: ["现实群像", "家庭代际", "时代浮沉"] },
  { value: "script", label: "戏剧剧本", subPresets: ["强冲突悬疑", "双人对手戏", "高概念单元"] },
  { value: "fanfic", label: "同人延展", subPresets: ["经典补完", "命运改写", "平行时空"] },
  { value: "shortstory", label: "短篇故事集", subPresets: ["社会派推理", "微科幻", "冷峻反转"] },
];
