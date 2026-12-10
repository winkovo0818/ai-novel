"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";

import {
  AUTOPILOT_GENRE_OPTIONS,
  AUTOPILOT_IDEA_EXAMPLES,
  AUTOPILOT_TIER_LIST,
  AUTOPILOT_TIERS,
  type AutopilotGenreMain,
  type AutopilotRecentRun,
  type AutopilotTierKey,
} from "@/lib/agent/autopilotTiers";

interface AutopilotSuccessPayload {
  ok: true;
  data: {
    novel_id: string;
    run_id: string;
  };
}

interface AutopilotErrorPayload {
  ok: false;
  error?: {
    message?: string;
  };
}

const LOOP_STAGES = [
  { step: "01", title: "构建设定", detail: "自动起名、立人物、设世界规则" },
  { step: "02", title: "规划分卷", detail: "滚动生成章纲、埋线与阶段转折" },
  { step: "03", title: "撰稿自愈", detail: "写手、审校与 7 维质检闭环修正" },
  { step: "04", title: "成书验收", detail: "关掉页面也能后台续跑，完工通知" },
] as const;

const WORD_COUNT_OPTIONS = [2000, 3000, 5000] as const;

export function AutopilotLaunchClient({
  recentRuns = [],
}: {
  recentRuns?: AutopilotRecentRun[];
}) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [idea, setIdea] = useState("");
  const [tier, setTier] = useState<AutopilotTierKey>("short");
  const [costCapInput, setCostCapInput] = useState(String(AUTOPILOT_TIERS.short.defaultCostCapCny));
  const [costCapEdited, setCostCapEdited] = useState(false);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [genreMain, setGenreMain] = useState<AutopilotGenreMain>("web");
  const [genreSub, setGenreSub] = useState("都市脑洞");
  const [customTitle, setCustomTitle] = useState("");
  const [chapterWordCount, setChapterWordCount] = useState<2000 | 3000 | 5000>(3000);
  const [qualityFloor, setQualityFloor] = useState(80);
  const [revisionRounds, setRevisionRounds] = useState(2);
  const [judgeMode, setJudgeMode] = useState<"shadow" | "enforce" | "off">("shadow");

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeTier = AUTOPILOT_TIERS[tier];

  const activeGenreMeta = useMemo(
    () => AUTOPILOT_GENRE_OPTIONS.find((item) => item.value === genreMain) ?? AUTOPILOT_GENRE_OPTIONS[0],
    [genreMain],
  );

  const selectTier = (nextTier: AutopilotTierKey) => {
    setTier(nextTier);
    if (!costCapEdited) {
      setCostCapInput(String(AUTOPILOT_TIERS[nextTier].defaultCostCapCny));
    }
  };

  const applyIdeaExample = (example: (typeof AUTOPILOT_IDEA_EXAMPLES)[number]) => {
    setIdea(example.idea);
    setGenreMain(example.genre_main);
    setGenreSub(example.genre_sub);
    setErrorMessage(null);
    textareaRef.current?.focus();
  };

  const submitLaunch = async () => {
    const trimmedIdea = idea.trim();
    if (trimmedIdea.length < 5) {
      setErrorMessage("请先写下至少 5 个字的故事想法（角色、冲突或脑洞都可以）。");
      textareaRef.current?.focus();
      return;
    }

    const parsedCap = Number(costCapInput);
    if (!Number.isFinite(parsedCap) || parsedCap <= 0 || parsedCap > 10_000) {
      setErrorMessage("费用上限请填写 1 到 10,000 之间的正数。");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const payload = {
        idea: trimmedIdea,
        tier,
        cost_cap_cny: parsedCap,
        genre_main: genreMain,
        genre_sub: genreSub.trim() || "都市脑洞",
        ...(customTitle.trim() ? { title: customTitle.trim() } : {}),
        chapter_word_count: chapterWordCount,
        quality_floor: qualityFloor,
        revision_rounds: revisionRounds,
        judge_mode: judgeMode,
      };

      const response = await fetch("/api/novels/autopilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as
        | AutopilotSuccessPayload
        | AutopilotErrorPayload
        | null;

      if (!response.ok || !body || !body.ok) {
        const message =
          body && !body.ok && body.error?.message
            ? body.error.message
            : "启动全自动创作失败，请检查网络或稍后重试。";
        setErrorMessage(message);
        setSubmitting(false);
        return;
      }

      router.push(`/novels/${body.data.novel_id}/ledger`);
      router.refresh();
    } catch {
      setErrorMessage("网络请求异常，请确认服务正常后重试。");
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!submitting) {
      void submitLaunch();
    }
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !submitting) {
      event.preventDefault();
      void submitLaunch();
    }
  };

  return (
    <div className="flex-1 overflow-y-auto custom-scrollbar">
      <div className="mx-auto max-w-4xl px-5 py-8 md:px-10 md:py-12 pb-24">
        {/* Header */}
        <header className="mb-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-paper-soft px-3.5 py-1 text-[11px] font-bold tracking-[0.14em] text-accent uppercase shadow-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-bright" />
            AUTONOMOUS LOOP · 全自动多 Agent 创作
          </div>
          <h1 className="mt-4 text-3xl md:text-4xl font-serif font-semibold text-heading leading-tight">
            写下你的故事想法，剩下交给 Inkweft
          </h1>
          <p className="mt-2.5 text-sm md:text-base text-text-secondary max-w-2xl leading-relaxed">
            点下开始后，后台多 Agent 会自动完成世界观与大纲、逐章撰稿、7 维质检自愈、伏笔与长期记忆归档，写完再通知你来验收。
          </p>
        </header>

        {recentRuns.length > 0 && (
          <section
            aria-label="进行中与近期自动创作任务"
            className="mb-7 rounded-2xl border border-border-subtle bg-paper-soft px-5 py-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-text-muted">
                进行中与近期自动创作
              </h2>
              <Link href="/novels" className="text-xs font-medium text-accent hover:underline">
                全部作品 →
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {recentRuns.map((run) => {
                const isRunning = run.status === "planning" || run.status === "running";
                const isDone = run.status === "completed";
                const statusText =
                  run.status === "planning"
                    ? "设定规划中"
                    : run.status === "running"
                      ? "自动写稿中"
                      : isDone
                        ? "完结待验收"
                        : "已暂停 / 待处理";
                return (
                  <Link
                    key={run.novel_id}
                    href={`/novels/${run.novel_id}/ledger`}
                    className="group rounded-xl border border-border-subtle bg-surface px-4 py-3 flex items-center justify-between gap-3 hover:border-accent-bright transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            isRunning
                              ? "bg-accent-bright animate-pulse"
                              : isDone
                                ? "bg-[#597a45]"
                                : "bg-[#b45348]"
                          }`}
                        />
                        <span className="text-sm font-serif font-semibold text-heading truncate group-hover:text-accent transition">
                          {run.novel_title}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-text-muted font-mono">
                        {statusText} · {run.current_chapter}/{run.target_total_chapters} 章
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-border-subtle bg-paper-soft px-3 py-1 text-[11px] font-semibold text-accent group-hover:bg-accent group-hover:text-surface transition">
                      {isDone ? "去验收" : "回手账"}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Main Launch Ledger Card */}
        <form
          onSubmit={handleSubmit}
          className="card-ledger bg-surface border border-border-subtle rounded-2xl shadow-sm p-6 md:p-8 space-y-7"
          noValidate
        >
          {/* 1. Story Idea */}
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
              <label htmlFor="autopilot-idea" className="text-sm font-bold text-heading">
                1. 你想写一个什么故事？
              </label>
              <span className="text-xs font-mono text-text-dim">
                {idea.trim().length} / 2000 字
              </span>
            </div>

            <textarea
              ref={textareaRef}
              id="autopilot-idea"
              value={idea}
              onChange={(event) => {
                setIdea(event.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              onKeyDown={handleTextareaKeyDown}
              maxLength={2000}
              rows={5}
              placeholder="例如：一个被贬入宗门火房打杂的少年，雨夜劈柴时意外唤醒寄宿腕骨中的上古剑魂。他只能一边装蠢保命，一边顺着剑魂追查十年前父母失踪的旧案……"
              className="w-full min-h-[144px] rounded-xl border border-border-strong/75 bg-paper-soft px-4 py-3.5 text-sm md:text-[15px] leading-relaxed text-text-primary placeholder:text-text-dim/75 focus:outline-none focus:ring-2 focus:ring-accent-bright/45 focus:border-accent-bright transition"
            />

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-text-dim mr-1">没灵感？试试填入示例：</span>
              {AUTOPILOT_IDEA_EXAMPLES.map((example) => (
                <button
                  key={example.id}
                  type="button"
                  onClick={() => applyIdeaExample(example)}
                  className="rounded-full border border-border-subtle bg-paper-soft px-3 py-1 text-xs font-medium text-text-secondary hover:border-accent-bright/70 hover:text-accent hover:bg-surface transition cursor-pointer"
                >
                  {example.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Length Tier Picker */}
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <span id="autopilot-tier-label" className="text-sm font-bold text-heading">
                2. 选择成书篇幅
              </span>
              <span className="text-xs text-text-muted">按档位自动匹配分卷节奏与默认安全预算</span>
            </div>

            <div
              role="radiogroup"
              aria-labelledby="autopilot-tier-label"
              className="grid gap-3.5 sm:grid-cols-3"
            >
              {AUTOPILOT_TIER_LIST.map((item) => {
                const selected = tier === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => selectTier(item.key)}
                    className={`text-left rounded-xl border p-4 transition-all cursor-pointer flex flex-col justify-between ${
                      selected
                        ? "border-accent-bright bg-paper-soft shadow-[0_6px_18px_-8px_rgba(154,95,24,0.35)] ring-1 ring-accent-bright/40"
                        : "border-border-subtle bg-surface hover:border-border-strong hover:bg-paper-soft/50"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-serif font-semibold text-heading">
                          {item.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${
                            selected
                              ? "bg-accent text-surface"
                              : "bg-secondary text-text-secondary"
                          }`}
                        >
                          {item.badge}
                        </span>
                      </div>

                      <div className="mt-2 flex items-baseline gap-1.5">
                        <span className="text-2xl font-serif font-semibold text-heading">
                          {item.chapters}
                        </span>
                        <span className="text-xs text-text-muted">章目标</span>
                      </div>

                      <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                        {item.description}
                      </p>
                    </div>

                    <div className="mt-3.5 pt-2.5 border-t border-border-subtle/70 flex items-center justify-between text-[11px]">
                      <span className="text-text-dim">预估 {item.estimatedCostRangeCny}</span>
                      <span className="font-semibold text-accent">
                        封顶 ¥{item.defaultCostCapCny}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Budget Guard & Hands-free Commitment */}
          <div className="paper-well rounded-xl border border-border-subtle bg-well/70 p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-heading">
                <span className="inline-block h-2 w-2 rounded-full bg-[#597a45]" />
                全程无人值守承诺
              </div>
              <p className="text-xs text-text-secondary leading-relaxed">
                仅在<strong>内容审核拦截</strong>或<strong>预算触顶</strong>时暂停；单章指标波动将自动自愈重试并保留重点抽检标记，不会卡死流程。
              </p>
            </div>

            <div className="shrink-0 flex items-center gap-2.5 bg-surface border border-border-subtle rounded-xl px-3.5 py-2">
              <label htmlFor="autopilot-cost-cap" className="text-xs font-semibold text-text-secondary whitespace-nowrap">
                费用封顶
              </label>
              <div className="flex items-center gap-1">
                <span className="text-xs font-mono text-text-dim">¥</span>
                <input
                  id="autopilot-cost-cap"
                  type="number"
                  min={1}
                  max={10000}
                  step="1"
                  value={costCapInput}
                  onChange={(event) => {
                    setCostCapEdited(true);
                    setCostCapInput(event.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  className="w-20 bg-transparent text-sm font-mono font-semibold text-heading focus:outline-none text-right"
                />
              </div>
              <span className="text-[11px] text-text-dim">元</span>
            </div>
          </div>

          {/* 4. Collapsible Advanced Options */}
          <div className="border-t border-border-subtle pt-4">
            <button
              type="button"
              aria-expanded={showAdvanced}
              aria-controls="autopilot-advanced-panel"
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="inline-flex items-center gap-2 text-xs font-bold text-text-secondary hover:text-heading transition cursor-pointer"
            >
              <svg
                aria-hidden="true"
                className={`w-3.5 h-3.5 transition-transform duration-200 ${showAdvanced ? "rotate-90" : ""}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
              高级选项（题材分类、书名、字数与质检严格度 — 可选）
            </button>

            {showAdvanced && (
              <div
                id="autopilot-advanced-panel"
                className="mt-4 grid gap-4 sm:grid-cols-2 rounded-xl border border-border-subtle bg-paper-soft/75 p-4 md:p-5"
              >
                <div>
                  <label htmlFor="autopilot-genre-main" className="block text-xs font-semibold text-text-secondary mb-1.5">
                    作品主类
                  </label>
                  <select
                    id="autopilot-genre-main"
                    value={genreMain}
                    onChange={(event) => {
                      const next = event.target.value as AutopilotGenreMain;
                      setGenreMain(next);
                      const nextMeta = AUTOPILOT_GENRE_OPTIONS.find((item) => item.value === next);
                      if (nextMeta?.subPresets[0]) setGenreSub(nextMeta.subPresets[0]);
                    }}
                    className="w-full rounded-lg border border-border-strong/70 bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-bright/40"
                  >
                    {AUTOPILOT_GENRE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="autopilot-genre-sub" className="block text-xs font-semibold text-text-secondary mb-1.5">
                    题材细分标签
                  </label>
                  <input
                    id="autopilot-genre-sub"
                    type="text"
                    value={genreSub}
                    maxLength={40}
                    onChange={(event) => setGenreSub(event.target.value)}
                    placeholder="如：都市脑洞、玄幻逆袭"
                    className="w-full rounded-lg border border-border-strong/70 bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-bright/40"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {activeGenreMeta.subPresets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGenreSub(preset)}
                        className={`rounded-md px-2 py-0.5 text-[11px] border transition cursor-pointer ${
                          genreSub === preset
                            ? "border-accent-bright bg-accent-soft text-accent font-semibold"
                            : "border-border-subtle bg-surface text-text-dim hover:text-text-primary"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="autopilot-title" className="block text-xs font-semibold text-text-secondary mb-1.5">
                    自定义书名（留空则由 AI 自动命名）
                  </label>
                  <input
                    id="autopilot-title"
                    type="text"
                    value={customTitle}
                    maxLength={60}
                    onChange={(event) => setCustomTitle(event.target.value)}
                    placeholder="留空自动生成书名"
                    className="w-full rounded-lg border border-border-strong/70 bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-bright/40"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-text-secondary mb-1.5">
                    单章目标字数
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {WORD_COUNT_OPTIONS.map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setChapterWordCount(count)}
                        className={`rounded-lg border py-2 text-xs font-semibold transition cursor-pointer ${
                          chapterWordCount === count
                            ? "border-accent-bright bg-accent-soft text-accent"
                            : "border-border-subtle bg-surface text-text-secondary hover:border-border-strong"
                        }`}
                      >
                        {count} 字
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="autopilot-quality-floor" className="block text-xs font-semibold text-text-secondary mb-1.5">
                    自动质检线：{qualityFloor} 分（低于时触发自愈）
                  </label>
                  <input
                    id="autopilot-quality-floor"
                    type="range"
                    min={60}
                    max={95}
                    step={5}
                    value={qualityFloor}
                    onChange={(event) => setQualityFloor(Number(event.target.value))}
                    className="w-full accent-accent-bright"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="autopilot-revision-rounds" className="block text-xs font-semibold text-text-secondary mb-1.5">
                      单章内修轮次
                    </label>
                    <select
                      id="autopilot-revision-rounds"
                      value={revisionRounds}
                      onChange={(event) => setRevisionRounds(Number(event.target.value))}
                      className="w-full rounded-lg border border-border-strong/70 bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-bright/40"
                    >
                      <option value={0}>0 轮（极速）</option>
                      <option value={1}>1 轮</option>
                      <option value={2}>2 轮（默认）</option>
                      <option value={3}>3 轮（精细）</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="autopilot-judge-mode" className="block text-xs font-semibold text-text-secondary mb-1.5">
                      Judge 宏观审稿
                    </label>
                    <select
                      id="autopilot-judge-mode"
                      value={judgeMode}
                      onChange={(event) => setJudgeMode(event.target.value as "shadow" | "enforce" | "off")}
                      className="w-full rounded-lg border border-border-strong/70 bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-bright/40"
                    >
                      <option value="shadow">记录评分（默认）</option>
                      <option value="enforce">严格纠偏</option>
                      <option value="off">关闭</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Inline validation / API error */}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-[#b45348]/40 bg-[#fdf3f2] px-4 py-3 text-sm text-[#8d332a]"
            >
              {errorMessage}
            </div>
          )}

          {/* 5. Submit & Fallback Link */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary px-8 py-3 text-sm md:text-[15px] cursor-pointer disabled:cursor-not-allowed"
            >
              {submitting
                ? "正在立项并唤醒后台引擎..."
                : `开始全自动创作（共 ${activeTier.chapters} 章 · 封顶 ¥${costCapInput || activeTier.defaultCostCapCny}）`}
            </button>

            <Link
              href="/new"
              className="text-xs font-medium text-text-muted hover:text-accent transition"
            >
              想手动一步步定大纲与角色？切换到分步建书向导 →
            </Link>
          </div>
        </form>

        {/* 4-Stage Pipeline Strip */}
        <section aria-label="全自动创作流程说明" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LOOP_STAGES.map((stage) => (
            <div
              key={stage.step}
              className="rounded-xl border border-border-subtle bg-paper-soft/85 px-4 py-3.5"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-bold text-accent">{stage.step}</span>
                <h2 className="text-sm font-serif font-semibold text-heading">{stage.title}</h2>
              </div>
              <p className="mt-1 text-xs text-text-secondary leading-relaxed">{stage.detail}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
