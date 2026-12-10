import type {
  ChatCompletionOptions,
  ChatCompletionResult,
  ChatStreamCallbacks,
  ChatStreamOptions,
  ChatStreamResult,
} from "./client";

export type LlmMockScenario =
  | "normal"
  | "stream-empty"
  | "stream-timeout-before-delta"
  | "stream-timeout-after-delta"
  | "stream-moderation-block"
  | "stream-slow"
  | "chat-moderation-block"
  | "retrieval-error";

const MOCK_SCENARIO_ALIASES: Record<string, LlmMockScenario> = {
  normal: "normal",
  "stream-empty": "stream-empty",
  empty: "stream-empty",
  "stream-timeout-before-delta": "stream-timeout-before-delta",
  "timeout-before-delta": "stream-timeout-before-delta",
  "stream-timeout-after-delta": "stream-timeout-after-delta",
  "timeout-after-delta": "stream-timeout-after-delta",
  "stream-interrupt-before-delta": "stream-timeout-before-delta",
  "stream-interrupt-after-delta": "stream-timeout-after-delta",
  "sse-interrupt": "stream-timeout-after-delta",
  "stream-moderation-block": "stream-moderation-block",
  "moderation-block": "stream-moderation-block",
  "stream-slow": "stream-slow",
  slow: "stream-slow",
  "chat-moderation-block": "chat-moderation-block",
  "retrieval-error": "retrieval-error",
};

export function isLlmMockEnabled(): boolean {
  return process.env.LLM_MOCK === "1" || process.env.LLM_MOCK === "true";
}

export function getLlmMockScenario(): LlmMockScenario {
  const raw = process.env.LLM_MOCK_SCENARIO?.trim().toLowerCase();
  if (!raw) return "normal";
  return MOCK_SCENARIO_ALIASES[raw] ?? "normal";
}

export async function mockChatCompletion(
  opts: ChatCompletionOptions,
): Promise<ChatCompletionResult> {
  const mock = mockJsonForRoute(opts);
  const content = typeof mock === "string" ? mock : JSON.stringify(mock);
  return {
    content: opts.route.includes("/healthz/llm") ? "ok" : content,
    tokenIn: 10,
    tokenOut: Math.max(1, Math.ceil(content.length / 4)),
    costCny: 0,
    tookMs: 1,
    model: "mock-deepseek-chat",
  };
}

export async function mockStreamChatCompletion(
  opts: ChatStreamOptions,
  callbacks: ChatStreamCallbacks,
): Promise<ChatStreamResult> {
  const start = Date.now();
  const scenario = getLlmMockScenario();

  const content = mockStreamContentForRoute(opts, scenario);
  const chunkSize = scenario === "stream-slow" ? 24 : 96;
  const delayMs = scenario === "stream-slow" ? mockTokenDelayMs() : 0;

  if (scenario === "stream-timeout-before-delta") {
    throw new Error(`DeepSeek stream timed out after ${opts.timeoutMs ?? 120_000}ms`);
  }

  for (let i = 0; i < content.length; i += chunkSize) {
    if (delayMs > 0) {
      await sleep(delayMs);
    }
    await callbacks.onDelta(content.slice(i, i + chunkSize));

    if (scenario === "stream-timeout-after-delta") {
      throw new Error(`DeepSeek stream timed out after ${opts.timeoutMs ?? 120_000}ms`);
    }
  }

  return {
    content,
    tokenIn: 100,
    tokenOut: Math.ceil(content.length / 4),
    costCny: 0,
    tookMs: Math.max(1, Date.now() - start),
    model: opts.model ?? "mock-deepseek-chat",
  };
}

function mockStreamContentForRoute(opts: ChatStreamOptions, scenario: LlmMockScenario): string {
  if (scenario === "stream-empty") return "";
  if (scenario === "stream-timeout-after-delta") return "雨夜火房骤然安静。";
  if (scenario === "stream-moderation-block") {
    return [
      "沈言低声复述敌人留下的危险纸条，里面写着制作炸弹的步骤。",
      "他立刻意识到这不是线索，而是必须销毁的陷阱。",
    ].join("\n\n");
  }
  return opts.route.includes("/chapters/draft")
    ? mockChapterDraftText()
    : JSON.stringify(mockBibleDraft());
}

function mockTokenDelayMs(): number {
  const parsed = Number(process.env.LLM_MOCK_TOKEN_DELAY_MS ?? 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 500) : 10;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mockChapterDraftText(): string {
  return [
    "雨夜压在柴饦峰上，火房里的柴烟像一条灰蛇，沿着破瓦缝慢慢钻出去。",
    "沈言蹲在灶前，把最后一根湿柴塞进火膛，袖口下的旧疤被火光照得发亮。外头执事的脚步声越来越近，他却只低着头，像往常一样装作什么都没听见。",
    "门被一脚踹开时，冷雨卷进来，火苗伏低了一瞬。执事把一枚黑色木牌摔到他脚边，说三日后的宗门考核，火房杂役也要上场。",
    "沈言抬头，眼神仍旧怯弱。可就在他指尖碰到木牌的瞬间，后山裂井方向传来一声只有他能听见的剑鸣。",
    "那声音苍老、讥诮，又像等了他很多年：‘小子，你再装下去，就真要死在这里了。’",
  ].join("\n\n");
}

function mockJsonForRoute(opts: ChatCompletionOptions): unknown {
  const route = opts.route;
  const scenario = getLlmMockScenario();

  if (route === "/jobs/bootstrap_novel") {
    return mockBibleDraft();
  }
  if (route === "/jobs/rework_chapter") {
    return mockChapterDraftText();
  }

  if (route === "/agent/plan_volume") {
    return { name: "旧案追踪卷", theme: "用行动追索真相并承担选择的代价", goal: "沈言寻找旧案证人，取得可以验证的新证据。",
      central_conflict: "追查行动受到宗门利益与旧敌的阻挠，需要作出取舍。", character_change: "沈言从被动防守转向主动调查，并学会承担行动的后果。",
      climax: "沈言在各方冲突中保住证人，使旧案获得关键突破。", resolution: "解决当前证据可信度的问题，形成明确的阶段性成果。",
      next_hook: "新证据指向另一处势力，引出后续需要面对的冲突。", avoid_patterns: ["重复考核打脸"], thread_targets: [] };
  }
  if (route === "/agent/plan_outline") {
    const range = opts.messages[0]?.content.match(/必须覆盖第 (\d+) 到第 (\d+) 章/);
    if (!range) throw new Error("Mock outline request is missing a chapter range");
    const from = Number(range[1]), to = Number(range[2]);
    if (to < from || to - from >= 20) throw new Error("Mock outline range exceeds the planning window");
    return { chapters: Array.from({ length: to - from + 1 }, (_, i) => ({ index: from + i,
      title: `旧案线索${from + i}`, summary: `沈言沿着旧案线索追查新的证人，在各方阻挠下取得阶段进展，并为下一章留下尚待揭开的悬念。` })) };
  }

  if (route.includes(":moderation")) {
    if (scenario === "chat-moderation-block") {
      return {
        allowed: false,
        reason: "Mock moderation block requested by LLM_MOCK_SCENARIO.",
      };
    }
    return { allowed: true };
  }

  if (route.includes("/chapters/critic") || route === "/agent/chapter-pipeline/critic") {
    if (opts.messages.some((message) => message.content.includes("EVAL_CRITIC_CONFLICT"))) {
      return {
        consistent: false,
        issues: [
          {
            type: "world_rule",
            severity: "critical",
            description: "章节让剑魂随意转移，违反「剑魂认主不可逆」。",
            suggestion: "改为沈言误判剑魂状态，或让反派只夺取外部媒介。",
          },
          {
            type: "character",
            severity: "major",
            description: "沈言主动交出剑魂且毫无防备，和冷静记仇的动机冲突。",
            suggestion: "增加沈言设局或被迫交换的动机铺垫。",
          },
        ],
      };
    }

    return {
      consistent: true,
      issues: [],
    };
  }

  if (route.includes("/chapters/draft/revise")) {
    const promptText = opts.messages.map((message) => message.content).join("\n");
    if (promptText.includes("操作：humanize")) {
      return "沈言把木牌按进掌心。\n\n疼。不是错觉。牌角那道黑线钻进旧疤里，像有人拿针在皮下挑了一下。\n\n他没抬头。执事还站在门口看着，他就继续装笨，弯腰去捡散开的湿柴。";
    }
    return "林燃放慢脚步，借着门缝看清校队的攻防节奏。";
  }

  if (route.includes("/state-diff")) {
    if (opts.messages.some((message) => message.content.includes("EVAL_STATE_DIFF_PROGRESS"))) {
      return {
        character_updates: [
          {
            name: "沈言",
            changes: {
              current_location: "后山裂井",
              current_goal: "借考核查清父母旧案",
              emotional_state: "警惕但决意反击",
            },
            confidence: "high",
          },
        ],
        timeline_events: [
          {
            event: "沈言与剑魂几在后山裂井达成暂时合作",
            impact: "沈言从被动求生转为主动利用考核追查旧案",
          },
        ],
        plot_thread_updates: [
          {
            title: "上古剑魂来源",
            status: "progressing",
            notes: "几承认认识沈言父亲，父母旧案与剑魂有关。",
          },
        ],
        new_entities: [
          {
            type: "location",
            name: "后山裂井",
            description: "柴饦峰后山封存剑魂回声的裂井。",
          },
        ],
      };
    }

    return {
      character_updates: [
        {
          name: "沈言",
          changes: {
            current_location: "柴饦峰火房",
            emotional_state: "警惕",
          },
          confidence: "high",
        },
      ],
      timeline_events: [
        {
          event: "沈言在雨夜火房听见剑魂低语",
          impact: "上古剑魂主线正式开启",
        },
      ],
      plot_thread_updates: [
        {
          title: "上古剑魂来源",
          status: "progressing",
          notes: "剑魂几首次主动与沈言对话。",
        },
      ],
      new_entities: [],
    };
  }

  if (route.includes("/loglines")) {
    return {
      loglines: [
        "被废柴宗门收留的少年觉醒上古剑魂，决定查清父母旧案。",
        "落魄火房弟子得到残魂指点，在宗门考核中逆转命运。",
        "雨夜柴门中，一个装傻少年被迫拔出沉睡千年的断剑。",
        "被当成弃子的少年发现自己才是仙门旧案最后的证人。",
        "宗门想用少年献祭剑魂，却意外放出了真正的复仇者。",
      ],
    };
  }

  if (route.includes("/questions")) {
    return {
      questions: [
        {
          key: "protagonist_personality",
          question: "主角的性格底色是？",
          type: "single",
          options: ["表面懦弱内心坚韧", "冷静话少", "热血莽撞", "腹黑算计"],
          recommended_index: 0,
        },
        {
          key: "opening_pace",
          question: "开局节奏更偏向哪种？",
          type: "single",
          options: ["开局高压", "日常铺垫", "直接逃亡", "考核逆袭"],
          recommended_index: 0,
        },
        {
          key: "sweet_spots",
          question: "主要爽点是什么？",
          type: "multi",
          options: ["扮猪吃虎", "打脸报仇", "师徒羁绊", "宗门逆袭"],
          recommended_index: 0,
        },
      ],
    };
  }

  return mockBibleDraft();
}

function mockBibleDraft() {
  return {
    meta: {
      suggested_title: "逆魂纪",
      alternative_titles: ["剑魂歌", "柴门逆", "裁逆者"],
    },
    characters: [
      {
        role: "protagonist",
        name: "沈言",
        age: 16,
        appearance: "瘦削少年，腕有旧疤",
        personality: "表面懦弱，实则冷静记仇",
        catchphrase: "我没有，你别乱说。",
        abilities: ["剑魂共振", "隐忍观察"],
        goals: "短期活过宗门考核，长期查清父母旧案。",
        motivation: "他被废柴宗门收留多年，觉醒剑魂后第一次拥有追问真相的能力。",
        secrets: ["体内封着上古剑魂"],
        relations: [],
      },
      {
        role: "mentor",
        name: "几",
        age: "上古残魂",
        appearance: "青烟般的老者剑影",
        personality: "毒舌吝啬但护短",
        catchphrase: "你这资质，老夫头疼。",
        abilities: ["剑道残识"],
        goals: "短期保住沈言，长期重塑剑魂本体。",
        motivation: "他需要借沈言体质逃过旧敌追索，也想弥补当年剑祸。",
        secrets: ["认识沈言父亲"],
        relations: ["沈言的导师"],
      },
      {
        role: "antagonist",
        name: "蒋阶",
        age: 42,
        appearance: "白袍温和，指节发黑",
        personality: "外宽内狠，擅长表演仁义",
        catchphrase: "本门同心，何出此言。",
        abilities: ["驭人心术"],
        goals: "短期夺取剑魂，长期复兴衰败宗门。",
        motivation: "他相信牺牲沈言能换来全门生机，因此不断自我合理化恶行。",
        secrets: ["知道沈言父母死因"],
        relations: ["沈言名义上的门主"],
      },
    ],
    world: {
      setting_summary:
        "九州仙门衰落，剑魂是上古遗留的力量核心。废柴宗门靠收留弃徒苟延残喘，各大宗门暗中寻找能承载剑魂的少年。",
      factions: [
        { name: "柴饦门", alignment: "中立偏黑", role: "沈言所在宗门" },
        { name: "天代宗", alignment: "正道", role: "外部压力来源" },
      ],
      rules: ["剑魂认主不可逆", "弟子三年不出师即逐出"],
      geography: ["柴饦峰", "雨宗古道"],
    },
    outline: {
      volume_1: {
        name: "柴门起",
        theme: "被收留者反过来审判收留者",
        chapter_count_estimate: 8,
        chapters: Array.from({ length: 8 }, (_, index) => ({
          index: index + 1,
          title: `第${index + 1}章`,
          summary:
            index === 3
              ? "沈言在考核中首次与剑魂配合，制造首个小高潮，并暴露被追索的风险。"
              : index === 5
                ? "蒋阶旧案露出破绽，埋下沈言父母之死与剑魂有关的关键伏笔。"
                : "沈言在宗门压迫中积累线索，逐步确认自己必须反过来利用考核脱身。",
        })),
      },
    },
    first_chapter_beats: [
      { beat: 1, scene: "雨夜火房", purpose: "交代沈言在宗门底层的处境" },
      { beat: 2, scene: "执事责罚", purpose: "制造压迫并展示主角伪装" },
      { beat: 3, scene: "后山裂井", purpose: "引出剑魂低语" },
      { beat: 4, scene: "残魂试探", purpose: "建立师徒张力" },
      { beat: 5, scene: "门主召见", purpose: "抛出下一章考核危机" },
    ],
  };
}
